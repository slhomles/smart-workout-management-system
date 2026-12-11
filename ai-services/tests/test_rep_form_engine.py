"""Unit test cho accessor analyzer (PRFE-05), engine Python video/C4 (PRFE-03, 04), tốc độ (PRFE-10) và replay_io."""

from __future__ import annotations

import json
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import sw12_to_blazepose33, to_sw12
from app.eval.pose_data.replay import REPLAY_SCHEMA, parse_replay_prediction
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkPoint,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    write_sequence,
)
from app.eval.rep_form.engine_py import (
    COUNT_UNIT_FRAMES,
    ENGINE_NAME,
    ENGINE_VERSION_RAW,
    ENGINE_VERSION_STABILIZED,
    WARMUP_FRAMES,
    PyEngineConfig,
    VideoEngineDeps,
    blazepose33_to_coco17,
    run_on_sequence,
    run_on_video,
    seconds_per_video_minute,
)
from app.eval.rep_form.replay_io import (
    load_replay_dir,
    load_sequence_dir,
    replay_file_name,
    write_replay,
)
from app.video_worker.analyzer import PoseAnalyzer, frame_time_ms
from app.video_worker.rules import ExerciseRule, FormCheck, PoseRules
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from tests.test_video_worker_analyzer import FPS, SEQ16, SQ_RULE, seq16_pose
from tests.test_video_worker_robustness import _squat_wave
from tests.test_video_worker_rules import KP

FAKE_SHA256 = "a" * 64
SQUAT_SLUG = "barbell-back-squat"
PLANK_SLUG = "plank"
FRAME_W = 640
FRAME_H = 480
EXPECTED_C5_KEYS = {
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
}
EXPECTED_REP_EVENT_KEYS = {
    "rep_no",
    "start_offset_ms",
    "eccentric_ms",
    "pause_bottom_ms",
    "concentric_ms",
    "pause_top_ms",
    "min_joint_angle_deg",
    "max_joint_angle_deg",
    "is_full_rom",
}

PLANK_RULE = ExerciseRule(
    source="test",
    view="side",
    rep=None,
    checks=(
        FormCheck(
            mistake_code="PLANK_HIP_SAG",
            joint=("shoulder", "hip", "ankle"),
            min_deg=160.0,
            max_deg=None,
            phases=("hold",),
            severity="warning",
        ),
    ),
    mode="isometric",
    hold_joint=("shoulder", "hip", "ankle"),
)


def _squat_rules() -> PoseRules:
    return PoseRules(version=1, min_visibility=0.5, exercises={SQUAT_SLUG: SQ_RULE})


def _plank_rules() -> PoseRules:
    return PoseRules(version=1, min_visibility=0.5, exercises={PLANK_SLUG: PLANK_RULE})


class _FakeSource:
    """VideoSource giả phát `count` khung đen nhỏ."""

    def __init__(self, count: int, fps: float = 30.0) -> None:
        self._count = count
        self.fps = fps
        self.width = FRAME_W
        self.height = FRAME_H
        self.is_closed = False

    def frames(self) -> Iterator[np.ndarray]:
        try:
            for _ in range(self._count):
                yield np.zeros((16, 16, 3), dtype=np.uint8)
        finally:
            self.is_closed = True


class _FakeCodec:
    """VideoCodec giả chỉ mở nguồn; cấm gọi open_sink hoặc draw."""

    def __init__(self, source: _FakeSource) -> None:
        self._source = source
        self.opened_paths: list[Path] = []

    def open_source(self, path: Path) -> _FakeSource:
        self.opened_paths.append(path)
        return self._source

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> Any:
        raise AssertionError("engine_py không được gọi open_sink")

    def draw(self, frame: np.ndarray, segments: Any, rep_count: int) -> np.ndarray:
        raise AssertionError("engine_py không được gọi draw")


class _FakeEstimator:
    """PoseEstimator giả trả lần lượt từng pose trong danh sách và đếm số lần reset."""

    def __init__(self, poses: list[np.ndarray | None]) -> None:
        self._poses = poses
        self._index = 0
        self.reset_count = 0

    def reset(self) -> None:
        self.reset_count += 1
        self._index = 0

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        pose = self._poses[self._index]
        self._index += 1
        return pose


class _FakeClock:
    """Đồng hồ giả trả lần lượt các mốc thời gian (giây) từ danh sách."""

    def __init__(self, ticks: list[float]) -> None:
        self._ticks = list(ticks)
        self._index = 0

    def __call__(self) -> float:
        value = self._ticks[self._index]
        self._index += 1
        return value


def _coco17_to_c4_landmarks(pose: np.ndarray | None) -> tuple[LandmarkPoint, ...] | None:
    if pose is None:
        return None
    bp33 = sw12_to_blazepose33(to_sw12(pose, "coco17"), FRAME_W, FRAME_H)
    return tuple((float(r[0]), float(r[1]), float(r[2]), float(r[3])) for r in bp33)


def _make_sequence(
    sequence_id: str,
    exercise_slug: str,
    frames: list[SequenceFrame],
    fps: float = FPS,
) -> LandmarkSequence:
    return LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        source="ec3d_synth",
        fps=fps,
        width=FRAME_W,
        height=FRAME_H,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=tuple(frames),
        labels=SequenceLabels(None, None, (), ()),
        origin=SequenceOrigin("sample-1", None, None, None),
    )


def _plank_pose(hip_angle_deg: float = 175.0, conf: float = 0.9) -> np.ndarray:
    """Pose COCO17 giả cho plank: vai–hông–cổ chân tạo góc `hip_angle_deg`."""
    pose = KP(170.0, trunk_deg=hip_angle_deg, conf=conf)
    # Đặt cổ chân cùng tia với gối để góc vai-hông-cổ chân bằng đúng góc vai-hông-gối.
    pose[15] = pose[13]
    return pose


# --- PRFE-05: PoseAnalyzer.mistake_frame_counts -----------------------------------------------------------------


@pytest.mark.tc("PRFE-05")
def test_mistake_frame_counts_seq16_matches_feedback_and_returns_copy() -> None:
    analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=FPS)
    for idx in range(len(SEQ16)):
        analyzer.add_frame(seq16_pose(idx))

    counts = analyzer.mistake_frame_counts()
    assert counts == {"SQUAT_BACK_ROUNDING": 2}

    counts["SQUAT_BACK_ROUNDING"] = 999
    counts["FAKE_CODE"] = 5
    counts.pop("SQUAT_BACK_ROUNDING")

    assert analyzer.mistake_frame_counts() == {"SQUAT_BACK_ROUNDING": 2}
    summary = analyzer.finish()
    assert "SQUAT_BACK_ROUNDING (2 khung hình)" in summary.feedback_summary


@pytest.mark.tc("PRFE-05")
def test_mistake_frame_counts_no_violations_returns_empty_dict() -> None:
    analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=FPS)
    for _ in range(5):
        analyzer.add_frame(KP(170.0, trunk_deg=170.0))

    assert analyzer.mistake_frame_counts() == {}


# --- PRFE-03: engine_py (video) + replay_io ---------------------------------------------------------------------


@pytest.mark.tc("PRFE-03")
@pytest.mark.parametrize(
    ("use_stabilizer", "expected_version"),
    [(True, ENGINE_VERSION_STABILIZED), (False, ENGINE_VERSION_RAW)],
)
def test_run_on_video_squat_wave_returns_valid_c5_with_five_reps(
    use_stabilizer: bool, expected_version: str, tmp_path: Path
) -> None:
    angles = _squat_wave(num_reps=5, fps=30.0)
    poses: list[np.ndarray | None] = [KP(angle) for angle in angles]
    source = _FakeSource(len(poses), fps=30.0)
    estimator = _FakeEstimator(poses)
    deps = VideoEngineDeps(codec=_FakeCodec(source), estimator=estimator)
    config = PyEngineConfig(rules=_squat_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=use_stabilizer)

    result = run_on_video(tmp_path / "squat_set_01.mp4", SQUAT_SLUG, config, deps)
    payload = result.prediction.to_json_dict()

    assert set(payload) == EXPECTED_C5_KEYS
    assert parse_replay_prediction(payload) == result.prediction
    assert (payload["engine"], payload["engine_version"], payload["count_unit"]) == (
        ENGINE_NAME, expected_version, COUNT_UNIT_FRAMES
    )
    assert (payload["rep_count"], len(payload["rep_events"]), payload["hold_ms"]) == (5, 5, None)
    assert all(set(ev) == EXPECTED_REP_EVENT_KEYS for ev in payload["rep_events"])
    assert (estimator.reset_count, result.frame_count, source.is_closed) == (1, len(poses), True)


@pytest.mark.tc("PRFE-03")
def test_write_replay_and_load_replay_dir_round_trips_and_ignores_underscore(tmp_path: Path) -> None:
    angles = _squat_wave(num_reps=5, fps=30.0)
    poses: list[np.ndarray | None] = [KP(angle) for angle in angles]
    deps = VideoEngineDeps(codec=_FakeCodec(_FakeSource(len(poses), fps=30.0)), estimator=_FakeEstimator(poses))
    config = PyEngineConfig(rules=_squat_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=True)
    pred = run_on_video(tmp_path / "vid 01.mp4", SQUAT_SLUG, config, deps).prediction

    out_dir = tmp_path / "out"
    file_name = replay_file_name("vid/01:a", ENGINE_NAME)
    assert file_name == "vid_01_a.py.json"
    out_file = out_dir / replay_file_name(pred.sequence_id, ENGINE_NAME)
    write_replay(out_file, pred)
    (out_dir / "_speed.json").write_text('{"ignored": true}\n', encoding="utf-8")

    raw_text = out_file.read_text(encoding="utf-8")
    assert raw_text.count("\n") == 1
    assert parse_replay_prediction(json.loads(raw_text)) == pred
    assert load_replay_dir(out_dir) == {pred.sequence_id: pred}


@pytest.mark.tc("PRFE-03")
def test_load_replay_dir_errors_on_missing_dir_bad_json_and_duplicate_id(tmp_path: Path) -> None:
    with pytest.raises(EvalConfigError):
        load_replay_dir(tmp_path / "missing")

    bad_dir = tmp_path / "bad_json"
    bad_dir.mkdir()
    (bad_dir / "a.py.json").write_text("{broken", encoding="utf-8")
    with pytest.raises(EvalConfigError):
        load_replay_dir(bad_dir)

    dup_dir = tmp_path / "dup"
    pred = parse_replay_prediction({
        "schema": REPLAY_SCHEMA,
        "sequence_id": "same-id",
        "exercise_slug": SQUAT_SLUG,
        "engine": ENGINE_NAME,
        "engine_version": ENGINE_VERSION_RAW,
        "rules_sha256": FAKE_SHA256,
        "rep_count": 0,
        "rep_events": [],
        "evaluated_frames": 0,
        "mistake_counts": {},
        "count_unit": COUNT_UNIT_FRAMES,
        "partial_reps": 0,
        "hold_ms": None,
    })
    write_replay(dup_dir / "a.py.json", pred)
    write_replay(dup_dir / "b.py.json", pred)
    with pytest.raises(EvalContractError) as exc_info:
        load_replay_dir(dup_dir)
    assert exc_info.value.path == "b.py.json"


# --- PRFE-04: engine_py (C4) ------------------------------------------------------------------------------------


@pytest.mark.tc("PRFE-04")
def test_blazepose33_to_coco17_scales_coordinates_maps_indices_and_zeros_face() -> None:
    bp33 = np.zeros((33, 4), dtype=np.float64)
    # Chỉ số 25 trong BlazePose là left_knee -> chỉ số 13 trong COCO-17.
    bp33[25] = [0.5, 0.25, -0.1, 0.8]
    # Chỉ số 12 trong BlazePose là right_shoulder -> chỉ số 6 trong COCO-17.
    bp33[12] = [0.75, 0.5, 0.05, 0.9]

    coco17 = blazepose33_to_coco17(bp33, FRAME_W, FRAME_H)

    assert coco17.shape == (17, 3)
    assert np.allclose(coco17[13], [320.0, 120.0, 0.8])
    assert np.allclose(coco17[6], [480.0, 240.0, 0.9])
    assert np.all(coco17[:5] == 0.0)


def _run_direct_analyzer(
    poses: list[np.ndarray | None],
    fps: float,
    use_stabilizer: bool,
) -> tuple[list[dict[str, object]], dict[str, int], int, int]:
    stabilizer = PoseStabilizer(fps, StabilizerConfig()) if use_stabilizer else None
    direct = PoseAnalyzer(SQ_RULE, 0.5, fps=fps, stabilizer=stabilizer)
    for pose in poses:
        direct.add_frame(pose)
    summary = direct.finish()
    events = [rep.to_dict() for rep in summary.rep_events]
    partials = sum(1 for rep in summary.rep_events if not rep.is_full_rom)
    return events, direct.mistake_frame_counts(), summary.measured_frames, partials


def _seq16_sequence() -> tuple[list[np.ndarray | None], LandmarkSequence]:
    poses = [seq16_pose(idx) for idx in range(len(SEQ16))]
    frames = [
        SequenceFrame(t_ms=frame_time_ms(idx, FPS), landmarks=_coco17_to_c4_landmarks(pose))
        for idx, pose in enumerate(poses)
    ]
    return poses, _make_sequence("seq16-demo", SQUAT_SLUG, frames, fps=FPS)


@pytest.mark.tc("PRFE-04")
@pytest.mark.parametrize("use_stabilizer", [False, True])
def test_run_on_sequence_matches_direct_pose_analyzer_on_seq16(use_stabilizer: bool, tmp_path: Path) -> None:
    poses, seq = _seq16_sequence()
    seq_dir = tmp_path / "c4"
    write_sequence(seq_dir / "seq16.json", seq)
    loaded = load_sequence_dir(seq_dir)["seq16-demo"]

    config = PyEngineConfig(rules=_squat_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=use_stabilizer)
    pred = run_on_sequence(loaded, config)
    expected_events, expected_mistakes, expected_frames, expected_partials = _run_direct_analyzer(
        poses, FPS, use_stabilizer
    )

    assert [ev.to_json_dict() for ev in pred.rep_events] == expected_events
    assert dict(pred.mistake_counts) == expected_mistakes
    assert (pred.evaluated_frames, pred.rep_count, pred.partial_reps, pred.hold_ms) == (
        expected_frames,
        len(expected_events),
        expected_partials,
        None,
    )


@pytest.mark.tc("PRFE-04")
def test_run_on_sequence_counts_partial_reps_and_rejects_unknown_slug() -> None:
    # Một rep nông: góc gối xuống 115 (< partial_deg=130 nhưng > flexed_deg=100) rồi về 170.
    angles: list[float] = [170.0, 170.0, 150.0, 115.0, 115.0, 150.0, 170.0, 170.0]
    frames = [
        SequenceFrame(t_ms=idx * 100, landmarks=_coco17_to_c4_landmarks(KP(angle)))
        for idx, angle in enumerate(angles)
    ]
    seq = _make_sequence("partial-1", SQUAT_SLUG, frames, fps=10.0)
    config = PyEngineConfig(rules=_squat_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=False)

    pred = run_on_sequence(seq, config)
    assert (pred.rep_count, pred.partial_reps) == (1, 1)

    unknown = _make_sequence("bad-slug", "unknown-exercise", frames, fps=10.0)
    with pytest.raises(EvalConfigError):
        run_on_sequence(unknown, config)


@pytest.mark.tc("PRFE-04")
def test_run_on_sequence_isometric_computes_hold_ms_with_500ms_gap_cap() -> None:
    # Các mốc thời gian (ms):
    # 0 (hold) -> 200 (hold, +200) -> 2200 (hold, khoảng trống 2000 bị cắt còn +500)
    # -> 2300 (None, ngắt) -> 2400 (hold, bắt đầu lại +0) -> 2650 (hold, +250). Tổng = 950 ms.
    ok_lm = _coco17_to_c4_landmarks(_plank_pose(175.0))
    sag_lm = _coco17_to_c4_landmarks(_plank_pose(140.0))
    frames = [
        SequenceFrame(t_ms=0, landmarks=ok_lm),
        SequenceFrame(t_ms=200, landmarks=sag_lm),
        SequenceFrame(t_ms=2200, landmarks=ok_lm),
        SequenceFrame(t_ms=2300, landmarks=None),
        SequenceFrame(t_ms=2400, landmarks=ok_lm),
        SequenceFrame(t_ms=2650, landmarks=ok_lm),
    ]
    seq = _make_sequence("plank-1", PLANK_SLUG, frames, fps=10.0)
    config = PyEngineConfig(rules=_plank_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=False)

    pred = run_on_sequence(seq, config)

    assert pred.hold_ms == 950
    assert pred.rep_count == 0
    assert pred.rep_events == ()
    assert pred.evaluated_frames == 5
    assert dict(pred.mistake_counts) == {"PLANK_HIP_SAG": 1}


# --- PRFE-10: Tốc độ worker -------------------------------------------------------------------------------------


@pytest.mark.tc("PRFE-10")
def test_seconds_per_video_minute_drops_warmup_and_handles_short_videos() -> None:
    # 20 khung ở 30 fps: 10 khung khởi động 1.0 s/khung bị bỏ; 10 khung sau 0.1 s/khung.
    # Thời lượng video đo được = 10 / 30 / 60 = 1/180 phút; tổng thời gian = 1.0 s -> 180.0 s/phút.
    dts = [1.0] * WARMUP_FRAMES + [0.1] * 10
    assert seconds_per_video_minute(dts, fps=30.0) == pytest.approx(180.0)
    assert seconds_per_video_minute([0.1] * WARMUP_FRAMES, fps=30.0) is None
    assert seconds_per_video_minute([], fps=30.0) is None


@pytest.mark.tc("PRFE-10")
def test_run_on_video_injected_clock_drops_ten_warmup_frames(tmp_path: Path) -> None:
    # 20 khung ở 30 fps -> 21 mốc đồng hồ: 10 khoảng đầu 1.0 s, 10 khoảng sau 0.1 s.
    ticks = [0.0]
    for _ in range(WARMUP_FRAMES):
        ticks.append(ticks[-1] + 1.0)
    for _ in range(10):
        ticks.append(ticks[-1] + 0.1)

    poses: list[np.ndarray | None] = [KP(170.0)] * 20
    deps = VideoEngineDeps(
        codec=_FakeCodec(_FakeSource(20, fps=30.0)),
        estimator=_FakeEstimator(poses),
        clock=_FakeClock(ticks),
    )
    config = PyEngineConfig(rules=_squat_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=False)

    result = run_on_video(tmp_path / "speed.mp4", SQUAT_SLUG, config, deps)
    assert result.frame_count == 20
    assert result.sec_per_video_min == pytest.approx(180.0)

    short_poses: list[np.ndarray | None] = [KP(170.0)] * WARMUP_FRAMES
    short_deps = VideoEngineDeps(
        codec=_FakeCodec(_FakeSource(WARMUP_FRAMES, fps=30.0)),
        estimator=_FakeEstimator(short_poses),
        clock=_FakeClock([float(i) for i in range(WARMUP_FRAMES + 1)]),
    )
    short_result = run_on_video(tmp_path / "short.mp4", SQUAT_SLUG, config, short_deps)
    assert short_result.sec_per_video_min is None


@pytest.mark.tc("PRFE-03")
def test_run_on_video_isometric_and_unknown_slug_handling(tmp_path: Path) -> None:
    # 5 khung ở 10 fps (0, 100, 200, 300, 400 ms); khung 3 mất người -> hold = 100 + 100 = 200 ms.
    poses: list[np.ndarray | None] = [_plank_pose(175.0), _plank_pose(175.0), _plank_pose(175.0), None, _plank_pose(175.0)]
    deps = VideoEngineDeps(codec=_FakeCodec(_FakeSource(5, fps=10.0)), estimator=_FakeEstimator(poses))
    plank_cfg = PyEngineConfig(rules=_plank_rules(), rules_sha256=FAKE_SHA256, use_stabilizer=False)

    result = run_on_video(tmp_path / "plank.mp4", PLANK_SLUG, plank_cfg, deps)
    assert (result.prediction.hold_ms, result.prediction.rep_count) == (200, 0)

    with pytest.raises(EvalConfigError):
        run_on_video(tmp_path / "bad.mp4", "unknown-slug", plank_cfg, deps)


@pytest.mark.tc("PRFE-04")
def test_blazepose33_to_coco17_and_load_sequence_dir_reject_invalid_inputs(tmp_path: Path) -> None:
    with pytest.raises(EvalContractError):
        blazepose33_to_coco17(np.zeros((33, 3)), FRAME_W, FRAME_H)

    _, seq = _seq16_sequence()
    dup_dir = tmp_path / "dup_c4"
    write_sequence(dup_dir / "a.json", seq)
    write_sequence(dup_dir / "b.json", seq)
    with pytest.raises(EvalContractError) as exc_info:
        load_sequence_dir(dup_dir)
    assert exc_info.value.path == "b.json"

    with pytest.raises(EvalConfigError):
        seconds_per_video_minute([0.1] * 12, fps=0.0)
    with pytest.raises(EvalConfigError):
        seconds_per_video_minute([0.1] * 12, fps=30.0, warmup=-1)
