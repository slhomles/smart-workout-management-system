"""CLI quản lý dữ liệu đánh giá tư thế công khai (`python -m app.eval.pose_data`, spec §2.12)."""

import argparse
import json
import logging
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

from PIL import Image

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.eval.pose_data.archive import SUPPORTED_SUFFIXES, safe_extract
from app.eval.pose_data.coco import coco_to_records
from app.eval.pose_data.errors import (
    ArchiveSecurityError,
    EvalConfigError,
    EvalContractError,
    EvalDependencyError,
)
from app.eval.pose_data.paths import dataset_dirs, resolve_data_dir
from app.eval.pose_data.penn import FITNESS_ACTIONS, load_penn_mat, penn_to_records
from app.eval.pose_data.records import (
    GT_DATASETS,
    GtRecord,
    parse_gt_record,
    read_jsonl,
    write_jsonl,
)
from app.eval.pose_data.registry import DatasetEntry, load_manifest, verify_dataset
from app.eval.pose_data.stats import compute_gt_stats

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_FAILED = 1
EXIT_CONFIG_ERROR = 2

_CommandHandler = Callable[[argparse.Namespace, Path], int]


def _build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        "--data-dir",
        default=None,
        help="Thư mục dữ liệu công khai ngoài repo (mặc định dùng AI_EVAL_PUBLIC_DATA_DIR).",
    )
    parser = argparse.ArgumentParser(
        prog="python -m app.eval.pose_data",
        description="Kiểm tra, giải nén, chuẩn hoá GT và thống kê dữ liệu đánh giá tư thế công khai.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    verify_p = sub.add_parser("verify", parents=[common], help="Đối chiếu SHA-256 file trong raw/.")
    verify_p.add_argument("--dataset", default=None, help="Chỉ kiểm một dataset theo id manifest.")

    extract_p = sub.add_parser("extract", parents=[common], help="Giải nén an toàn archive của dataset.")
    extract_p.add_argument("--dataset", required=True, help="Mã dataset cần giải nén.")

    penn_p = sub.add_parser("convert-penn", parents=[common], help="Chuyển Penn Action sang GT JSONL.")
    penn_p.add_argument("--fitness-only", action="store_true", help="Chỉ giữ nhóm bài tập thể hình.")

    sub.add_parser("convert-coco", parents=[common], help="Chuyển COCO val2017 sang GT JSONL.")
    sub.add_parser("stats", parents=[common], help="Tổng hợp thống kê GT ra gt/stats.json.")
    return parser


def _select_manifest_entries(
    entries: dict[str, DatasetEntry], dataset_id: str | None
) -> list[DatasetEntry]:
    if dataset_id is None:
        return list(entries.values())
    if dataset_id not in entries:
        raise EvalConfigError(f'dataset không có trong manifest: "{dataset_id}"')
    return [entries[dataset_id]]


def _cmd_verify(args: argparse.Namespace, data_dir: Path) -> int:
    selected = _select_manifest_entries(load_manifest(), args.dataset)
    sys.stdout.write("dataset\tfile\tstatus\tsha256\n")
    has_failure = False
    for entry in selected:
        raw_dir = dataset_dirs(data_dir, entry.id).raw
        for file_status in verify_dataset(entry, raw_dir):
            digest = file_status.actual_sha256 or "-"
            sys.stdout.write(f"{entry.id}\t{file_status.name}\t{file_status.status}\t{digest}\n")
            if file_status.status in ("mismatch", "missing"):
                has_failure = True
    return EXIT_FAILED if has_failure else EXIT_OK


def _find_raw_archives(raw_dir: Path) -> list[Path]:
    if not raw_dir.is_dir():
        raise EvalConfigError(f'không tìm thấy thư mục raw: "{raw_dir}"')
    archives = sorted(
        (
            item
            for item in raw_dir.iterdir()
            if item.is_file() and item.name.lower().endswith(SUPPORTED_SUFFIXES)
        ),
        key=lambda item: item.name,
    )
    if not archives:
        raise EvalConfigError(f'không tìm thấy archive hỗ trợ trong "{raw_dir}"')
    return archives


def _ensure_empty_extract_dest(dest: Path) -> None:
    if not dest.exists() and not dest.is_symlink():
        return
    if not dest.is_dir():
        raise EvalConfigError(f'đường dẫn đích giải nén không phải thư mục: "{dest}"')
    if any(dest.iterdir()):
        raise EvalConfigError(f'thư mục đích giải nén không rỗng: "{dest}"')


def _extract_into_staging(
    archives: list[Path], tmp_root: Path
) -> tuple[list[Path], list[tuple[str, int]]]:
    stage_dirs: list[Path] = []
    summary: list[tuple[str, int]] = []
    for idx, archive in enumerate(archives):
        stage_dir = tmp_root / str(idx)
        written = safe_extract(archive, stage_dir)
        stage_dirs.append(stage_dir)
        summary.append((archive.name, len(written)))
    return stage_dirs, summary


def _collect_staged_entries(stage_dirs: list[Path], dataset: str) -> list[Path]:
    staged: list[Path] = []
    seen_names: set[str] = set()
    for stage_dir in stage_dirs:
        for item in sorted(stage_dir.iterdir(), key=lambda p: p.name):
            if item.name in seen_names:
                raise EvalConfigError(
                    f'trùng mục cấp đầu "{item.name}" giữa các archive của "{dataset}"'
                )
            seen_names.add(item.name)
            staged.append(item)
    return staged


def _cmd_extract(args: argparse.Namespace, data_dir: Path) -> int:
    entries = load_manifest()
    if args.dataset not in entries:
        raise EvalConfigError(f'dataset không có trong manifest: "{args.dataset}"')
    dirs = dataset_dirs(data_dir, args.dataset)
    archives = _find_raw_archives(dirs.raw)
    _ensure_empty_extract_dest(dirs.extracted)

    # Giải nén từng archive vào thư mục tạm cùng ổ đĩa rồi mới di chuyển, tránh ghi dở khi có lỗi.
    extracted_root = dirs.extracted.parent
    extracted_root.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=extracted_root, prefix=".staging-") as tmp_name:
        stage_dirs, summary = _extract_into_staging(archives, Path(tmp_name))
        staged_items = _collect_staged_entries(stage_dirs, args.dataset)
        dirs.extracted.mkdir(parents=True, exist_ok=True)
        for item in staged_items:
            item.rename(dirs.extracted / item.name)

    for archive_name, file_count in summary:
        sys.stdout.write(f"{args.dataset}\t{archive_name}\t{file_count} file\n")
    return EXIT_OK


def _read_first_frame_size(frames_root: Path, video_id: str) -> tuple[int, int] | None:
    frame_path = frames_root / video_id / "000001.jpg"
    try:
        with Image.open(frame_path) as img:
            width, height = img.size
            return int(width), int(height)
    except OSError as exc:
        logger.warning(
            "pose_data convert-penn: không đọc được kích thước ảnh video %s (%s), dùng dimensions",
            video_id,
            type(exc).__name__,
        )
        return None


def _should_skip_penn(mat: dict[str, Any], is_fitness_only: bool) -> bool:
    if not is_fitness_only:
        return False
    raw_action = mat.get("action")
    return raw_action is not None and str(raw_action) not in FITNESS_ACTIONS


def _cmd_convert_penn(args: argparse.Namespace, data_dir: Path) -> int:
    dirs = dataset_dirs(data_dir, "penn_action")
    labels_dir = dirs.extracted / "Penn_Action" / "labels"
    label_files = sorted(labels_dir.glob("*.mat")) if labels_dir.is_dir() else []
    if not label_files:
        raise EvalConfigError(f'không tìm thấy file .mat trong "{labels_dir}"')

    frames_root = dirs.extracted / "Penn_Action" / "frames"
    by_split: dict[str, list[GtRecord]] = {"train": [], "test": []}
    video_counts: dict[str, int] = {"train": 0, "test": 0}
    for mat_path in label_files:
        mat = load_penn_mat(mat_path)
        if _should_skip_penn(mat, args.fitness_only):
            continue
        video_id = mat_path.stem
        image_size = _read_first_frame_size(frames_root, video_id)
        records = penn_to_records(video_id, mat, image_size)
        if records:
            split = records[0].split
            video_counts[split] += 1
            by_split[split].extend(records)

    for split in ("train", "test"):
        write_jsonl(dirs.gt_file(split), by_split[split])
        sys.stdout.write(f"penn_action\t{split}\t{video_counts[split]}\t{len(by_split[split])}\n")
    return EXIT_OK


def _cmd_convert_coco(_args: argparse.Namespace, data_dir: Path) -> int:
    dirs = dataset_dirs(data_dir, "coco_val2017")
    ann_path = dirs.extracted / "annotations" / "person_keypoints_val2017.json"
    if not ann_path.is_file():
        raise EvalConfigError(f'không tìm thấy file nhãn COCO: "{ann_path}"')
    try:
        with ann_path.open("r", encoding="utf-8") as handle:
            payload = json.load(handle)
    except json.JSONDecodeError as exc:
        raise EvalContractError(f"JSON không hợp lệ: {exc.msg}", path="") from exc

    records = coco_to_records(payload)
    write_jsonl(dirs.gt_file("val"), records)
    image_count = len({rec.image_path for rec in records})
    sys.stdout.write(f"coco_val2017\tval\t{image_count}\t{len(records)}\n")
    return EXIT_OK


def _find_gt_jsonl_files(data_dir: Path) -> list[Path]:
    files: list[Path] = []
    for dataset in GT_DATASETS:
        gt_dir = dataset_dirs(data_dir, dataset).gt
        if gt_dir.is_dir():
            files.extend(sorted(gt_dir.glob("*.jsonl")))
    if not files:
        raise EvalConfigError("chưa có file GT JSONL; hãy chạy convert-penn hoặc convert-coco trước")
    return files


def _cmd_stats(_args: argparse.Namespace, data_dir: Path) -> int:
    records: list[GtRecord] = []
    for path in _find_gt_jsonl_files(data_dir):
        records.extend(read_jsonl(path, parse_gt_record))
    summary = compute_gt_stats(records)
    stats_path = data_dir / "gt" / "stats.json"
    stats_path.parent.mkdir(parents=True, exist_ok=True)
    rendered = json.dumps(summary, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    stats_path.write_text(rendered, encoding="utf-8")
    sys.stdout.write(f"stats\t{summary['records']}\t{stats_path}\n")
    return EXIT_OK


_COMMANDS: dict[str, _CommandHandler] = {
    "verify": _cmd_verify,
    "extract": _cmd_extract,
    "convert-penn": _cmd_convert_penn,
    "convert-coco": _cmd_convert_coco,
    "stats": _cmd_stats,
}


def main(argv: list[str] | None = None) -> int:
    """Điểm vào CLI `python -m app.eval.pose_data`; trả mã thoát 0/1/2 theo spec §2.12."""
    args = _build_parser().parse_args(argv)
    setup_logging(get_settings().LOG_LEVEL)
    try:
        data_dir = resolve_data_dir(args.data_dir)
        return _COMMANDS[args.command](args, data_dir)
    except (EvalConfigError, EvalDependencyError) as exc:
        logger.error("pose_data %s: %s", args.command, exc)
        return EXIT_CONFIG_ERROR
    except (EvalContractError, ArchiveSecurityError) as exc:
        logger.error("pose_data %s: %s", args.command, exc)
        return EXIT_FAILED
