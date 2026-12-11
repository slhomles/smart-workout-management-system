"""Unit test cho độ khớp app–worker (`compare_engines`, `compare_predictions`; PRFE-06)."""

from __future__ import annotations

import json
from collections.abc import Sequence
from dataclasses import replace
from pathlib import Path

import pytest

from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.replay import REPLAY_SCHEMA, RepEvent, ReplayPrediction
from app.eval.rep_form.parity import (
    KNOWN_DIFFERENCES,
    SIDE_PY,
    SIDE_TS,
    STATUS_MISSING,
    STATUS_OK,
    compare_engines,
    compare_predictions,
)
from app.eval.rep_form.replay_io import replay_file_name, write_replay

SHA_V3 = "a" * 64
SHA_V2 = "b" * 64
SQUAT_SLUG = "barbell-back-squat"
LUNGE_SLUG = "lunges"

EXPECTED_SEQUENCE_KEYS = [
    "sequence_id",
    "exercise_slug",
    "status",
    "missing_side",
    "rep_count_ts",
    "rep_count_py",
    "is_rep_count_match",
    "start_offset_diffs_ms",
    "codes_ts",
    "codes_py",
    "jaccard",
    "is_same_rules",
]

EXPECTED_REPORT_KEYS = [
    "n_sequences",
    "n_compared",
    "n_missing",
    "n_missing_ts",
    "n_missing_py",
    "n_rules_mismatch",
    "rep_count_match_rate",
    "start_offset_diff_mean_ms",
    "start_offset_diff_median_ms",
    "jaccard_mean",
    "known_differences",
    "sequences",
]


def _make_rep_event(rep_no: int, start_offset_ms: int) -> RepEvent:
    return RepEvent(
        rep_no=rep_no,
        start_offset_ms=start_offset_ms,
        eccentric_ms=600,
        pause_bottom_ms=100,
        concentric_ms=600,
        pause_top_ms=100,
        min_joint_angle_deg=90.0,
        max_joint_angle_deg=170.0,
        is_full_rom=True,
    )


def _make_pred(
    sequence_id: str,
    engine: str,
    starts_ms: Sequence[int] = (),
    codes: Sequence[str] = (),
) -> ReplayPrediction:
    events = tuple(_make_rep_event(idx + 1, start) for idx, start in enumerate(starts_ms))
    is_ts = engine == SIDE_TS
    return ReplayPrediction(
        schema=REPLAY_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=SQUAT_SLUG,
        engine=engine,
        engine_version="0.3.0+v3" if is_ts else "0.1.0+stabilized",
        rules_sha256=SHA_V3,
        rep_count=len(events),
        rep_events=events,
        evaluated_frames=100,
        mistake_counts=tuple((code, 2) for code in codes),
        count_unit="issues" if is_ts else "frames",
        partial_reps=0,
        hold_ms=None,
    )


def _write_side(directory: Path, preds: Sequence[ReplayPrediction]) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for pred in preds:
        write_replay(directory / replay_file_name(pred.sequence_id, pred.engine), pred)


def _build_main_scenario(tmp_path: Path) -> tuple[Path, Path]:
    ts_dir = tmp_path / SIDE_TS
    py_dir = tmp_path / SIDE_PY
    ts_preds = [
        _make_pred("s1", SIDE_TS, [0, 2000, 4000], ["Y", "X"]),
        _make_pred("s2", SIDE_TS, [0, 1500, 3000], ["Z", "X", "Y"]),
        _make_pred("s3", SIDE_TS, [], []),
        _make_pred("s5", SIDE_TS, [50], ["Z", "A"]),
    ]
    py_preds = [
        _make_pred("s1", SIDE_PY, [33, 1967, 4100], ["X", "Y"]),
        replace(_make_pred("s2", SIDE_PY, [100, 1600], ["X"]), rules_sha256=SHA_V2),
        _make_pred("s3", SIDE_PY, [], []),
        _make_pred("s4", SIDE_PY, [100, 1100], ["W"]),
    ]
    _write_side(ts_dir, ts_preds)
    _write_side(py_dir, py_preds)
    return ts_dir, py_dir


@pytest.mark.tc("PRFE-06")
def test_compare_engines_mixed_scenario_returns_expected_summary(tmp_path: Path) -> None:
    ts_dir, py_dir = _build_main_scenario(tmp_path)
    report = compare_engines(ts_dir, py_dir)

    assert (
        report.n_sequences,
        report.n_compared,
        report.n_missing,
        report.n_missing_ts,
        report.n_missing_py,
        report.n_rules_mismatch,
    ) == (5, 3, 2, 1, 1, 1)
    assert report.rep_count_match_rate == pytest.approx(2 / 3)
    assert report.start_offset_diff_mean_ms == pytest.approx(73.2)
    assert report.start_offset_diff_median_ms == pytest.approx(100.0)
    assert report.jaccard_mean == pytest.approx(7 / 9)
    assert [seq.sequence_id for seq in report.sequences] == ["s1", "s2", "s3", "s4", "s5"]
    assert report.known_differences == KNOWN_DIFFERENCES
    assert len(KNOWN_DIFFERENCES) == 5


@pytest.mark.tc("PRFE-06")
def test_compare_engines_mixed_scenario_returns_expected_compared_sequences(tmp_path: Path) -> None:
    ts_dir, py_dir = _build_main_scenario(tmp_path)
    by_id = {seq.sequence_id: seq for seq in compare_engines(ts_dir, py_dir).sequences}

    s1, s2, s3 = by_id["s1"], by_id["s2"], by_id["s3"]
    assert (
        s1.status, s1.missing_side, s1.rep_count_ts, s1.rep_count_py,
        s1.is_rep_count_match, s1.start_offset_diffs_ms, s1.codes_ts, s1.codes_py, s1.is_same_rules,
    ) == (STATUS_OK, None, 3, 3, True, (33, 33, 100), ("X", "Y"), ("X", "Y"), True)
    assert s1.jaccard == pytest.approx(1.0)

    assert (
        s2.status, s2.missing_side, s2.rep_count_ts, s2.rep_count_py,
        s2.is_rep_count_match, s2.start_offset_diffs_ms, s2.codes_ts, s2.codes_py, s2.is_same_rules,
    ) == (STATUS_OK, None, 3, 2, False, (100, 100), ("X", "Y", "Z"), ("X",), False)
    assert s2.jaccard == pytest.approx(1 / 3)

    assert (
        s3.status, s3.missing_side, s3.rep_count_ts, s3.rep_count_py,
        s3.is_rep_count_match, s3.start_offset_diffs_ms, s3.codes_ts, s3.codes_py, s3.is_same_rules,
    ) == (STATUS_OK, None, 0, 0, True, (), (), (), True)
    assert s3.jaccard == pytest.approx(1.0)


@pytest.mark.tc("PRFE-06")
def test_compare_engines_mixed_scenario_returns_expected_missing_sequences(tmp_path: Path) -> None:
    ts_dir, py_dir = _build_main_scenario(tmp_path)
    by_id = {seq.sequence_id: seq for seq in compare_engines(ts_dir, py_dir).sequences}

    s4 = by_id["s4"]
    assert (
        s4.exercise_slug,
        s4.status,
        s4.missing_side,
        s4.rep_count_ts,
        s4.rep_count_py,
        s4.is_rep_count_match,
        s4.start_offset_diffs_ms,
        s4.codes_ts,
        s4.codes_py,
        s4.jaccard,
        s4.is_same_rules,
    ) == (SQUAT_SLUG, STATUS_MISSING, SIDE_TS, None, 2, None, (), None, ("W",), None, None)

    s5 = by_id["s5"]
    assert (
        s5.exercise_slug,
        s5.status,
        s5.missing_side,
        s5.rep_count_ts,
        s5.rep_count_py,
        s5.is_rep_count_match,
        s5.start_offset_diffs_ms,
        s5.codes_ts,
        s5.codes_py,
        s5.jaccard,
        s5.is_same_rules,
    ) == (SQUAT_SLUG, STATUS_MISSING, SIDE_PY, 1, None, None, (), ("A", "Z"), None, None, None)


@pytest.mark.tc("PRFE-06")
def test_compare_predictions_unsorted_rep_events_pairs_by_rep_no() -> None:
    ts_unsorted = replace(
        _make_pred("u1", SIDE_TS),
        rep_count=3,
        rep_events=(
            _make_rep_event(3, 4000),
            _make_rep_event(1, 100),
            _make_rep_event(2, 2000),
        ),
    )
    py_unsorted = replace(
        _make_pred("u1", SIDE_PY),
        rep_count=2,
        rep_events=(
            _make_rep_event(2, 2050),
            _make_rep_event(1, 125),
        ),
    )

    report = compare_predictions({"u1": ts_unsorted}, {"u1": py_unsorted})
    seq = report.sequences[0]
    assert seq.start_offset_diffs_ms == (25, 50)
    assert seq.is_rep_count_match is False


@pytest.mark.tc("PRFE-06")
def test_parity_report_to_json_dict_preserves_key_order_and_serializes(tmp_path: Path) -> None:
    ts_dir, py_dir = _build_main_scenario(tmp_path)
    payload = compare_engines(ts_dir, py_dir).to_json_dict()

    assert list(payload.keys()) == EXPECTED_REPORT_KEYS
    assert payload["known_differences"] == list(KNOWN_DIFFERENCES)
    seq_dicts = payload["sequences"]
    assert isinstance(seq_dicts, list)
    assert [list(item.keys()) for item in seq_dicts] == [EXPECTED_SEQUENCE_KEYS] * 5
    assert seq_dicts[0]["codes_ts"] == ["X", "Y"]
    assert seq_dicts[3]["codes_ts"] is None
    assert seq_dicts[4]["codes_ts"] == ["A", "Z"]
    serialized = json.dumps(payload, ensure_ascii=False, allow_nan=False)
    assert json.loads(serialized)["n_sequences"] == 5


@pytest.mark.tc("PRFE-06")
def test_compare_engines_wrong_engine_side_raises_contract_error(tmp_path: Path) -> None:
    ts_dir = tmp_path / "ts"
    py_dir = tmp_path / "py"
    _write_side(ts_dir, [_make_pred("s1", SIDE_PY, [0], [])])
    py_dir.mkdir()

    with pytest.raises(EvalContractError) as ts_exc:
        compare_engines(ts_dir, py_dir)
    assert "s1" in ts_exc.value.path
    assert "engine" in ts_exc.value.path

    ts_dir_2 = tmp_path / "ts2"
    py_dir_2 = tmp_path / "py2"
    ts_dir_2.mkdir()
    _write_side(py_dir_2, [_make_pred("s2", SIDE_TS, [0], [])])

    with pytest.raises(EvalContractError) as py_exc:
        compare_engines(ts_dir_2, py_dir_2)
    assert "s2" in py_exc.value.path
    assert "engine" in py_exc.value.path


@pytest.mark.tc("PRFE-06")
def test_compare_engines_mismatched_exercise_slug_raises_contract_error(tmp_path: Path) -> None:
    ts_dir = tmp_path / "ts"
    py_dir = tmp_path / "py"
    _write_side(ts_dir, [_make_pred("s1", SIDE_TS, [0], [])])
    _write_side(py_dir, [replace(_make_pred("s1", SIDE_PY, [0], []), exercise_slug=LUNGE_SLUG)])

    with pytest.raises(EvalContractError) as exc_info:
        compare_engines(ts_dir, py_dir)
    assert exc_info.value.path == "s1.exercise_slug"


@pytest.mark.tc("PRFE-06")
def test_compare_engines_missing_directory_raises_config_error(tmp_path: Path) -> None:
    existing = tmp_path / "existing"
    existing.mkdir()

    with pytest.raises(EvalConfigError):
        compare_engines(tmp_path / "missing_ts", existing)

    with pytest.raises(EvalConfigError):
        compare_engines(existing, tmp_path / "missing_py")


@pytest.mark.tc("PRFE-06")
def test_compare_engines_empty_dirs_returns_zero_counts_and_none_stats(tmp_path: Path) -> None:
    ts_dir = tmp_path / "ts"
    py_dir = tmp_path / "py"
    ts_dir.mkdir()
    py_dir.mkdir()

    report = compare_engines(ts_dir, py_dir)
    assert (
        report.n_sequences,
        report.n_compared,
        report.n_missing,
        report.n_missing_ts,
        report.n_missing_py,
        report.n_rules_mismatch,
    ) == (0, 0, 0, 0, 0, 0)
    assert (
        report.rep_count_match_rate,
        report.start_offset_diff_mean_ms,
        report.start_offset_diff_median_ms,
        report.jaccard_mean,
        report.sequences,
    ) == (None, None, None, None, ())


@pytest.mark.tc("PRFE-06")
def test_compare_predictions_only_zero_rep_sequences_returns_none_offset_stats() -> None:
    ts_pred = _make_pred("z1", SIDE_TS, [], [])
    py_pred = _make_pred("z1", SIDE_PY, [], [])

    report = compare_predictions({"z1": ts_pred}, {"z1": py_pred})
    assert report.rep_count_match_rate == pytest.approx(1.0)
    assert report.jaccard_mean == pytest.approx(1.0)
    assert (report.start_offset_diff_mean_ms, report.start_offset_diff_median_ms) == (None, None)
