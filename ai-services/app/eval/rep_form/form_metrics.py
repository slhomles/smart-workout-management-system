"""Chấm bắt lỗi form (P/R/F1, macro-F1, ma trận nhầm lẫn, uncovered, báo nhầm/phút; spec §2.6, D9, D16)."""

from __future__ import annotations

import math
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass

from app.eval.pose_data.errors import fail
from app.eval.pose_data.replay import ReplayPrediction
from app.eval.pose_data.sequences import LandmarkSequence
from app.eval.rep_form.mistakes_map import (
    OUTCOME_NONE,
    OUTCOME_UNCOVERED,
    PARTIAL_ROM_CODE,
    MistakesMap,
)

_SECONDS_PER_MINUTE = 60.0
_COUNT_UNIT_ISSUES = "issues"
_COUNT_UNIT_FRAMES = "frames"


@dataclass(frozen=True)
class _ScoredSequence:
    """Thông tin rút gọn của một chuỗi được chấm để tính chỉ số P/R/F1, nhầm lẫn và báo nhầm."""

    act: str
    expected: str
    predicted: frozenset[str]
    alarms: int
    minutes: float


@dataclass(frozen=True)
class _PartitionedSequences:
    """Kết quả phân loại toàn bộ chuỗi C4 thành nhóm chấm, thiếu dự đoán và chưa bao phủ."""

    scored: tuple[_ScoredSequence, ...]
    n_missing: int
    uncovered: list[dict[str, object]]


def _predicted_codes(pred: ReplayPrediction) -> frozenset[str]:
    codes = {code for code, _ in pred.mistake_counts}
    if any(event.is_full_rom is False for event in pred.rep_events):
        codes.add(PARTIAL_ROM_CODE)
    return frozenset(codes)


def _count_alarms(pred: ReplayPrediction, seq_id: str) -> int:
    # Với count_unit="frames", mỗi mã trong mistake_counts tính 1 lần báo để không phóng đại theo số khung (D9).
    if pred.count_unit == _COUNT_UNIT_ISSUES:
        return sum(count for _, count in pred.mistake_counts)
    if pred.count_unit == _COUNT_UNIT_FRAMES:
        return len(pred.mistake_counts)
    fail(f"{seq_id}.count_unit", f"count_unit không hợp lệ: {pred.count_unit!r}")


def _duration_minutes(seq: LandmarkSequence, seq_id: str) -> float:
    if not math.isfinite(seq.fps) or seq.fps <= 0.0:
        fail(f"{seq_id}.fps", "fps phải là số dương hữu hạn")
    return float(len(seq.frames)) / float(seq.fps) / _SECONDS_PER_MINUTE


def _partition_sequences(
    predictions: Mapping[str, ReplayPrediction],
    sequences: Mapping[str, LandmarkSequence],
    mistakes: MistakesMap,
) -> _PartitionedSequences:
    scored: list[_ScoredSequence] = []
    uncovered_counts: Counter[tuple[str, str]] = Counter()
    n_missing = 0
    for seq_id in sorted(sequences):
        seq = sequences[seq_id]
        act = mistakes.act_for_slug(seq.exercise_slug, f"{seq_id}.exercise_slug")
        if not seq.labels.dataset_mistakes:
            fail(f"{seq_id}.labels.dataset_mistakes", "thiếu nhãn lỗi EC3D")
        label = seq.labels.dataset_mistakes[0]
        outcome = mistakes.expected(act, label, f"{seq_id}.labels.dataset_mistakes[0]")
        if outcome == OUTCOME_UNCOVERED:
            uncovered_counts[(act, label)] += 1
            continue
        pred = predictions.get(seq_id)
        if pred is None:
            n_missing += 1
            continue
        scored.append(
            _ScoredSequence(
                act=act,
                expected=outcome,
                predicted=_predicted_codes(pred),
                alarms=_count_alarms(pred, seq_id),
                minutes=_duration_minutes(seq, seq_id),
            )
        )
    uncovered = [
        {"act": act, "label": label, "n_sequences": count}
        for (act, label), count in sorted(uncovered_counts.items())
    ]
    return _PartitionedSequences(scored=tuple(scored), n_missing=n_missing, uncovered=uncovered)


def _compute_f1(precision: float | None, recall: float | None) -> float | None:
    if precision is None or recall is None:
        return None
    if precision + recall == 0.0:
        return 0.0
    return float(2.0 * precision * recall / (precision + recall))


def _count_binary_outcomes(code: str, items: Sequence[_ScoredSequence]) -> tuple[int, int, int]:
    tp = fp = fn = 0
    for item in items:
        is_expected = item.expected == code
        is_predicted = code in item.predicted
        if is_expected and is_predicted:
            tp += 1
        elif is_predicted:
            fp += 1
        elif is_expected:
            fn += 1
    return tp, fp, fn


def _code_metric_row(
    act: str,
    code: str,
    items: Sequence[_ScoredSequence],
) -> tuple[dict[str, object], float | None]:
    tp, fp, fn = _count_binary_outcomes(code, items)
    support = tp + fn
    precision = None if (tp + fp) == 0 else float(tp / (tp + fp))
    recall = None if support == 0 else float(tp / support)
    f1 = _compute_f1(precision, recall)
    row: dict[str, object] = {
        "act": act,
        "code": code,
        "support": support,
        "tp": tp,
        "fp": fp,
        "fn": fn,
        "precision": precision,
        "recall": recall,
        "f1": f1,
    }
    return row, f1


def _build_per_code(
    by_act: Mapping[str, list[_ScoredSequence]],
    mistakes: MistakesMap,
) -> tuple[list[dict[str, object]], float | None]:
    rows: list[dict[str, object]] = []
    valid_f1s: list[float] = []
    for act in sorted(by_act):
        items = by_act[act]
        for code in mistakes.covered_codes(act):
            row, f1 = _code_metric_row(act, code, items)
            rows.append(row)
            if f1 is not None:
                valid_f1s.append(f1)
    macro_f1 = None if not valid_f1s else float(sum(valid_f1s) / len(valid_f1s))
    return rows, macro_f1


def _act_confusion(items: Sequence[_ScoredSequence], covered: tuple[str, ...]) -> dict[str, object]:
    rows = [OUTCOME_NONE, *covered]
    cols = [*covered, OUTCOME_NONE]
    row_idx = {name: idx for idx, name in enumerate(rows)}
    col_idx = {name: idx for idx, name in enumerate(cols)}
    counts = [[0 for _ in cols] for _ in rows]
    covered_set = set(covered)
    for item in items:
        r = row_idx[item.expected]
        matched = item.predicted & covered_set
        if not matched:
            counts[r][col_idx[OUTCOME_NONE]] += 1
        else:
            for code in matched:
                counts[r][col_idx[code]] += 1
    return {"rows": rows, "cols": cols, "counts": counts}


def _false_alarm_block(items: Sequence[_ScoredSequence]) -> dict[str, object]:
    alarms = sum(item.alarms for item in items)
    minutes = float(sum(item.minutes for item in items))
    per_minute = None if minutes == 0.0 else float(alarms / minutes)
    return {
        "n_sequences": len(items),
        "alarms": alarms,
        "minutes": minutes,
        "per_minute": per_minute,
    }


def _build_false_alarms(scored: Sequence[_ScoredSequence]) -> dict[str, object]:
    none_items = [item for item in scored if item.expected == OUTCOME_NONE]
    by_act: dict[str, list[_ScoredSequence]] = {}
    for item in none_items:
        by_act.setdefault(item.act, []).append(item)
    per_act = {act: _false_alarm_block(by_act[act]) for act in sorted(by_act)}
    return {"overall": _false_alarm_block(none_items), "per_act": per_act}


def score_form(
    predictions: Mapping[str, ReplayPrediction],
    sequences: Mapping[str, LandmarkSequence],
    mistakes: MistakesMap,
) -> dict[str, object]:
    """Chấm P/R/F1 theo mã lỗi, macro-F1, ma trận nhầm lẫn, `uncovered` và báo nhầm mỗi phút."""
    part = _partition_sequences(predictions, sequences, mistakes)
    n_extra = sum(1 for seq_id in predictions if seq_id not in sequences)
    by_act: dict[str, list[_ScoredSequence]] = {}
    for item in part.scored:
        by_act.setdefault(item.act, []).append(item)
    per_code, macro_f1 = _build_per_code(by_act, mistakes)
    confusion = {act: _act_confusion(by_act[act], mistakes.covered_codes(act)) for act in sorted(by_act)}
    return {
        "n_sequences": len(sequences),
        "n_scored": len(part.scored),
        "n_missing": part.n_missing,
        "n_extra_predictions": n_extra,
        "uncovered": part.uncovered,
        "per_code": per_code,
        "macro_f1": macro_f1,
        "confusion": confusion,
        "false_alarms": _build_false_alarms(part.scored),
    }
