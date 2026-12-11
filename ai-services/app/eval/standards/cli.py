"""CLI bộ tiêu chuẩn bài tập v3 (`python -m app.eval.standards`, spec §2.9)."""

from __future__ import annotations

import argparse
import logging
import sys
from collections.abc import Callable, Sequence
from datetime import date
from pathlib import Path

from app.core.config import get_settings
from app.core.logging import setup_logging
from app.eval.pose_accuracy.metrics_schema import parse_metrics
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, EvalDependencyError
from app.eval.pose_data.paths import REPO_ROOT, dataset_dirs, resolve_data_dir
from app.eval.standards.calibration_v3 import CalibrationInputs, build_proposals
from app.eval.standards.cli_io import (
    format_ec3d_summary,
    load_rules_with_bytes,
    parse_int_csv,
    parse_positive_float_csv,
    parse_yaw_spec,
    read_gt_jsonl,
    read_required_json,
    read_sequences_jsonl,
    write_sequences_jsonl,
)
from app.eval.standards.ec3d import (
    ALLOWED_PICKLE_GLOBALS,
    UnsafePickleError,
    inspect_pickle,
    load_ec3d,
    load_ec3d_map,
)
from app.eval.standards.proposals import apply_proposals_to_provenance, write_proposals
from app.eval.standards.provenance import check_coverage, parse_provenance
from app.eval.standards.provenance_init import (
    ProvenanceInputs,
    init_provenance,
    load_json_or_none,
    write_provenance,
)
from app.eval.standards.rule_cards import render_rule_cards
from app.eval.standards.yaw_sim import (
    max_yaw_for_error,
    run_yaw_sim,
    synthetic_squat_sequences,
    write_yaw_sim,
)
from app.video_worker.rules import POSE_RULES_PATH, PoseRulesError

logger = logging.getLogger(__name__)

EXIT_OK = 0
EXIT_CHECK_FAILED = 1
EXIT_CONFIG_ERROR = 2

DEFAULT_RULES_PATH: Path = POSE_RULES_PATH
DEFAULT_PROVENANCE_PATH: Path = REPO_ROOT / "shared" / "constants" / "pose-rules-provenance.json"
DEFAULT_LITERATURE_PATH: Path = (
    REPO_ROOT / "docs" / "research" / "pose-accuracy" / "sources" / "literature.json"
)
_ALLOWED_GLOBAL_NAMES: frozenset[str] = frozenset(
    f"{module}.{name}" for module, name in ALLOWED_PICKLE_GLOBALS
)

_CommandHandler = Callable[[argparse.Namespace], int]


def _add_ec3d_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    insp = sub.add_parser("inspect-ec3d", help="Liệt kê global trong pickle EC3D và thống kê nếu an toàn.")
    insp.add_argument("--raw", required=True, help="Đường dẫn tệp `data_3D.pickle`.")

    conv = sub.add_parser("convert-ec3d", help="Đổi `data_3D.pickle` sang `gt/ec3d/sequences.jsonl`.")
    conv.add_argument("--raw", required=True, help="Đường dẫn tệp `data_3D.pickle`.")
    conv.add_argument("--data-dir", default=None, help="Thư mục dữ liệu ngoài repo.")


def _add_provenance_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    init_p = sub.add_parser("init-provenance", help="Sinh hoặc cập nhật file provenance C6.")
    init_p.add_argument("--literature", default=None, help="Đường dẫn file `literature.json`.")
    init_p.add_argument("--accessed", default=None, help="Ngày truy cập ISO `YYYY-MM-DD`.")
    init_p.add_argument("--rules", default=None, help="Đường dẫn `pose-rules.json`.")
    init_p.add_argument("--out", default=None, help="Đường dẫn file provenance đầu ra.")

    chk = sub.add_parser("check", help="Kiểm schema và độ phủ của file provenance C6.")
    chk.add_argument("--provenance", default=None, help="Đường dẫn file provenance C6.")
    chk.add_argument("--rules", default=None, help="Đường dẫn `pose-rules.json`.")


def _add_analysis_parsers(sub: argparse._SubParsersAction[argparse.ArgumentParser]) -> None:
    yaw = sub.add_parser("yaw-sim", help="Chạy mô phỏng góc đặt camera E3.")
    src = yaw.add_mutually_exclusive_group(required=True)
    src.add_argument("--sequences", default=None, help="Đường dẫn JSONL `Sequence3D`.")
    src.add_argument("--synthetic", action="store_true", help="Dùng chuỗi squat tổng hợp sẵn.")
    yaw.add_argument("--yaw", default="0:90:5", help="Lưới yaw `start:stop:step` hoặc `a,b,c`.")
    yaw.add_argument("--pitch", default="0,15,30", help="Danh sách pitch cách nhau bằng dấu phẩy.")
    yaw.add_argument("--max-err", default="5,10", help="Ngưỡng sai số tối đa (độ) để tính max yaw.")
    yaw.add_argument("--out", required=True, help="Thư mục đầu ra cho CSV và Markdown.")

    cal = sub.add_parser("calibrate", help="Chạy hiệu chỉnh ngưỡng E6 và xuất bảng đề xuất.")
    cal.add_argument("--penn-train", required=True, help="Đường dẫn JSONL GT Penn Action train.")
    cal.add_argument("--ec3d", required=True, help="Đường dẫn JSONL `Sequence3D` của EC3D.")
    cal.add_argument("--metrics", required=True, help="Đường dẫn tệp C7 `metrics.json` điều kiện clean.")
    cal.add_argument("--out", required=True, help="Thư mục đầu ra cho `proposals.json` và `proposals.md`.")
    cal.add_argument("--update-provenance", action="store_true", help="Cập nhật thêm file provenance C6.")
    cal.add_argument("--run-id", default=None, help="Mã phiên chạy hiệu chỉnh.")
    cal.add_argument("--rules", default=None, help="Đường dẫn `pose-rules.json`.")
    cal.add_argument("--provenance", default=None, help="Đường dẫn file provenance khi cập nhật.")

    cards = sub.add_parser("cards", help="Sinh tài liệu thẻ luật Markdown.")
    cards.add_argument("--proposals", default=None, help="Đường dẫn `proposals.json` (tuỳ chọn).")
    cards.add_argument("--out", required=True, help="Đường dẫn file Markdown đầu ra.")
    cards.add_argument("--rules", default=None, help="Đường dẫn `pose-rules.json`.")
    cards.add_argument("--provenance", default=None, help="Đường dẫn file provenance C6.")


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m app.eval.standards",
        description="Bộ công cụ tiêu chuẩn bài tập v3: EC3D, provenance C6, E3 yaw-sim, E6 calibrate và thẻ luật.",
    )
    sub = parser.add_subparsers(dest="command", required=True)
    _add_ec3d_parsers(sub)
    _add_provenance_parsers(sub)
    _add_analysis_parsers(sub)
    return parser


def _cmd_inspect_ec3d(args: argparse.Namespace) -> int:
    raw_path = Path(args.raw)
    globals_found = inspect_pickle(raw_path)
    sys.stdout.write(f"globals ({len(globals_found)}):\n")
    for name in globals_found:
        sys.stdout.write(f"  {name}\n")
    disallowed = [name for name in globals_found if name not in _ALLOWED_GLOBAL_NAMES]
    if disallowed:
        msg = f"pickle chứa global không hợp lệ: {', '.join(disallowed)}"
        logger.error("standards inspect-ec3d: %s", msg)
        sys.stdout.write(f"UNSAFE: {msg}\n")
        return EXIT_CONFIG_ERROR
    sequences = load_ec3d(raw_path, load_ec3d_map())
    sys.stdout.write(format_ec3d_summary(sequences))
    return EXIT_OK


def _cmd_convert_ec3d(args: argparse.Namespace) -> int:
    data_dir = resolve_data_dir(args.data_dir)
    sequences = load_ec3d(Path(args.raw), load_ec3d_map())
    out_path = dataset_dirs(data_dir, "ec3d").gt / "sequences.jsonl"
    write_sequences_jsonl(out_path, sequences)
    sys.stdout.write(f"convert-ec3d\t{len(sequences)}\t{out_path}\n")
    return EXIT_OK


def _cmd_init_provenance(args: argparse.Namespace) -> int:
    rules_path = DEFAULT_RULES_PATH if args.rules is None else Path(args.rules)
    out_path = DEFAULT_PROVENANCE_PATH if args.out is None else Path(args.out)
    accessed = date.today().isoformat() if args.accessed is None else args.accessed
    literature = (
        load_json_or_none(DEFAULT_LITERATURE_PATH)
        if args.literature is None
        else read_required_json(Path(args.literature))
    )
    rules, rules_bytes = load_rules_with_bytes(rules_path)
    existing = load_json_or_none(out_path)
    payload = init_provenance(
        ProvenanceInputs(
            rules=rules,
            rules_bytes=rules_bytes,
            literature=literature,
            existing=existing,
            accessed=accessed,
        )
    )
    parse_provenance(payload, rules)
    write_provenance(out_path, payload)
    sys.stdout.write(f"init-provenance\t{len(rules.exercises)}\t{out_path}\n")
    return EXIT_OK


def _cmd_check(args: argparse.Namespace) -> int:
    rules_path = DEFAULT_RULES_PATH if args.rules is None else Path(args.rules)
    prov_path = DEFAULT_PROVENANCE_PATH if args.provenance is None else Path(args.provenance)
    rules, rules_bytes = load_rules_with_bytes(rules_path)
    prov = parse_provenance(read_required_json(prov_path), rules)
    issues = check_coverage(prov, rules, rules_bytes)
    if issues:
        for issue in issues:
            sys.stdout.write(f"{issue}\n")
        return EXIT_CHECK_FAILED
    sys.stdout.write(f"OK\t{len(prov.exercises)} exercises\t{prov_path}\n")
    return EXIT_OK


def _cmd_yaw_sim(args: argparse.Namespace) -> int:
    if args.synthetic:
        sequences = synthetic_squat_sequences()
    else:
        sequences = [
            seq for seq in read_sequences_jsonl(Path(args.sequences)) if seq.label_name == "correct"
        ]
        if not sequences:
            raise EvalConfigError("không có chuỗi nhãn 'correct' nào để chạy mô phỏng yaw-sim")
    yaws = parse_yaw_spec(args.yaw)
    pitches = parse_int_csv(args.pitch, "pitch")
    max_errs = parse_positive_float_csv(args.max_err, "max-err")
    result = run_yaw_sim(sequences, yaws, pitches)
    written = write_yaw_sim(result, Path(args.out))
    ref_pitch = 0 if 0 in pitches else pitches[0]
    for path in written:
        sys.stdout.write(f"wrote\t{path}\n")
    for err in max_errs:
        best = max_yaw_for_error(result, err, pitch=ref_pitch)
        sys.stdout.write(f"max_yaw\t{err:g}\t{ref_pitch}\t{'none' if best is None else best}\n")
    return EXIT_OK


def _cmd_calibrate(args: argparse.Namespace) -> int:
    rules_path = DEFAULT_RULES_PATH if args.rules is None else Path(args.rules)
    rules, rules_bytes = load_rules_with_bytes(rules_path)
    penn_records = read_gt_jsonl(Path(args.penn_train))
    ec3d_sequences = read_sequences_jsonl(Path(args.ec3d))
    metrics_path = Path(args.metrics)
    metrics = parse_metrics(read_required_json(metrics_path))
    run_id = args.run_id if args.run_id else (metrics_path.stem or "calibration-v3")
    proposals = build_proposals(
        CalibrationInputs(
            rules=rules,
            rules_bytes=rules_bytes,
            penn_records=penn_records,
            ec3d_sequences=ec3d_sequences,
            metrics=metrics,
            run_id=run_id,
        )
    )
    for path in write_proposals(proposals, Path(args.out)):
        sys.stdout.write(f"wrote\t{path}\n")
    if args.update_provenance:
        prov_path = DEFAULT_PROVENANCE_PATH if args.provenance is None else Path(args.provenance)
        updated = apply_proposals_to_provenance(read_required_json(prov_path), proposals)
        parse_provenance(updated, rules)
        write_provenance(prov_path, updated)
        sys.stdout.write(f"updated\t{prov_path}\n")
    return EXIT_OK


def _cmd_cards(args: argparse.Namespace) -> int:
    rules_path = DEFAULT_RULES_PATH if args.rules is None else Path(args.rules)
    prov_path = DEFAULT_PROVENANCE_PATH if args.provenance is None else Path(args.provenance)
    rules, _ = load_rules_with_bytes(rules_path)
    prov = parse_provenance(read_required_json(prov_path), rules)
    proposals = None if args.proposals is None else read_required_json(Path(args.proposals))
    markdown = render_rule_cards(rules, prov, proposals)
    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(markdown, encoding="utf-8", newline="\n")
    sys.stdout.write(f"cards\t{out_path}\n")
    return EXIT_OK


_COMMANDS: dict[str, _CommandHandler] = {
    "inspect-ec3d": _cmd_inspect_ec3d,
    "convert-ec3d": _cmd_convert_ec3d,
    "init-provenance": _cmd_init_provenance,
    "check": _cmd_check,
    "yaw-sim": _cmd_yaw_sim,
    "calibrate": _cmd_calibrate,
    "cards": _cmd_cards,
}


def main(argv: Sequence[str] | None = None) -> int:
    """Điểm vào CLI `python -m app.eval.standards`; trả mã thoát 0/1/2 theo spec §2.9."""
    raw_argv = tuple(sys.argv[1:] if argv is None else argv)
    args = _build_parser().parse_args(list(raw_argv))
    setup_logging(get_settings().LOG_LEVEL)
    try:
        return _COMMANDS[args.command](args)
    except (EvalConfigError, EvalDependencyError, UnsafePickleError, PoseRulesError, OSError) as exc:
        logger.error("standards %s: %s", args.command, exc)
        return EXIT_CONFIG_ERROR
    except EvalContractError as exc:
        logger.error("standards %s: %s", args.command, exc)
        sys.stdout.write(f"{exc}\n")
        return EXIT_CHECK_FAILED
