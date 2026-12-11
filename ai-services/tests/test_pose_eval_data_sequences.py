"""Unit test cho validator chuỗi landmark C4 và kết quả replay C5 (PEDA-12)."""

import copy
import json
import math
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from app.eval.pose_data.errors import EvalContractError
from app.eval.pose_data.paths import REPO_ROOT
from app.eval.pose_data.sequences import (
    LandmarkSequence,
    ReplayPrediction,
    parse_landmark_sequence,
    parse_replay_prediction,
    write_sequence,
)

CONTRACTS_DIR = REPO_ROOT / "shared" / "eval-contracts"
C4_EXAMPLE_PATH = CONTRACTS_DIR / "landmark-sequence.v1.example.json"
C5_EXAMPLE_PATH = CONTRACTS_DIR / "replay-predictions.v1.example.json"

EXPECTED_C4_KEYS = [
    "schema",
    "sequence_id",
    "exercise_slug",
    "source",
    "fps",
    "width",
    "height",
    "layout",
    "model_id",
    "frames",
    "labels",
    "origin",
]
EXPECTED_C5_KEYS = [
    "schema",
    "sequence_id",
    "exercise_slug",
    "engine",
    "engine_version",
    "rules_sha256",
    "rep_count",
    "rep_events",
    "evaluated_frames",
    "mistake_counts",
    "count_unit",
    "partial_reps",
    "hold_ms",
]
EXPECTED_REP_EVENT_KEYS = [
    "rep_no",
    "start_offset_ms",
    "eccentric_ms",
    "pause_bottom_ms",
    "concentric_ms",
    "pause_top_ms",
    "min_joint_angle_deg",
    "max_joint_angle_deg",
    "is_full_rom",
]

Mutator = Callable[[dict[str, Any]], Any]


def _load_json(path: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


def _copy_c4() -> dict[str, Any]:
    return copy.deepcopy(_load_json(C4_EXAMPLE_PATH))


def _copy_c5() -> dict[str, Any]:
    return copy.deepcopy(_load_json(C5_EXAMPLE_PATH))


def _set_root(key: str, value: Any) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        payload[key] = value
        return payload

    return _apply


def _drop_root(key: str) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        del payload[key]
        return payload

    return _apply


def _drop_landmark_frame0(payload: dict[str, Any]) -> dict[str, Any]:
    payload["frames"][0]["landmarks"].pop()
    return payload


def _set_frame_t_ms(frame_idx: int, value: Any) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        payload["frames"][frame_idx]["t_ms"] = value
        return payload

    return _apply


def _set_landmark_coord(frame_idx: int, lm_idx: int, coord_idx: int, value: Any) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        payload["frames"][frame_idx]["landmarks"][lm_idx][coord_idx] = value
        return payload

    return _apply


def _truncate_landmark(payload: dict[str, Any]) -> dict[str, Any]:
    payload["frames"][0]["landmarks"][0] = [0.1, 0.2, 0.3]
    return payload


def _set_nested(section: str, key: str, value: Any) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        payload[section][key] = value
        return payload

    return _apply


def _drop_rep_event_key(index: int, key: str) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        del payload["rep_events"][index][key]
        return payload

    return _apply


def _set_rep_event_field(index: int, key: str, value: Any) -> Mutator:
    def _apply(payload: dict[str, Any]) -> dict[str, Any]:
        payload["rep_events"][index][key] = value
        return payload

    return _apply


def _invert_rep_angles(payload: dict[str, Any]) -> dict[str, Any]:
    payload["rep_events"][0]["min_joint_angle_deg"] = 120.0
    payload["rep_events"][0]["max_joint_angle_deg"] = 90.0
    return payload


def _replace_root(value: Any) -> Mutator:
    def _apply(_payload: dict[str, Any]) -> Any:
        return value

    return _apply


INVALID_C4_CASES: list[tuple[str, Mutator, str]] = [
    # Các ca bắt buộc trong bảng PEDA-12:
    ("thirty_two_landmarks", _drop_landmark_frame0, "frames[0].landmarks"),
    ("t_ms_equal_previous", _set_frame_t_ms(1, 0), "frames[1].t_ms"),
    ("t_ms_decreasing", _set_frame_t_ms(2, 10), "frames[2].t_ms"),
    ("visibility_above_one", _set_landmark_coord(0, 11, 3, 1.2), "frames[0].landmarks[11][3]"),
    ("width_zero", _set_root("width", 0), "width"),
    # Các ca phủ nhánh bổ sung:
    ("root_not_object", _replace_root([]), ""),
    ("wrong_schema", _set_root("schema", "sw-landmarks/v2"), "schema"),
    ("empty_frames", _set_root("frames", []), "frames"),
    ("fps_zero", _set_root("fps", 0), "fps"),
    ("fps_bool", _set_root("fps", True), "fps"),
    ("wrong_layout", _set_root("layout", "coco17"), "layout"),
    ("wrong_source", _set_root("source", "youtube"), "source"),
    ("missing_nullable_model_id", _drop_root("model_id"), "model_id"),
    ("landmark_wrong_cols", _truncate_landmark, "frames[0].landmarks[0]"),
    ("landmark_nan_x", _set_landmark_coord(0, 0, 0, math.nan), "frames[0].landmarks[0][0]"),
    ("visibility_negative", _set_landmark_coord(0, 0, 3, -0.1), "frames[0].landmarks[0][3]"),
    ("rep_bounds_equal", _set_nested("labels", "rep_bounds_ms", [[100, 100]]), "labels.rep_bounds_ms[0]"),
    ("rep_bounds_inverted", _set_nested("labels", "rep_bounds_ms", [[200, 100]]), "labels.rep_bounds_ms[0]"),
    ("dataset_mistakes_non_str", _set_nested("labels", "dataset_mistakes", [123]), "labels.dataset_mistakes[0]"),
    ("expected_codes_non_str", _set_nested("labels", "expected_codes", [None]), "labels.expected_codes[0]"),
    ("origin_noise_seed_bool", _set_nested("origin", "noise_seed", True), "origin.noise_seed"),
    ("origin_yaw_nan", _set_nested("origin", "yaw_deg", math.nan), "origin.yaw_deg"),
]

INVALID_C5_CASES: list[tuple[str, Mutator, str]] = [
    # Các ca bắt buộc trong bảng PEDA-12:
    ("engine_js", _set_root("engine", "js"), "engine"),
    ("rules_sha256_63_chars", _set_root("rules_sha256", "a" * 63), "rules_sha256"),
    ("rep_event_missing_is_full_rom", _drop_rep_event_key(0, "is_full_rom"), "rep_events[0].is_full_rom"),
    # Các ca phủ nhánh bổ sung:
    ("root_not_object", _replace_root("not-a-dict"), ""),
    ("wrong_schema", _set_root("schema", "sw-replay/v2"), "schema"),
    ("rules_sha256_uppercase", _set_root("rules_sha256", "A" * 64), "rules_sha256"),
    ("rep_event_max_lt_min", _invert_rep_angles, "rep_events[0].max_joint_angle_deg"),
    ("rep_event_angle_above_180", _set_rep_event_field(0, "max_joint_angle_deg", 181), "rep_events[0].max_joint_angle_deg"),
    ("rep_event_angle_below_0", _set_rep_event_field(0, "min_joint_angle_deg", -1), "rep_events[0].min_joint_angle_deg"),
    ("rep_event_is_full_rom_int", _set_rep_event_field(0, "is_full_rom", 1), "rep_events[0].is_full_rom"),
    ("rep_event_rep_no_zero", _set_rep_event_field(0, "rep_no", 0), "rep_events[0].rep_no"),
    ("mistake_counts_zero", _set_root("mistake_counts", {"SQUAT_SHALLOW_DEPTH": 0}), "mistake_counts.SQUAT_SHALLOW_DEPTH"),
    ("mistake_counts_empty_key", _set_root("mistake_counts", {"": 1}), "mistake_counts"),
    ("hold_ms_negative", _set_root("hold_ms", -1), "hold_ms"),
    ("missing_nullable_hold_ms", _drop_root("hold_ms"), "hold_ms"),
    ("invalid_count_unit", _set_root("count_unit", "reps"), "count_unit"),
]


@pytest.mark.tc("PEDA-12")
def test_parse_landmark_sequence_example_file_returns_valid_sequence() -> None:
    raw = _load_json(C4_EXAMPLE_PATH)
    seq = parse_landmark_sequence(raw)

    assert isinstance(seq, LandmarkSequence)
    assert seq.source == "ec3d_synth"
    assert seq.exercise_slug == "barbell-back-squat"
    assert len(seq.frames) == 3
    assert [len(frame.landmarks) for frame in seq.frames if frame.landmarks is not None] == [33, 33, 33]


@pytest.mark.tc("PEDA-12")
def test_parse_replay_prediction_example_file_returns_valid_prediction() -> None:
    raw = _load_json(C5_EXAMPLE_PATH)
    pred = parse_replay_prediction(raw)

    assert len(raw) == 13
    assert isinstance(pred, ReplayPrediction)
    assert pred.engine == "ts"
    assert pred.rep_count == 2
    assert len(pred.rep_events) == 2
    assert dict(pred.mistake_counts) == {"SQUAT_SHALLOW_DEPTH": 1}


@pytest.mark.tc("PEDA-12")
@pytest.mark.parametrize(("case_name", "mutate", "expected_path"), INVALID_C4_CASES)
def test_parse_landmark_sequence_invalid_cases_raise_exact_path(
    case_name: str, mutate: Mutator, expected_path: str
) -> None:
    assert case_name
    payload = mutate(_copy_c4())
    with pytest.raises(EvalContractError) as exc_info:
        parse_landmark_sequence(payload)
    assert exc_info.value.path == expected_path


@pytest.mark.tc("PEDA-12")
@pytest.mark.parametrize(("case_name", "mutate", "expected_path"), INVALID_C5_CASES)
def test_parse_replay_prediction_invalid_cases_raise_exact_path(
    case_name: str, mutate: Mutator, expected_path: str
) -> None:
    assert case_name
    payload = mutate(_copy_c5())
    with pytest.raises(EvalContractError) as exc_info:
        parse_replay_prediction(payload)
    assert exc_info.value.path == expected_path


@pytest.mark.tc("PEDA-12")
def test_parse_landmark_sequence_null_landmarks_and_extra_keys_accepted() -> None:
    payload = _copy_c4()
    payload["extra_root"] = "ignored"
    payload["frames"][1]["landmarks"] = None
    payload["frames"][1]["extra_frame"] = 42
    payload["frames"][0]["landmarks"][11] = [-0.25, 1.35, -1.5, 1.0]
    payload["labels"]["extra_label"] = True
    payload["labels"]["rep_count"] = 2
    payload["labels"]["rep_bounds_ms"] = [[0, 1000], [1000, 2000]]
    payload["origin"]["extra_origin"] = "ok"
    payload["origin"]["noise_seed"] = -5
    payload["model_id"] = ""

    seq = parse_landmark_sequence(payload)
    assert seq.frames[1].landmarks is None
    assert seq.frames[0].landmarks is not None
    assert seq.frames[0].landmarks[11] == (-0.25, 1.35, -1.5, 1.0)
    assert seq.labels.rep_bounds_ms == ((0, 1000), (1000, 2000))
    assert seq.origin.noise_seed == -5


@pytest.mark.tc("PEDA-12")
def test_parse_replay_prediction_empty_events_and_extra_keys_accepted() -> None:
    payload = _copy_c5()
    payload["extra_root"] = "ignored"
    payload["engine"] = "py"
    payload["count_unit"] = "frames"
    payload["hold_ms"] = 5000
    payload["mistake_counts"] = {}
    payload["rep_events"][0]["extra_event"] = "ignored"
    payload["rep_events"][0]["min_joint_angle_deg"] = None
    payload["rep_events"][0]["max_joint_angle_deg"] = 180.0
    payload["rep_events"][1]["min_joint_angle_deg"] = 0.0
    payload["rep_events"][1]["max_joint_angle_deg"] = 0.0

    pred = parse_replay_prediction(payload)
    assert pred.engine == "py"
    assert pred.count_unit == "frames"
    assert pred.hold_ms == 5000
    assert pred.mistake_counts == ()
    assert pred.rep_events[0].min_joint_angle_deg is None


@pytest.mark.tc("PEDA-12")
def test_write_sequence_roundtrip_preserves_data_and_key_order(tmp_path: Path) -> None:
    seq = parse_landmark_sequence(_copy_c4())
    out_path = tmp_path / "sub" / "seq.json"

    write_sequence(out_path, seq)
    raw_text = out_path.read_text(encoding="utf-8")
    loaded_dict = json.loads(raw_text)

    assert raw_text.endswith("\n")
    assert "\n" not in raw_text[:-1]
    assert list(loaded_dict.keys()) == EXPECTED_C4_KEYS
    assert parse_landmark_sequence(loaded_dict) == seq


@pytest.mark.tc("PEDA-12")
def test_replay_prediction_to_json_dict_roundtrip_preserves_13_keys() -> None:
    pred = parse_replay_prediction(_copy_c5())
    as_dict = pred.to_json_dict()

    assert list(as_dict.keys()) == EXPECTED_C5_KEYS
    assert list(as_dict["rep_events"][0].keys()) == EXPECTED_REP_EVENT_KEYS
    assert parse_replay_prediction(as_dict) == pred
