"""CLI cho công cụ fine-tune YOLOv8-Pose (`python -m app.eval.finetune`, spec §2.7)."""

from __future__ import annotations

import argparse
import json
import logging
import shlex
import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.eval.finetune.job_manifest import (
    JOB_PROVIDERS,
    JobInfo,
    build_job_manifest,
    write_job_manifest,
)
from app.eval.finetune.model_card import render_model_card
from app.eval.finetune.vertex_job import (
    DEFAULT_DATASET_ZIP,
    DEFAULT_MODEL,
    VertexJobConfig,
    build_job_spec,
    gcloud_command,
    parse_job_id,
    write_job_config,
)
from app.eval.finetune.yolo_export import ExportConfig, export_yolo
from app.eval.pose_accuracy.metrics_schema import parse_metrics
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, EvalDependencyError
from app.eval.pose_data.paths import resolve_data_dir

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_CONTRACT_ERROR = 1
EXIT_CONFIG_ERROR = 2

_CommandHandler = Callable[[argparse.Namespace], int]


def _add_export_yolo_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
) -> None:
    parser = sub.add_parser("export-yolo", help="Xuất GT Penn Action train sang định dạng YOLO-pose.")
    parser.add_argument("--data-dir", default=None, help="Thư mục dữ liệu công khai ngoài repo.")
    parser.add_argument("--fitness-only", action="store_true", help="Chỉ giữ các lớp động tác thể hình.")
    parser.add_argument("--stride", type=int, default=1, help="Bước nhảy khung hình khi lấy mẫu.")
    parser.add_argument("--val-frac", type=float, default=0.1, help="Tỷ lệ video đưa vào tập val.")
    parser.add_argument("--seed", type=int, default=0, help="Hạt giống chia tập theo video.")
    parser.add_argument("--zip", dest="make_zip", action="store_true", help="Đóng gói thêm file penn_fitness.zip.")
    parser.add_argument("--align-lr", default=None, help="Đường dẫn file dự đoán C3 dùng căn trái/phải.")


def _add_vertex_job_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
) -> None:
    # Không đặt required/default cho các trường bắt buộc để `build_job_spec` báo `EvalConfigError` (mã 2).
    parser = sub.add_parser("vertex-job", help="Sinh cấu hình job Vertex AI và in lệnh gcloud.")
    parser.add_argument("--region", default=None, help="Vùng Vertex AI (bắt buộc).")
    parser.add_argument("--machine-type", default=None, help="Loại máy Compute Engine (bắt buộc).")
    parser.add_argument("--accelerator-type", default=None, help="Loại GPU (bắt buộc).")
    parser.add_argument("--accelerator-count", type=int, default=None, help="Số lượng GPU (bắt buộc).")
    parser.add_argument("--image-uri", default=None, help="URI container image huấn luyện (bắt buộc).")
    parser.add_argument("--bucket", default=None, help="Tên bucket GCS không gồm tiền tố gs:// (bắt buộc).")
    parser.add_argument("--run-name", default=None, help="Tên phiên chạy/display-name (bắt buộc).")
    parser.add_argument("--timeout-hours", type=float, default=None, help="Giới hạn thời gian chạy (0, 24].")
    parser.add_argument("--out", required=True, help="Đường dẫn tệp cấu hình JSON đầu ra.")
    parser.add_argument("--dataset-zip", default=DEFAULT_DATASET_ZIP, help="Tên file zip dữ liệu trên bucket.")
    parser.add_argument("--model", default=DEFAULT_MODEL, help="Tên file trọng số khởi tạo trên bucket.")


def _add_manifest_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
) -> None:
    parser = sub.add_parser("manifest", help="Ghi hồ sơ job C8 run-manifest.json vào thư mục kết quả.")
    parser.add_argument("--run-dir", required=True, help="Thư mục kết quả huấn luyện chứa best.pt và train-summary.json.")
    parser.add_argument("--provider", required=True, choices=JOB_PROVIDERS, help="Nền tảng chạy job.")
    parser.add_argument("--job-id", default=None, help="Mã job do nền tảng cấp.")
    parser.add_argument("--gcloud-output", default=None, help="Tệp log đầu ra gcloud để trích job ID.")
    parser.add_argument("--region", default=None, help="Vùng chạy job.")
    parser.add_argument("--machine-type", default=None, help="Loại máy chạy job.")
    parser.add_argument("--accelerator-type", default=None, help="Loại GPU.")
    parser.add_argument("--accelerator-count", type=int, default=None, help="Số lượng GPU.")
    parser.add_argument("--image-uri", default=None, help="URI image huấn luyện.")
    parser.add_argument("--price-per-hour", type=float, default=None, help="Đơn giá USD/giờ do người nhập.")
    parser.add_argument("--started-at", default=None, help="Thời điểm bắt đầu (ISO-8601 UTC).")
    parser.add_argument("--finished-at", default=None, help="Thời điểm kết thúc (ISO-8601 UTC).")
    parser.add_argument("--duration-s", type=float, default=None, help="Thời lượng chạy tính bằng giây.")


def _add_model_card_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
) -> None:
    parser = sub.add_parser("model-card", help="Sinh model card Markdown từ summary, C7 và C8.")
    parser.add_argument("--summary", default=None, help="Đường dẫn train-summary.json.")
    parser.add_argument("--before", action="append", default=None, help="Đường dẫn metrics C7 trước fine-tune (lặp được).")
    parser.add_argument("--after", action="append", default=None, help="Đường dẫn metrics C7 sau fine-tune (lặp được).")
    parser.add_argument("--manifest", default=None, help="Đường dẫn hồ sơ job C8 run-manifest.json.")
    parser.add_argument("--out", required=True, help="Đường dẫn tệp Markdown model card đầu ra.")


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.eval.finetune",
        description="Công cụ xuất dữ liệu YOLO-pose, cấu hình Vertex AI, hồ sơ job và model card.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    _add_export_yolo_parser(sub)
    _add_vertex_job_parser(sub)
    _add_manifest_parser(sub)
    _add_model_card_parser(sub)
    return parser


def _read_json_object(path: Path, label: str) -> dict[str, Any]:
    if not path.is_file():
        raise EvalConfigError(f'không tìm thấy tệp {label}: "{path}"')
    try:
        loaded = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EvalConfigError(f'không đọc được JSON {label} tại "{path}": {exc}') from exc
    if not isinstance(loaded, dict):
        raise EvalConfigError(f'tệp {label} phải là JSON object: "{path}"')
    return loaded


def _load_metrics_files(paths: Sequence[str] | None, label: str) -> list[dict[str, Any]] | None:
    if not paths:
        return None
    return [parse_metrics(_read_json_object(Path(item), label)) for item in paths]


def _resolve_job_id(args: argparse.Namespace) -> str | None:
    if args.job_id and args.gcloud_output:
        raise EvalConfigError("chỉ truyền một trong --job-id hoặc --gcloud-output")
    if not args.gcloud_output:
        return args.job_id
    output_path = Path(args.gcloud_output)
    if not output_path.is_file():
        raise EvalConfigError(f'không tìm thấy tệp --gcloud-output: "{output_path}"')
    try:
        text = output_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise EvalConfigError(f'không đọc được --gcloud-output "{output_path}": {exc}') from exc
    job_id = parse_job_id(text)
    if job_id is None:
        raise EvalConfigError(f'không tìm thấy customJobs/<id> trong "{output_path}"')
    return job_id


def _cmd_export_yolo(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    align_path = Path(args.align_lr) if args.align_lr else None
    cfg = ExportConfig(
        data_dir=data_dir,
        fitness_only=args.fitness_only,
        stride=args.stride,
        val_frac=args.val_frac,
        seed=args.seed,
        make_zip=args.make_zip,
        align_lr_predictions=align_path,
    )
    result = export_yolo(cfg)
    if result.zip_path is not None:
        sys.stdout.write(f"{result.out_dir}\t{result.zip_path}\n")
    else:
        sys.stdout.write(f"{result.out_dir}\n")
    return EXIT_OK


def _cmd_vertex_job(args: argparse.Namespace) -> int:
    cfg = VertexJobConfig(
        region=args.region,
        machine_type=args.machine_type,
        accelerator_type=args.accelerator_type,
        accelerator_count=args.accelerator_count,
        image_uri=args.image_uri,
        bucket=args.bucket,
        run_name=args.run_name,
        timeout_hours=args.timeout_hours,
        dataset_zip=args.dataset_zip,
        model=args.model,
    )
    spec = build_job_spec(cfg)
    out_path = write_job_config(spec, Path(args.out))
    sys.stdout.write(f"{shlex.join(gcloud_command(cfg, out_path))}\n")
    return EXIT_OK


def _cmd_manifest(args: argparse.Namespace) -> int:
    job_info = JobInfo(
        provider=args.provider,
        job_id=_resolve_job_id(args),
        region=args.region,
        machine_type=args.machine_type,
        accelerator_type=args.accelerator_type,
        accelerator_count=args.accelerator_count,
        image_uri=args.image_uri,
        started_at=args.started_at,
        finished_at=args.finished_at,
        duration_s=args.duration_s,
        price_per_hour_usd=args.price_per_hour,
    )
    run_dir = Path(args.run_dir)
    manifest = build_job_manifest(run_dir, job_info)
    out_path = write_job_manifest(run_dir, manifest)
    sys.stdout.write(f"{out_path}\n")
    return EXIT_OK


def _cmd_model_card(args: argparse.Namespace) -> int:
    summary = _read_json_object(Path(args.summary), "summary") if args.summary else None
    metrics_before = _load_metrics_files(args.before, "before")
    metrics_after = _load_metrics_files(args.after, "after")
    job = _read_json_object(Path(args.manifest), "manifest") if args.manifest else None
    markdown = render_model_card(summary, metrics_before, metrics_after, job)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(markdown, encoding="utf-8", newline="\n")
    sys.stdout.write(f"{out_path}\n")
    return EXIT_OK


_COMMANDS: dict[str, _CommandHandler] = {
    "export-yolo": _cmd_export_yolo,
    "vertex-job": _cmd_vertex_job,
    "manifest": _cmd_manifest,
    "model-card": _cmd_model_card,
}


def main(argv: Sequence[str] | None = None) -> int:
    """Điểm vào CLI `python -m app.eval.finetune`; trả mã thoát 0/1/2 theo spec §2.7."""
    raw_argv = tuple(sys.argv[1:] if argv is None else argv)
    args = _build_parser().parse_args(list(raw_argv))
    setup_logging(get_settings().LOG_LEVEL)
    try:
        return _COMMANDS[args.command](args)
    except (EvalConfigError, EvalDependencyError) as exc:
        logger.error("finetune %s: %s", args.command, exc)
        return EXIT_CONFIG_ERROR
    except EvalContractError as exc:
        logger.error("finetune %s: %s", args.command, exc)
        return EXIT_CONTRACT_ERROR
