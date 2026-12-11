"""CLI đánh giá đếm rep, độ khớp app–worker và bắt lỗi form (`python -m app.eval.rep_form`, spec §2.7)."""

from __future__ import annotations

import argparse
import logging
import sys
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, EvalDependencyError
from app.eval.rep_form.cli_data import DATA_COMMANDS, add_data_parsers
from app.eval.rep_form.form_metrics import score_form
from app.eval.rep_form.mistakes_map import load_mistakes_map
from app.eval.rep_form.parity import compare_engines
from app.eval.rep_form.rep_metrics import (
    RepTruth,
    pred_counts,
    rep_count_metrics,
    rep_truth_from_records,
    rep_truth_from_sequences,
)
from app.eval.rep_form.repcount import load_records_jsonl
from app.eval.rep_form.replay_io import load_replay_dir, load_sequence_dir
from app.eval.rep_form.report import write_form_report, write_parity_report, write_rep_report
from app.video_worker.rules import PoseRulesError

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_CHECK_FAILED = 1
EXIT_CONFIG_ERROR = 2

_CommandHandler = Callable[[argparse.Namespace], int]


def _add_scoring_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    reps = sub.add_parser("score-reps", help="Chấm chỉ số đếm rep (E7) từ thư mục C5 và nhãn GT.")
    reps.add_argument("--pred", action="append", required=True, help="Thư mục C5 chứa dự đoán (lặp lại được).")
    reps.add_argument("--gt", required=True, help="Tệp JSONL RepCount hoặc thư mục chuỗi C4.")
    reps.add_argument("--out", required=True, help="Thư mục ghi báo cáo.")

    par = sub.add_parser("parity", help="So khớp kết quả replay C5 giữa engine app (ts) và worker (py).")
    par.add_argument("--a", required=True, help="Thư mục C5 của engine app (`ts`).")
    par.add_argument("--b", required=True, help="Thư mục C5 của engine worker (`py`).")
    par.add_argument("--out", required=True, help="Thư mục ghi báo cáo.")

    form = sub.add_parser("score-form", help="Chấm bắt lỗi form (E8) và báo nhầm mỗi phút (E11).")
    form.add_argument("--pred", required=True, help="Thư mục C5 chứa dự đoán.")
    form.add_argument("--sequences", required=True, help="Thư mục chuỗi C4 chứa nhãn lỗi EC3D.")
    form.add_argument("--out", required=True, help="Thư mục ghi báo cáo.")


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.eval.rep_form",
        description="Bộ công cụ đánh giá đếm rep (E7), độ khớp app–worker và bắt lỗi form (E8/E11).",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    add_data_parsers(sub)
    _add_scoring_parsers(sub)
    return parser


def _write_paths_stdout(paths: Sequence[Path]) -> None:
    for path in paths:
        sys.stdout.write(f"wrote\t{path}\n")


def _resolve_pred_dirs(raw_preds: Sequence[str]) -> list[tuple[str, Path]]:
    resolved: list[tuple[str, Path]] = []
    seen_labels: set[str] = set()
    for raw in raw_preds:
        pred_dir = Path(raw)
        label = pred_dir.name
        if not label:
            raise EvalConfigError(f"đường dẫn --pred không có tên thư mục hợp lệ: {raw!r}")
        if label in seen_labels:
            raise EvalConfigError(f"trùng tên thư mục --pred: {label!r}")
        seen_labels.add(label)
        resolved.append((label, pred_dir))
    return resolved


def _load_rep_gt(gt_path: Path) -> tuple[dict[str, RepTruth], str]:
    if gt_path.is_file():
        return rep_truth_from_records(load_records_jsonl(gt_path)), "repcount_records"
    if gt_path.is_dir():
        return rep_truth_from_sequences(load_sequence_dir(gt_path)), "c4_sequences"
    raise EvalConfigError(f"không tìm thấy tệp hoặc thư mục --gt: {gt_path}")


def _cmd_score_reps(args: argparse.Namespace) -> int:
    pred_items = _resolve_pred_dirs(args.pred)
    gt_path = Path(args.gt)
    gt, gt_kind = _load_rep_gt(gt_path)
    runs = [
        {"pred": label, "metrics": rep_count_metrics(pred_counts(load_replay_dir(pred_dir)), gt)}
        for label, pred_dir in pred_items
    ]
    payload: dict[str, Any] = {
        "gt": gt_path.name,
        "gt_kind": gt_kind,
        "runs": runs,
    }
    _write_paths_stdout(write_rep_report(Path(args.out), payload))
    return EXIT_OK


def _cmd_parity(args: argparse.Namespace) -> int:
    a_dir = Path(args.a)
    b_dir = Path(args.b)
    report = compare_engines(a_dir, b_dir)
    payload: dict[str, Any] = {
        "a": a_dir.name,
        "b": b_dir.name,
        **report.to_json_dict(),
    }
    _write_paths_stdout(write_parity_report(Path(args.out), payload))
    return EXIT_OK


def _cmd_score_form(args: argparse.Namespace) -> int:
    pred_dir = Path(args.pred)
    seq_dir = Path(args.sequences)
    result = score_form(load_replay_dir(pred_dir), load_sequence_dir(seq_dir), load_mistakes_map())
    payload: dict[str, Any] = {
        "pred": pred_dir.name,
        "sequences": seq_dir.name,
        **result,
    }
    _write_paths_stdout(write_form_report(Path(args.out), payload))
    return EXIT_OK


_COMMANDS: dict[str, _CommandHandler] = {
    **DATA_COMMANDS,
    "score-reps": _cmd_score_reps,
    "parity": _cmd_parity,
    "score-form": _cmd_score_form,
}


def main(argv: Sequence[str] | None = None) -> int:
    """Điểm vào CLI `python -m app.eval.rep_form`; trả mã thoát 0/1/2 theo quy ước CLI eval."""
    raw_argv = tuple(sys.argv[1:] if argv is None else argv)
    args = _build_parser().parse_args(list(raw_argv))
    setup_logging(get_settings().LOG_LEVEL)
    try:
        return _COMMANDS[args.command](args)
    except (EvalConfigError, EvalDependencyError, PoseRulesError, OSError) as exc:
        logger.error("rep_form %s: %s", args.command, exc)
        return EXIT_CONFIG_ERROR
    except EvalContractError as exc:
        logger.error("rep_form %s: %s", args.command, exc)
        sys.stdout.write(f"{exc}\n")
        return EXIT_CHECK_FAILED
