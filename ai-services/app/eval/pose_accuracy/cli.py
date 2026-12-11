"""CLI đánh giá độ chính xác khớp và sai số góc (`python -m app.eval.pose_accuracy`, spec §2.12)."""

from __future__ import annotations

import argparse
import logging
import sys
from collections.abc import Callable, Sequence
from pathlib import Path

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions
from app.eval.pose_accuracy.metrics_schema import COMPARE_METRICS
from app.eval.pose_accuracy.predict import GtSelection, PredictJob, predict_to_file
from app.eval.pose_accuracy.predictions import CONDITIONS, PROTOCOLS
from app.eval.pose_accuracy.runners import (
    BLAZEPOSE_MODES,
    BLAZEPOSE_VARIANTS,
    BlazePoseRunner,
    PoseRunner,
    YoloRunner,
)
from app.eval.pose_accuracy.scoring import (
    CompareRequest,
    ScoreRequest,
    compare_predictions,
    score_run,
)
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, EvalDependencyError
from app.eval.pose_data.paths import resolve_data_dir
from app.eval.pose_data.records import GT_DATASETS, GT_SPLITS

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_CONTRACT_ERROR = 1
EXIT_CONFIG_ERROR = 2

_CommandHandler = Callable[[argparse.Namespace, Path, tuple[str, ...]], int]


def _add_predict_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
    common: argparse.ArgumentParser,
) -> None:
    pred_p = sub.add_parser("predict", parents=[common], help="Chạy runner trên GT và ghi dự đoán C3.")
    pred_p.add_argument("--dataset", required=True, choices=GT_DATASETS, help="Bộ dữ liệu GT.")
    pred_p.add_argument("--split", required=True, choices=GT_SPLITS, help="Split dữ liệu.")
    pred_p.add_argument("--fitness-only", action="store_true", help="Chỉ giữ các bài tập thể hình.")
    pred_p.add_argument("--stride", type=int, default=1, help="Bước nhảy khung hình khi lấy mẫu.")
    pred_p.add_argument("--max-per-video", type=int, default=None, help="Số khung tối đa mỗi video.")
    pred_p.add_argument("--runner", required=True, choices=("blazepose", "yolo"), help="Loại runner.")
    pred_p.add_argument("--task", default=None, help="Đường dẫn file .task (bắt buộc cho blazepose).")
    pred_p.add_argument("--variant", default="full", choices=BLAZEPOSE_VARIANTS, help="Biến thể BlazePose.")
    pred_p.add_argument("--mode", default="video", choices=BLAZEPOSE_MODES, help="Chế độ chạy BlazePose.")
    pred_p.add_argument("--weights", default=None, help="Đường dẫn file trọng số .pt (bắt buộc cho yolo).")
    pred_p.add_argument("--condition", default="clean", choices=CONDITIONS, help="Điều kiện nhiễu E4.")
    pred_p.add_argument("--protocol", default="full_frame", choices=PROTOCOLS, help="Giao thức khung ảnh.")
    pred_p.add_argument("--run-id", required=True, help="Mã phiên chạy dạng ^[a-z0-9][a-z0-9._-]{2,63}$.")
    pred_p.add_argument("--limit", type=int, default=None, help="Giới hạn tổng số khung xử lý.")


def _add_score_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
    common: argparse.ArgumentParser,
) -> None:
    score_p = sub.add_parser("score", parents=[common], help="Chấm chỉ số C7 và xuất bộ báo cáo.")
    score_p.add_argument("--run-id", required=True, help="Mã phiên chạy cần chấm.")
    score_p.add_argument("--out", required=True, help="Thư mục đầu ra cho báo cáo.")
    score_p.add_argument("--n-boot", type=int, default=1000, help="Số lần lấy mẫu bootstrap theo cụm.")
    score_p.add_argument("--seed", type=int, default=0, help="Hạt giống ngẫu nhiên bootstrap.")
    score_p.add_argument("--include-occluded", action="store_true", help="Chấm cả khớp bị che khuất (v = 1).")


def _add_compare_parser(
    sub: argparse._SubParsersAction[argparse.ArgumentParser],
    common: argparse.ArgumentParser,
) -> None:
    cmp_p = sub.add_parser("compare", parents=[common], help="So sánh cặp hai tệp dự đoán C3 theo cụm.")
    cmp_p.add_argument("--a", required=True, help="Đường dẫn tệp dự đoán A.")
    cmp_p.add_argument("--b", required=True, help="Đường dẫn tệp dự đoán B.")
    cmp_p.add_argument("--metric", required=True, choices=COMPARE_METRICS, help="Chỉ số cần so sánh.")
    cmp_p.add_argument("--out", required=True, help="Đường dẫn tệp JSON đầu ra `sw-compare/v1`.")
    cmp_p.add_argument("--seed", type=int, default=0, help="Hạt giống ngẫu nhiên bootstrap và sign-flip.")
    cmp_p.add_argument("--n-boot", type=int, default=1000, help="Số lần lấy mẫu bootstrap.")
    cmp_p.add_argument("--include-occluded", action="store_true", help="Chấm cả khớp bị che khuất (v = 1).")


def _build_parser() -> argparse.ArgumentParser:
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument(
        "--data-dir",
        default=None,
        help="Thư mục dữ liệu công khai ngoài repo (mặc định dùng AI_EVAL_PUBLIC_DATA_DIR).",
    )
    parser = argparse.ArgumentParser(
        prog="python -m app.eval.pose_accuracy",
        description="Chạy dự đoán, chấm độ chính xác khớp/góc và so sánh mô hình tư thế.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    _add_predict_parser(sub, common)
    _add_score_parser(sub, common)
    _add_compare_parser(sub, common)
    return parser


def build_runner(args: argparse.Namespace) -> PoseRunner:
    """Khởi tạo `BlazePoseRunner` hoặc `YoloRunner` từ tham số CLI; thiếu đường dẫn trọng số → `EvalConfigError`."""
    if args.runner == "blazepose":
        if not args.task:
            raise EvalConfigError("runner blazepose bắt buộc truyền --task <file .task>")
        return BlazePoseRunner(Path(args.task), args.variant, args.mode)
    if args.runner == "yolo":
        if not args.weights:
            raise EvalConfigError("runner yolo bắt buộc truyền --weights <file .pt>")
        return YoloRunner(args.weights)
    raise EvalConfigError(f'runner không hợp lệ: "{args.runner}"')


def _cmd_predict(args: argparse.Namespace, data_dir: Path, _raw_argv: tuple[str, ...]) -> int:
    runner = build_runner(args)
    selection = GtSelection(
        dataset=args.dataset,
        split=args.split,
        fitness_only=args.fitness_only,
        stride=args.stride,
        max_per_video=args.max_per_video,
        limit=args.limit,
    )
    job = PredictJob(run_id=args.run_id, condition=args.condition, protocol=args.protocol)
    out_path = predict_to_file(runner, data_dir, selection, job)
    sys.stdout.write(f"predict\t{runner.model_id}\t{out_path}\n")
    return EXIT_OK


def _cmd_score(args: argparse.Namespace, data_dir: Path, raw_argv: tuple[str, ...]) -> int:
    options = ScoreOptions(
        include_occluded=args.include_occluded,
        n_boot=args.n_boot,
        seed=args.seed,
    )
    request = ScoreRequest(
        data_dir=data_dir,
        run_id=args.run_id,
        out_dir=Path(args.out),
        options=options,
        argv=raw_argv,
    )
    result = score_run(request)
    sys.stdout.write(f"score\t{len(result.metrics_files)}\t{result.summary_file}\n")
    return EXIT_OK


def _cmd_compare(args: argparse.Namespace, data_dir: Path, _raw_argv: tuple[str, ...]) -> int:
    request = CompareRequest(
        data_dir=data_dir,
        path_a=Path(args.a),
        path_b=Path(args.b),
        metric=args.metric,
        out_path=Path(args.out),
        seed=args.seed,
        n_boot=args.n_boot,
        include_occluded=args.include_occluded,
    )
    payload = compare_predictions(request)
    sys.stdout.write(f"compare\t{payload['metric']}\t{payload['n_pairs']}\t{args.out}\n")
    return EXIT_OK


_COMMANDS: dict[str, _CommandHandler] = {
    "predict": _cmd_predict,
    "score": _cmd_score,
    "compare": _cmd_compare,
}


def main(argv: Sequence[str] | None = None) -> int:
    """Điểm vào CLI `python -m app.eval.pose_accuracy`; trả mã thoát 0/1/2 theo spec §2.12."""
    raw_argv = tuple(sys.argv[1:] if argv is None else argv)
    args = _build_parser().parse_args(list(raw_argv))
    setup_logging(get_settings().LOG_LEVEL)
    try:
        data_dir = resolve_data_dir(args.data_dir)
        return _COMMANDS[args.command](args, data_dir, raw_argv)
    except (EvalConfigError, EvalDependencyError) as exc:
        logger.error("pose_accuracy %s: %s", args.command, exc)
        return EXIT_CONFIG_ERROR
    except EvalContractError as exc:
        logger.error("pose_accuracy %s: %s", args.command, exc)
        return EXIT_CONTRACT_ERROR
