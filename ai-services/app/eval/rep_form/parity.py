"""So khớp kết quả replay C5 giữa engine app (`ts`) và engine worker (`py`) (spec §2.4, D17)."""

from __future__ import annotations

import statistics
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.pose_data.errors import fail
from app.eval.pose_data.replay import ReplayPrediction
from app.eval.rep_form.replay_io import load_replay_dir

STATUS_OK = "ok"
STATUS_MISSING = "missing"
SIDE_TS = "ts"
SIDE_PY = "py"

KNOWN_DIFFERENCES: tuple[str, ...] = (
    "Worker debounce theo số khung, app debounce theo thời gian (ms).",
    "Worker reset bộ lọc theo `>` thay vì `>=` như app.",
    "Worker không ghi mã partial vào `mistake_counts` (chỉ có `rep_events[].is_full_rom = false`); app có ghi.",
    "`evaluated_frames` của worker là số khung đo được góc (`AnalysisSummary.measured_frames`), không cùng định nghĩa với app.",
    "`mistake_counts` của worker đếm theo khung (`count_unit = \"frames\"`), app đếm theo lần (`\"issues\"`); "
    "độ khớp chỉ so tập mã (Jaccard), không so giá trị đếm.",
)


@dataclass(frozen=True)
class SequenceParity:
    """Kết quả so khớp cho một `sequence_id` giữa phía app (`ts`) và phía worker (`py`)."""

    sequence_id: str
    exercise_slug: str
    status: str
    missing_side: str | None
    rep_count_ts: int | None
    rep_count_py: int | None
    is_rep_count_match: bool | None
    start_offset_diffs_ms: tuple[int, ...]
    codes_ts: tuple[str, ...] | None
    codes_py: tuple[str, ...] | None
    jaccard: float | None
    is_same_rules: bool | None

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 12 khoá cố định để ghi báo cáo tất định."""
        return {
            "sequence_id": self.sequence_id,
            "exercise_slug": self.exercise_slug,
            "status": self.status,
            "missing_side": self.missing_side,
            "rep_count_ts": self.rep_count_ts,
            "rep_count_py": self.rep_count_py,
            "is_rep_count_match": self.is_rep_count_match,
            "start_offset_diffs_ms": list(self.start_offset_diffs_ms),
            "codes_ts": None if self.codes_ts is None else list(self.codes_ts),
            "codes_py": None if self.codes_py is None else list(self.codes_py),
            "jaccard": self.jaccard,
            "is_same_rules": self.is_same_rules,
        }


@dataclass(frozen=True)
class ParityReport:
    """Báo cáo tổng hợp độ khớp app–worker và danh sách chi tiết từng chuỗi."""

    n_sequences: int
    n_compared: int
    n_missing: int
    n_missing_ts: int
    n_missing_py: int
    n_rules_mismatch: int
    rep_count_match_rate: float | None
    start_offset_diff_mean_ms: float | None
    start_offset_diff_median_ms: float | None
    jaccard_mean: float | None
    known_differences: tuple[str, ...]
    sequences: tuple[SequenceParity, ...]

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 12 khoá cố định; số chưa làm tròn."""
        return {
            "n_sequences": self.n_sequences,
            "n_compared": self.n_compared,
            "n_missing": self.n_missing,
            "n_missing_ts": self.n_missing_ts,
            "n_missing_py": self.n_missing_py,
            "n_rules_mismatch": self.n_rules_mismatch,
            "rep_count_match_rate": self.rep_count_match_rate,
            "start_offset_diff_mean_ms": self.start_offset_diff_mean_ms,
            "start_offset_diff_median_ms": self.start_offset_diff_median_ms,
            "jaccard_mean": self.jaccard_mean,
            "known_differences": list(self.known_differences),
            "sequences": [seq.to_json_dict() for seq in self.sequences],
        }


def _validate_side(preds: Mapping[str, ReplayPrediction], expected_side: str) -> None:
    # Chặn nhầm thứ tự tham số `--a`/`--b` trước khi ghép hai phía.
    for sequence_id in sorted(preds):
        pred = preds[sequence_id]
        if pred.engine != expected_side:
            fail(
                f"{expected_side}:{sequence_id}.engine",
                f"phía {expected_side!r} yêu cầu engine={expected_side!r}, nhận {pred.engine!r}",
            )


def _sorted_codes(pred: ReplayPrediction) -> tuple[str, ...]:
    return tuple(sorted({code for code, _ in pred.mistake_counts}))


def _jaccard(codes_ts: Sequence[str], codes_py: Sequence[str]) -> float:
    set_ts = set(codes_ts)
    set_py = set(codes_py)
    union = set_ts | set_py
    if not union:
        return 1.0
    return float(len(set_ts & set_py) / len(union))


def _start_offset_diffs(ts_pred: ReplayPrediction, py_pred: ReplayPrediction) -> tuple[int, ...]:
    ts_events = sorted(ts_pred.rep_events, key=lambda event: event.rep_no)
    py_events = sorted(py_pred.rep_events, key=lambda event: event.rep_no)
    return tuple(
        abs(ts_ev.start_offset_ms - py_ev.start_offset_ms)
        for ts_ev, py_ev in zip(ts_events, py_events)
    )


def _compare_pair(
    sequence_id: str,
    ts_pred: ReplayPrediction,
    py_pred: ReplayPrediction,
) -> SequenceParity:
    if ts_pred.exercise_slug != py_pred.exercise_slug:
        fail(
            f"{sequence_id}.exercise_slug",
            f"khác exercise_slug giữa ts ({ts_pred.exercise_slug!r}) và py ({py_pred.exercise_slug!r})",
        )
    codes_ts = _sorted_codes(ts_pred)
    codes_py = _sorted_codes(py_pred)
    return SequenceParity(
        sequence_id=sequence_id,
        exercise_slug=ts_pred.exercise_slug,
        status=STATUS_OK,
        missing_side=None,
        rep_count_ts=ts_pred.rep_count,
        rep_count_py=py_pred.rep_count,
        is_rep_count_match=ts_pred.rep_count == py_pred.rep_count,
        start_offset_diffs_ms=_start_offset_diffs(ts_pred, py_pred),
        codes_ts=codes_ts,
        codes_py=codes_py,
        jaccard=_jaccard(codes_ts, codes_py),
        is_same_rules=ts_pred.rules_sha256 == py_pred.rules_sha256,
    )


def _missing_parity(
    sequence_id: str,
    present: ReplayPrediction,
    missing_side: str,
) -> SequenceParity:
    is_missing_ts = missing_side == SIDE_TS
    codes = _sorted_codes(present)
    return SequenceParity(
        sequence_id=sequence_id,
        exercise_slug=present.exercise_slug,
        status=STATUS_MISSING,
        missing_side=missing_side,
        rep_count_ts=None if is_missing_ts else present.rep_count,
        rep_count_py=present.rep_count if is_missing_ts else None,
        is_rep_count_match=None,
        start_offset_diffs_ms=(),
        codes_ts=None if is_missing_ts else codes,
        codes_py=codes if is_missing_ts else None,
        jaccard=None,
        is_same_rules=None,
    )


def _offset_diff_stats(compared: Sequence[SequenceParity]) -> tuple[float | None, float | None]:
    diffs: list[int] = []
    for seq in compared:
        diffs.extend(seq.start_offset_diffs_ms)
    if not diffs:
        return None, None
    return float(statistics.fmean(diffs)), float(statistics.median(diffs))


def _mean_jaccard(compared: Sequence[SequenceParity]) -> float | None:
    values = [seq.jaccard for seq in compared if seq.jaccard is not None]
    if not values:
        return None
    return float(statistics.fmean(values))


def _count_missing_sides(sequences: Sequence[SequenceParity]) -> tuple[int, int]:
    n_missing_ts = 0
    n_missing_py = 0
    for seq in sequences:
        if seq.missing_side == SIDE_TS:
            n_missing_ts += 1
        elif seq.missing_side == SIDE_PY:
            n_missing_py += 1
    return n_missing_ts, n_missing_py


def _compared_match_stats(compared: Sequence[SequenceParity]) -> tuple[int, float | None]:
    if not compared:
        return 0, None
    n_rules_mismatch = sum(seq.is_same_rules is False for seq in compared)
    n_rep_matches = sum(seq.is_rep_count_match is True for seq in compared)
    return n_rules_mismatch, float(n_rep_matches / len(compared))


def _build_report(sequences: tuple[SequenceParity, ...]) -> ParityReport:
    compared = [seq for seq in sequences if seq.status == STATUS_OK]
    n_missing_ts, n_missing_py = _count_missing_sides(sequences)
    n_rules_mismatch, rep_rate = _compared_match_stats(compared)
    diff_mean, diff_median = _offset_diff_stats(compared)
    return ParityReport(
        n_sequences=len(sequences),
        n_compared=len(compared),
        n_missing=n_missing_ts + n_missing_py,
        n_missing_ts=n_missing_ts,
        n_missing_py=n_missing_py,
        n_rules_mismatch=n_rules_mismatch,
        rep_count_match_rate=rep_rate,
        start_offset_diff_mean_ms=diff_mean,
        start_offset_diff_median_ms=diff_median,
        jaccard_mean=_mean_jaccard(compared),
        known_differences=KNOWN_DIFFERENCES,
        sequences=sequences,
    )


def compare_predictions(
    ts_preds: Mapping[str, ReplayPrediction],
    py_preds: Mapping[str, ReplayPrediction],
) -> ParityReport:
    """So khớp hai tập kết quả C5 đã đọc sẵn theo `sequence_id`, không thực hiện I/O."""
    _validate_side(ts_preds, SIDE_TS)
    _validate_side(py_preds, SIDE_PY)
    results: list[SequenceParity] = []
    for sequence_id in sorted(set(ts_preds) | set(py_preds)):
        ts_pred = ts_preds.get(sequence_id)
        py_pred = py_preds.get(sequence_id)
        if ts_pred is not None and py_pred is not None:
            results.append(_compare_pair(sequence_id, ts_pred, py_pred))
        elif ts_pred is not None:
            results.append(_missing_parity(sequence_id, ts_pred, SIDE_PY))
        elif py_pred is not None:
            results.append(_missing_parity(sequence_id, py_pred, SIDE_TS))
    return _build_report(tuple(results))


def compare_engines(ts_dir: Path, py_dir: Path) -> ParityReport:
    """Đọc hai thư mục C5 của app (`ts`) và worker (`py`) rồi so khớp theo `sequence_id`."""
    return compare_predictions(load_replay_dir(ts_dir), load_replay_dir(py_dir))
