"""Unit test cho mistakes_map, ec3d_synth (PRFE-08) và form_metrics (PRFE-09)."""

from __future__ import annotations

import json
from dataclasses import replace
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy.keypoint_frames import torso_norm
from app.eval.pose_accuracy.metrics_schema import METRICS_SCHEMA, parse_metrics
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import BLAZEPOSE33_IDX, SW12, SW12_COUNT
from app.eval.pose_data.replay import REPLAY_SCHEMA, RepEvent, ReplayPrediction
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    write_sequence,
)
from app.eval.rep_form.ec3d_synth import (
    CANVAS_HEIGHT,
    CANVAS_WIDTH,
    EC3D_REP_COUNT,
    SYNTH_SOURCE,
    NoiseProfile,
    SynthConfig,
    load_noise_profile,
    noise_profile_from_metrics,
    place_on_canvas,
    sequence_rng,
    synth_sequence,
    synth_sequences,
)
from app.eval.rep_form.form_metrics import score_form
from app.eval.rep_form.mistakes_map import (
    MISTAKES_MAP_PATH,
    OUTCOME_NONE,
    OUTCOME_UNCOVERED,
    PARTIAL_ROM_CODE,
    expected_codes,
    load_mistakes_map,
)
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.projection import CameraSpec, build_body_frame, project_2d
from app.eval.standards.yaw_sim import synthetic_squat_sequences
from app.video_worker.analyzer import frame_time_ms

FAKE_SHA256 = "c" * 64
SPEC_MISTAKES_MAP: dict[str, dict[str, str]] = {
    "SQUAT": {
        "correct": "none",
        "not_low_enough": "SQUAT_SHALLOW_DEPTH",
        "front_bent": "SQUAT_BACK_ROUNDING",
        "feet_too_wide": "uncovered",
        "knees_inward": "uncovered",
    },
    "Lunges": {
        "correct": "none",
        "not_low_enough": "partial_rom",
        "knee_passes_toe": "uncovered",
    },
    "Plank": {
        "correct": "none",
        "arched_back": "PLANK_HIP_SAG",
        "hunch_back": "PLANK_HIP_PIKE",
    },
}


def _fake_c7_angle_entry() -> dict[str, Any]:
    return {
        "measurement": "angle:hip-knee-ankle",
        "exercises": ["barbell-back-squat", "goblet-squat", "walking-lunge"],
        "view": "side",
        "n": 40,
        "mae": 4.6,
        "rmse": 5.1,
        "bias": 0.4,
        "sd": 3.0,
        "loa": [-5.48, 6.28],
        "mae_ci95": [3.5, 5.7],
        "coverage": 0.95,
        "fit": {"slope": 0.9, "intercept": 5.0, "r2": 0.97, "resid_sd": 1.8},
        "insufficient": False,
    }


def _fake_c7_payload(
    nme_override: dict[str, float | None] | None = None,
    det_value: float | None = 0.9,
) -> dict[str, Any]:
    ci_ok = {"value": 0.9, "lo": 0.85, "hi": 0.95}
    det_ci = {"value": det_value, "lo": None if det_value is None else 0.85, "hi": None if det_value is None else 0.95}
    pck_norm = {"0.05": ci_ok, "0.1": ci_ok, "0.2": ci_ok}
    per_joint = {joint: 0.9 for joint in SW12}
    nme_per_joint: dict[str, float | None] = {joint: 0.03 + 0.005 * idx for idx, joint in enumerate(SW12)}
    if nme_override is not None:
        nme_per_joint.update(nme_override)
    nme_ci = {"value": 0.05, "lo": 0.04, "hi": 0.06}
    return parse_metrics({
        "schema": METRICS_SCHEMA,
        "model_id": "blazepose-full@0.10.30+5134a3aad27a",
        "dataset": "penn_action",
        "split": "test",
        "condition": "clean",
        "protocol": "full_frame",
        "n_videos": 4,
        "n_frames": 40,
        "n_excluded_torso": 0,
        "detection_rate": det_ci,
        "pck": {"torso": pck_norm, "bbox": pck_norm},
        "pck_detected": {"torso": pck_norm, "bbox": pck_norm},
        "pck_fliptol": {"torso": pck_norm, "bbox": pck_norm},
        "n_flipped_frames": 0,
        "pdj": ci_ok,
        "pck_per_joint": {"torso": {"0.2": per_joint}, "bbox": {"0.2": per_joint}},
        "nme": {"torso": nme_ci, "bbox": nme_ci},
        "nme_per_joint": {"torso": nme_per_joint},
        "strata": [],
        "angles": [_fake_c7_angle_entry()],
        "latency_ms": {"p50": 10.0, "p95": 15.0, "mean": 11.0, "n": 30, "warmup_excluded": 10},
    })


def _write_fake_c7_metrics(path: Path) -> Path:
    payload = _fake_c7_payload()
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def _test_squat_seq(sequence_id: str = "ec3d:SQUAT:Vidit:1:1", label_name: str = "correct") -> Sequence3D:
    base = synthetic_squat_sequences()[0]
    return replace(base, sequence_id=sequence_id, subject_id="Vidit", label_name=label_name, split="test")


def _make_form_sequence(
    sequence_id: str,
    exercise_slug: str,
    label_name: str,
    n_frames: int = 30,
) -> LandmarkSequence:
    frames = tuple(SequenceFrame(t_ms=frame_time_ms(idx, 30.0), landmarks=None) for idx in range(n_frames))
    return LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        source=SYNTH_SOURCE,
        fps=30.0,
        width=CANVAS_WIDTH,
        height=CANVAS_HEIGHT,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=frames,
        labels=SequenceLabels(
            rep_count=EC3D_REP_COUNT,
            rep_bounds_ms=None,
            dataset_mistakes=(label_name,),
            expected_codes=(),
        ),
        origin=SequenceOrigin(sequence_id, 0.0, 0.0, 0),
    )


def _make_rep_event(rep_no: int, *, is_full_rom: bool = True) -> RepEvent:
    return RepEvent(
        rep_no=rep_no,
        start_offset_ms=0,
        eccentric_ms=500,
        pause_bottom_ms=100,
        concentric_ms=500,
        pause_top_ms=100,
        min_joint_angle_deg=90.0,
        max_joint_angle_deg=170.0,
        is_full_rom=is_full_rom,
    )


def _make_replay(
    sequence_id: str,
    exercise_slug: str,
    mistake_counts: tuple[tuple[str, int], ...] = (),
    count_unit: str = "frames",
) -> ReplayPrediction:
    return ReplayPrediction(
        schema=REPLAY_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        engine="py",
        engine_version="0.1.0+raw",
        rules_sha256=FAKE_SHA256,
        rep_count=1,
        rep_events=(_make_rep_event(1, is_full_rom=True),),
        evaluated_frames=30,
        mistake_counts=mistake_counts,
        count_unit=count_unit,
        partial_reps=0,
        hold_ms=None,
    )


def _build_prfe09_squat() -> tuple[dict[str, ReplayPrediction], dict[str, LandmarkSequence]]:
    slug = "barbell-back-squat"
    seqs = {
        "s1": _make_form_sequence("s1", slug, "correct", n_frames=900),
        "s2": _make_form_sequence("s2", slug, "correct", n_frames=900),
        "s3": _make_form_sequence("s3", slug, "not_low_enough"),
        "s4": _make_form_sequence("s4", slug, "not_low_enough"),
        "s5": _make_form_sequence("s5", slug, "front_bent"),
        "s6": _make_form_sequence("s6", slug, "feet_too_wide"),
        "s7": _make_form_sequence("s7", slug, "knees_inward"),
        "s8": _make_form_sequence("s8", slug, "correct"),
    }
    preds = {
        "s1": _make_replay("s1", slug),
        "s2": _make_replay("s2", slug, (("SQUAT_SHALLOW_DEPTH", 4), ("SQUAT_KNEE_VALGUS", 2)), "frames"),
        "s3": _make_replay("s3", slug, (("SQUAT_SHALLOW_DEPTH", 10),)),
        "s4": _make_replay("s4", slug),
        "s5": _make_replay("s5", slug, (("SQUAT_BACK_ROUNDING", 3), ("SQUAT_SHALLOW_DEPTH", 1))),
        "s6": _make_replay("s6", slug, (("SQUAT_SHALLOW_DEPTH", 2),)),
    }
    return preds, seqs


def _build_prfe09_fixture() -> tuple[dict[str, ReplayPrediction], dict[str, LandmarkSequence]]:
    preds, seqs = _build_prfe09_squat()
    seqs.update({
        "l1": _make_form_sequence("l1", "walking-lunge", "correct", n_frames=600),
        "l2": _make_form_sequence("l2", "walking-lunge", "not_low_enough"),
        "l3": _make_form_sequence("l3", "walking-lunge", "knee_passes_toe"),
        "p1": _make_form_sequence("p1", "plank", "arched_back"),
        "p2": _make_form_sequence("p2", "plank", "hunch_back"),
    })
    l2_pred = replace(
        _make_replay("l2", "walking-lunge"),
        rep_events=(_make_rep_event(1, is_full_rom=False),),
        partial_reps=1,
    )
    preds.update({
        "l1": _make_replay("l1", "walking-lunge", (("LUNGE_KNEE_FORWARD", 2),), "issues"),
        "l2": l2_pred,
        "p1": _make_replay("p1", "plank", (("PLANK_HIP_SAG", 5),)),
        "p2": _make_replay("p2", "plank"),
        "ghost": _make_replay("ghost", "barbell-back-squat"),
    })
    return preds, seqs


def _extract_sw12_norm_xy(sequence: LandmarkSequence) -> np.ndarray:
    frames_xy: list[list[list[float]]] = []
    for frame in sequence.frames:
        assert frame.landmarks is not None
        frames_xy.append([[frame.landmarks[idx][0], frame.landmarks[idx][1]] for idx in BLAZEPOSE33_IDX])
    return np.asarray(frames_xy, dtype=np.float64)


# --- PRFE-08: mistakes_map và ec3d_synth -----------------------------------------------------------------------


@pytest.mark.tc("PRFE-08")
def test_mistakes_map_file_matches_spec_and_slug_lookup() -> None:
    raw_text = MISTAKES_MAP_PATH.read_text(encoding="utf-8")
    assert raw_text.endswith("\n")
    assert not raw_text.endswith("\n\n")
    assert json.loads(raw_text) == SPEC_MISTAKES_MAP

    mistakes = load_mistakes_map()
    slug_results = {
        slug: mistakes.act_for_slug(slug, "slug")
        for slug in ("barbell-back-squat", "walking-lunge", "plank")
    }
    assert slug_results == {
        "barbell-back-squat": "SQUAT",
        "walking-lunge": "Lunges",
        "plank": "Plank",
    }


@pytest.mark.tc("PRFE-08")
def test_mistakes_map_expected_covered_codes_and_expected_codes() -> None:
    mistakes = load_mistakes_map()
    assert mistakes.expected("SQUAT", "correct", "lbl") == OUTCOME_NONE
    assert mistakes.expected("SQUAT", "not_low_enough", "lbl") == "SQUAT_SHALLOW_DEPTH"
    assert mistakes.expected("SQUAT", "feet_too_wide", "lbl") == OUTCOME_UNCOVERED
    assert mistakes.expected("Lunges", "not_low_enough", "lbl") == PARTIAL_ROM_CODE
    assert mistakes.covered_codes("SQUAT") == ("SQUAT_BACK_ROUNDING", "SQUAT_SHALLOW_DEPTH")
    assert mistakes.covered_codes("Lunges") == (PARTIAL_ROM_CODE,)
    assert mistakes.covered_codes("Plank") == ("PLANK_HIP_PIKE", "PLANK_HIP_SAG")
    assert (
        expected_codes(OUTCOME_NONE),
        expected_codes(OUTCOME_UNCOVERED),
        expected_codes("SQUAT_SHALLOW_DEPTH"),
    ) == ((), (), ("SQUAT_SHALLOW_DEPTH",))


@pytest.mark.tc("PRFE-08")
def test_load_mistakes_map_rejects_invalid_files_and_unknown_lookups(tmp_path: Path) -> None:
    with pytest.raises(EvalConfigError):
        load_mistakes_map(tmp_path / "missing.json")

    bad_payloads = [
        "{not json",
        '{"SQUAT": {"correct": NaN}}',
        "[]",
        '{"SQUAT": ["correct"]}',
        '{"SQUAT": {"correct": "   "}}',
        '{"UNKNOWN_ACT": {"correct": "none"}}',
    ]
    for idx, content in enumerate(bad_payloads):
        bad_file = tmp_path / f"bad_{idx}.json"
        bad_file.write_text(content, encoding="utf-8")
        with pytest.raises(EvalConfigError):
            load_mistakes_map(bad_file)

    mistakes = load_mistakes_map()
    with pytest.raises(EvalContractError) as exc_slug:
        mistakes.act_for_slug("push-up", "s1.exercise_slug")
    assert exc_slug.value.path == "s1.exercise_slug"

    with pytest.raises(EvalContractError) as exc_lbl:
        mistakes.expected("SQUAT", "unknown_mistake", "s1.label")
    assert exc_lbl.value.path == "s1.label"


@pytest.mark.tc("PRFE-08")
def test_ec3d_synth_same_seed_is_identical_and_order_independent(tmp_path: Path) -> None:
    mistakes = load_mistakes_map()
    profile = NoiseProfile(nme_per_joint=(0.04,) * SW12_COUNT, detection_rate=0.9)
    seq_a = _test_squat_seq("ec3d:SQUAT:Vidit:1:1", "correct")
    seq_b = _test_squat_seq("ec3d:SQUAT:Vidit:4:2", "not_low_enough")
    cfg = SynthConfig(seed=42)

    run_1 = synth_sequences([seq_a, seq_b], profile, cfg, mistakes)
    run_2 = synth_sequences([seq_a, seq_b], profile, cfg, mistakes)
    assert run_1 == run_2

    p1, p2 = tmp_path / "a1.json", tmp_path / "a2.json"
    write_sequence(p1, run_1[0])
    write_sequence(p2, run_2[0])
    assert p1.read_bytes() == p2.read_bytes()

    reversed_run = synth_sequences([seq_b, seq_a], profile, cfg, mistakes)
    assert reversed_run == run_1

    other_seed = synth_sequences([seq_a, seq_b], profile, SynthConfig(seed=43), mistakes)
    assert other_seed[0].origin.yaw_deg != run_1[0].origin.yaw_deg


@pytest.mark.tc("PRFE-08")
@pytest.mark.parametrize("pitch", [0.0, 10.0])
def test_ec3d_synth_zero_noise_zero_yaw_matches_standards_projection(pitch: float) -> None:
    mistakes = load_mistakes_map()
    seq3d = _test_squat_seq()
    zero_profile = NoiseProfile(nme_per_joint=(0.0,) * SW12_COUNT, detection_rate=1.0)
    body = build_body_frame(seq3d.joints3d.mean(axis=0), up_axis=2)
    assert body is not None

    cfg = SynthConfig(seed=0, yaw_range_deg=(0.0, 0.0), pitch_range_deg=(pitch, pitch))
    out = synth_sequence(seq3d, zero_profile, cfg, mistakes)
    assert (out.origin.yaw_deg, out.origin.pitch_deg) == (0.0, pitch)

    camera = CameraSpec(yaw_deg=0.0, pitch_deg=pitch)
    projected = [project_2d(frame, body, camera) for frame in seq3d.joints3d]
    expected_px = place_on_canvas(np.stack([pts for pts in projected if pts is not None], axis=0))

    norm_xy = _extract_sw12_norm_xy(out)
    got_px = norm_xy * np.array([CANVAS_WIDTH, CANVAS_HEIGHT], dtype=np.float64)
    np.testing.assert_allclose(got_px, expected_px, atol=1e-9)
    assert 0.0 <= float(norm_xy.min()) <= float(norm_xy.max()) <= 1.0
    center = 0.5 * (norm_xy.min(axis=(0, 1)) + norm_xy.max(axis=(0, 1)))
    np.testing.assert_allclose(center, [0.5, 0.5], atol=1e-9)


@pytest.mark.tc("PRFE-08")
def test_ec3d_synth_gaussian_noise_matches_target_nme() -> None:
    mistakes = load_mistakes_map()
    base = _test_squat_seq()
    long_seq = replace(base, joints3d=np.tile(base.joints3d, (70, 1, 1)))
    cfg = SynthConfig(seed=7, yaw_range_deg=(0.0, 0.0), pitch_range_deg=(0.0, 0.0))

    clean = synth_sequence(long_seq, NoiseProfile((0.0,) * SW12_COUNT, 1.0), cfg, mistakes)
    noisy = synth_sequence(long_seq, NoiseProfile((0.05,) * SW12_COUNT, 1.0), cfg, mistakes)
    scale = np.array([CANVAS_WIDTH, CANVAS_HEIGHT], dtype=np.float64)
    clean_px = _extract_sw12_norm_xy(clean) * scale
    noisy_px = _extract_sw12_norm_xy(noisy) * scale

    rel_errors: list[float] = []
    for clean_f, noisy_f in zip(clean_px, noisy_px, strict=True):
        torso_len = torso_norm(np.column_stack((clean_f, np.ones(SW12_COUNT))))
        assert torso_len is not None
        rel_errors.extend((np.linalg.norm(noisy_f - clean_f, axis=1) / torso_len).tolist())
    assert abs(float(np.mean(rel_errors)) - 0.05) / 0.05 <= 0.1


@pytest.mark.tc("PRFE-08")
def test_ec3d_synth_detection_rate_drops_expected_fraction() -> None:
    mistakes = load_mistakes_map()
    base = _test_squat_seq()
    long_seq = replace(base, joints3d=np.tile(base.joints3d, (70, 1, 1)))
    cfg = SynthConfig(seed=7, yaw_range_deg=(0.0, 0.0), pitch_range_deg=(0.0, 0.0))

    full_det = synth_sequence(long_seq, NoiseProfile((0.05,) * SW12_COUNT, 1.0), cfg, mistakes)
    assert sum(frame.landmarks is None for frame in full_det.frames) == 0

    half_det = synth_sequence(long_seq, NoiseProfile((0.05,) * SW12_COUNT, 0.5), cfg, mistakes)
    none_ratio = sum(frame.landmarks is None for frame in half_det.frames) / len(half_det.frames)
    assert abs(none_ratio - 0.5) <= 0.05


@pytest.mark.tc("PRFE-08")
def test_ec3d_synth_assigns_expected_codes_and_filters_split() -> None:
    mistakes = load_mistakes_map()
    profile = NoiseProfile((0.0,) * SW12_COUNT, 1.0)
    cfg = SynthConfig(seed=12, split="test")

    squat_ok = _test_squat_seq("ec3d:SQUAT:Vidit:1:1", "correct")
    squat_shallow = _test_squat_seq("ec3d:SQUAT:Vidit:4:1", "not_low_enough")
    squat_uncov = _test_squat_seq("ec3d:SQUAT:Vidit:2:1", "feet_too_wide")
    lunge_partial = replace(
        squat_ok,
        sequence_id="ec3d:Lunges:Vidit:4:1",
        act="Lunges",
        exercise_slug="walking-lunge",
        label_name="not_low_enough",
    )
    train_seq = replace(squat_ok, sequence_id="ec3d:SQUAT:Hugues:1:1", split="train")

    outputs = synth_sequences([train_seq, squat_ok, squat_shallow, squat_uncov, lunge_partial], profile, cfg, mistakes)
    codes_by_id = {seq.sequence_id: seq.labels.expected_codes for seq in outputs}
    assert codes_by_id == {
        "ec3d:Lunges:Vidit:4:1": (PARTIAL_ROM_CODE,),
        "ec3d:SQUAT:Vidit:1:1": (),
        "ec3d:SQUAT:Vidit:2:1": (),
        "ec3d:SQUAT:Vidit:4:1": ("SQUAT_SHALLOW_DEPTH",),
    }


@pytest.mark.tc("PRFE-08")
def test_ec3d_synth_sets_c4_metadata_timestamps_and_handles_nan_frame() -> None:
    mistakes = load_mistakes_map()
    profile = NoiseProfile((0.0,) * SW12_COUNT, 1.0)
    cfg = SynthConfig(seed=12, split="test")
    squat_shallow = _test_squat_seq("ec3d:SQUAT:Vidit:4:1", "not_low_enough")

    sample = synth_sequence(squat_shallow, profile, cfg, mistakes)
    assert (sample.source, sample.model_id, sample.origin.noise_seed) == (SYNTH_SOURCE, None, 12)
    assert (sample.labels.rep_count, sample.labels.rep_bounds_ms, sample.labels.dataset_mistakes) == (
        EC3D_REP_COUNT,
        None,
        ("not_low_enough",),
    )
    assert [f.t_ms for f in sample.frames] == [frame_time_ms(i, sample.fps) for i in range(len(sample.frames))]

    joints_nan = squat_shallow.joints3d.copy()
    joints_nan[2, 0, 0] = np.nan
    nan_out = synth_sequence(replace(squat_shallow, joints3d=joints_nan), profile, cfg, mistakes)
    assert nan_out.frames[2].landmarks is None
    assert nan_out.frames[0].landmarks is not None

    with pytest.raises(EvalContractError):
        synth_sequence(replace(squat_shallow, label_name="not_a_label"), profile, cfg, mistakes)


@pytest.mark.tc("PRFE-08")
def test_load_noise_profile_and_config_error_cases(tmp_path: Path) -> None:
    metrics_path = _write_fake_c7_metrics(tmp_path / "metrics.json")
    profile = load_noise_profile(metrics_path)
    expected_nme = tuple(0.03 + 0.005 * idx for idx in range(SW12_COUNT))
    assert profile.nme_per_joint == pytest.approx(expected_nme)
    assert profile.detection_rate == pytest.approx(0.9)

    null_joint_metrics = _fake_c7_payload(nme_override={"left_knee": None})
    with pytest.raises(EvalConfigError, match="left_knee"):
        noise_profile_from_metrics(null_joint_metrics)

    null_det_metrics = _fake_c7_payload(det_value=None)
    with pytest.raises(EvalConfigError):
        noise_profile_from_metrics(null_det_metrics)

    with pytest.raises(EvalConfigError):
        sequence_rng(-1, "ec3d:SQUAT:Vidit:1:1")


# --- PRFE-09: form_metrics -------------------------------------------------------------------------------------


@pytest.mark.tc("PRFE-09")
def test_score_form_returns_expected_keys_counts_and_uncovered() -> None:
    preds, seqs = _build_prfe09_fixture()
    result = score_form(preds, seqs, load_mistakes_map())

    assert list(result) == [
        "n_sequences",
        "n_scored",
        "n_missing",
        "n_extra_predictions",
        "uncovered",
        "per_code",
        "macro_f1",
        "confusion",
        "false_alarms",
    ]
    assert (
        result["n_sequences"],
        result["n_scored"],
        result["n_missing"],
        result["n_extra_predictions"],
    ) == (13, 9, 1, 1)
    assert result["uncovered"] == [
        {"act": "Lunges", "label": "knee_passes_toe", "n_sequences": 1},
        {"act": "SQUAT", "label": "feet_too_wide", "n_sequences": 1},
        {"act": "SQUAT", "label": "knees_inward", "n_sequences": 1},
    ]


@pytest.mark.tc("PRFE-09")
def test_score_form_returns_hand_calculated_per_code_and_macro_f1() -> None:
    preds, seqs = _build_prfe09_fixture()
    result = score_form(preds, seqs, load_mistakes_map())

    expected_rows = [
        {"act": "Lunges", "code": "partial_rom", "support": 1, "tp": 1, "fp": 0, "fn": 0,
         "precision": 1.0, "recall": 1.0, "f1": 1.0},
        {"act": "Plank", "code": "PLANK_HIP_PIKE", "support": 1, "tp": 0, "fp": 0, "fn": 1,
         "precision": None, "recall": 0.0, "f1": None},
        {"act": "Plank", "code": "PLANK_HIP_SAG", "support": 1, "tp": 1, "fp": 0, "fn": 0,
         "precision": 1.0, "recall": 1.0, "f1": 1.0},
        {"act": "SQUAT", "code": "SQUAT_BACK_ROUNDING", "support": 1, "tp": 1, "fp": 0, "fn": 0,
         "precision": 1.0, "recall": 1.0, "f1": 1.0},
        {"act": "SQUAT", "code": "SQUAT_SHALLOW_DEPTH", "support": 2, "tp": 1, "fp": 2, "fn": 1,
         "precision": pytest.approx(1.0 / 3.0), "recall": pytest.approx(0.5), "f1": pytest.approx(0.4)},
    ]
    assert result["per_code"] == expected_rows
    assert result["macro_f1"] == pytest.approx(0.85)
    assert type(result["macro_f1"]) is float


@pytest.mark.tc("PRFE-09")
def test_score_form_returns_hand_calculated_confusion_matrices() -> None:
    preds, seqs = _build_prfe09_fixture()
    result = score_form(preds, seqs, load_mistakes_map())

    confusion = result["confusion"]
    assert isinstance(confusion, dict)
    assert list(confusion) == ["Lunges", "Plank", "SQUAT"]
    assert confusion == {
        "Lunges": {
            "rows": ["none", "partial_rom"],
            "cols": ["partial_rom", "none"],
            "counts": [[0, 1], [1, 0]],
        },
        "Plank": {
            "rows": ["none", "PLANK_HIP_PIKE", "PLANK_HIP_SAG"],
            "cols": ["PLANK_HIP_PIKE", "PLANK_HIP_SAG", "none"],
            "counts": [[0, 0, 0], [0, 0, 1], [0, 1, 0]],
        },
        "SQUAT": {
            "rows": ["none", "SQUAT_BACK_ROUNDING", "SQUAT_SHALLOW_DEPTH"],
            "cols": ["SQUAT_BACK_ROUNDING", "SQUAT_SHALLOW_DEPTH", "none"],
            "counts": [[0, 1, 1], [1, 1, 0], [0, 1, 1]],
        },
    }


@pytest.mark.tc("PRFE-09")
def test_score_form_returns_hand_calculated_false_alarms() -> None:
    preds, seqs = _build_prfe09_fixture()
    result = score_form(preds, seqs, load_mistakes_map())

    false_alarms = result["false_alarms"]
    assert isinstance(false_alarms, dict)
    assert false_alarms["overall"] == {
        "n_sequences": 3,
        "alarms": 4,
        "minutes": pytest.approx(80.0 / 60.0),
        "per_minute": pytest.approx(3.0),
    }
    per_act = false_alarms["per_act"]
    assert list(per_act) == ["Lunges", "SQUAT"]
    assert per_act == {
        "Lunges": {
            "n_sequences": 1,
            "alarms": 2,
            "minutes": pytest.approx(1.0 / 3.0),
            "per_minute": pytest.approx(6.0),
        },
        "SQUAT": {
            "n_sequences": 2,
            "alarms": 2,
            "minutes": pytest.approx(1.0),
            "per_minute": pytest.approx(2.0),
        },
    }


@pytest.mark.tc("PRFE-09")
def test_score_form_zero_f1_and_empty_scored_sequences() -> None:
    mistakes = load_mistakes_map()
    seqs_zero = {
        "a": _make_form_sequence("a", "plank", "arched_back"),
        "b": _make_form_sequence("b", "plank", "correct"),
    }
    preds_zero = {
        "a": _make_replay("a", "plank"),
        "b": _make_replay("b", "plank", (("PLANK_HIP_SAG", 1),)),
    }
    res_zero = score_form(preds_zero, seqs_zero, mistakes)
    per_code = res_zero["per_code"]
    assert isinstance(per_code, list)
    sag_row = next(row for row in per_code if row["code"] == "PLANK_HIP_SAG")
    assert (sag_row["precision"], sag_row["recall"], sag_row["f1"], res_zero["macro_f1"]) == (0.0, 0.0, 0.0, 0.0)

    empty_res = score_form({}, {"a": seqs_zero["a"]}, mistakes)
    assert (empty_res["n_scored"], empty_res["n_missing"], empty_res["per_code"], empty_res["macro_f1"]) == (
        0,
        1,
        [],
        None,
    )
    false_alarms = empty_res["false_alarms"]
    assert isinstance(false_alarms, dict)
    assert (empty_res["confusion"], false_alarms["overall"]["per_minute"], false_alarms["per_act"]) == ({}, None, {})


@pytest.mark.tc("PRFE-09")
def test_score_form_rejects_unknown_slug_and_empty_mistakes() -> None:
    mistakes = load_mistakes_map()
    bad_slug = _make_form_sequence("x1", "push-up", "correct")
    with pytest.raises(EvalContractError) as exc_slug:
        score_form({}, {"x1": bad_slug}, mistakes)
    assert exc_slug.value.path == "x1.exercise_slug"

    empty_lbl = replace(
        _make_form_sequence("a", "plank", "arched_back"),
        labels=SequenceLabels(rep_count=1, rep_bounds_ms=None, dataset_mistakes=(), expected_codes=()),
    )
    with pytest.raises(EvalContractError) as exc_lbl:
        score_form({}, {"a": empty_lbl}, mistakes)
    assert exc_lbl.value.path == "a.labels.dataset_mistakes"
