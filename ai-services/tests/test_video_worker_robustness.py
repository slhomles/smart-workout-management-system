"""Unit test cho các cải tiến chống nhiễu của video worker: tracker, stabilizer, VFR FPS và H.264.

Mọi test ở đây chạy nhanh không cần `torch`/`ultralytics`/`cv2` thật để chạy được trong CI nhẹ.
"""

from __future__ import annotations

import math
import subprocess
import sys
import types
import uuid
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import numpy as np
import pytest

from app.core.config import Settings
from app.video_worker.analyzer import PoseAnalyzer
from app.video_worker.cli import _build_deps
from app.video_worker.form_check import PoseViolation
from app.video_worker.geometry import COCO_KEYPOINT_INDEX
from app.video_worker.pose_model import load_yolo_pose
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules import load_pose_rules
from app.video_worker.stabilizer import PoseStabilizer, StabilizerConfig
from app.video_worker.tracker import SubjectTracker, box_iou
from app.video_worker.video_io import (
    DEFAULT_FALLBACK_FPS,
    OpenCvCodec,
    VideoDecodeError,
    sanitize_fps,
    transcode_to_h264,
)
from app.video_worker.worker import Outcome, WorkerDeps, run_once
from tests.test_video_worker_analyzer import SQ_RULE
from tests.test_video_worker_rules import KP

COCO_RIGHT = {"shoulder": 6, "hip": 12, "knee": 14, "ankle": 16}


class _Tensor:
    def __init__(self, array: np.ndarray) -> None:
        self._array = array

    def cpu(self) -> _Tensor:
        return self

    def numpy(self) -> np.ndarray:
        return self._array


def _two_sided_pose(
    left_knee_deg: float,
    right_knee_deg: float,
    left_conf: float,
    right_conf: float,
) -> np.ndarray:
    """Tạo pose có cả hai chân trái/phải với góc gối và độ tin cậy riêng để test hysteresis."""
    pose = KP(left_knee_deg, trunk_deg=170.0, conf=left_conf)
    right = KP(right_knee_deg, trunk_deg=170.0, conf=right_conf)
    for name in ("shoulder", "hip", "knee", "ankle"):
        src_idx = COCO_KEYPOINT_INDEX[name]["left"]
        dst_idx = COCO_RIGHT[name]
        pose[dst_idx] = right[src_idx]
    return pose


def _squat_wave(num_reps: int = 5, fps: float = 30.0) -> list[float]:
    """Tạo chuỗi góc gối 30fps lý tưởng cho `num_reps` lần squat sâu (~1.8 giây/rep)."""
    angles: list[float] = [172.0] * int(0.4 * fps)
    down_steps = int(0.7 * fps)
    bottom_steps = int(0.2 * fps)
    up_steps = int(0.7 * fps)
    top_steps = int(0.3 * fps)
    for _ in range(num_reps):
        angles.extend(np.linspace(172.0, 82.0, down_steps, endpoint=False).tolist())
        angles.extend([82.0] * bottom_steps)
        angles.extend(np.linspace(82.0, 172.0, up_steps, endpoint=False).tolist())
        angles.extend([172.0] * top_steps)
    return angles


# --- 1. SubjectTracker & PoseEstimator tracking -----------------------------------------------------------------


def test_box_iou_identical_and_disjoint() -> None:
    box = np.array([100.0, 100.0, 60.0, 120.0])
    far = np.array([400.0, 400.0, 60.0, 120.0])
    assert box_iou(box, box) == pytest.approx(1.0)
    assert box_iou(box, far) == 0.0


def test_subject_tracker_ignores_larger_passerby_and_reacquires_after_lost() -> None:
    tracker = SubjectTracker(max_lost_frames=3)
    lifter = [200.0, 260.0, 80.0, 180.0]
    passerby = [480.0, 260.0, 180.0, 320.0]

    # Frame 1: chỉ có người tập -> khoá vào người tập.
    assert tracker.select(np.array([lifter])) == 0
    # Frame 2..6: người đi ngang to gấp 3 lần xuất hiện ở vị trí khác -> vẫn bám đúng người tập.
    for dx in (0.0, 4.0, -3.0, 2.0, 1.0):
        shifted_lifter = [lifter[0] + dx, lifter[1], lifter[2], lifter[3]]
        idx = tracker.select(np.array([passerby, shifted_lifter]))
        assert idx == 1

    # Người tập biến mất hoàn toàn quá max_lost_frames -> cho phép khoá lại người mới.
    for _ in range(4):
        tracker.note_empty()
    assert tracker.select(np.array([lifter, passerby])) == 1


def test_ultralytics_estimator_tracks_lifter_across_frames_and_resets(monkeypatch: pytest.MonkeyPatch) -> None:
    kp_lifter = np.full((17, 3), 1.0)
    kp_passerby = np.full((17, 3), 9.0)
    frame_results = [
        SimpleNamespace(
            keypoints=SimpleNamespace(data=_Tensor(np.stack([kp_lifter]))),
            boxes=SimpleNamespace(xywh=_Tensor(np.array([[200.0, 250.0, 80.0, 160.0]]))),
        ),
        SimpleNamespace(
            keypoints=SimpleNamespace(data=_Tensor(np.stack([kp_passerby, kp_lifter]))),
            boxes=SimpleNamespace(
                xywh=_Tensor(np.array([[500.0, 250.0, 200.0, 320.0], [204.0, 252.0, 80.0, 160.0]]))
            ),
        ),
        SimpleNamespace(
            keypoints=SimpleNamespace(data=_Tensor(np.stack([kp_passerby, kp_lifter]))),
            boxes=SimpleNamespace(
                xywh=_Tensor(np.array([[500.0, 250.0, 200.0, 320.0], [204.0, 252.0, 80.0, 160.0]]))
            ),
        ),
    ]

    class FakeYOLO:
        def __init__(self, weights: str) -> None:
            self._idx = 0

        def predict(self, frame: Any, **kw: Any) -> list[SimpleNamespace]:
            res = frame_results[self._idx]
            self._idx += 1
            return [res]

    fake_mod = types.ModuleType("ultralytics")
    fake_mod.YOLO = FakeYOLO  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "ultralytics", fake_mod)

    estimator = load_yolo_pose("w.pt")
    frame = np.zeros((4, 4, 3), dtype=np.uint8)
    first = estimator.predict(frame)
    second = estimator.predict(frame)
    estimator.reset()  # type: ignore[attr-defined]
    third = estimator.predict(frame)

    assert first is not None and np.array_equal(first, kp_lifter)
    # Frame 2 giữ đúng người tập dù passerby to hơn nhiều.
    assert second is not None and np.array_equal(second, kp_lifter)
    # Sau reset() ở video mới, chọn lại box lớn nhất (passerby) theo đúng hợp đồng AVW-17.
    assert third is not None and np.array_equal(third, kp_passerby)


# --- 2. PoseStabilizer unit tests -------------------------------------------------------------------------------


def test_side_hysteresis_prevents_flipping_on_small_confidence_jitter() -> None:
    stab = PoseStabilizer(fps=30.0, config=StabilizerConfig(side_switch_margin=0.15, side_switch_frames=3))
    joint = ("hip", "knee", "ankle")

    # Frame 0: trái cao hơn -> chọn trái.
    m0 = stab.measure_joint(_two_sided_pose(160.0, 110.0, 0.80, 0.78), joint, t_ms=0.0, min_visibility=0.5)
    assert m0 is not None and m0.side == "left"

    # Dao động nhỏ quanh 0.78 <-> 0.82 (< margin 0.15): không đổi bên.
    for step in range(1, 10):
        m = stab.measure_joint(_two_sided_pose(160.0, 110.0, 0.76, 0.85), joint, t_ms=step * 33.0, min_visibility=0.5)
        assert m is not None and m.side == "left"

    # Bên phải vượt trội >= 0.15 suốt 3 frame liên tiếp -> mới đổi sang phải.
    sides: list[str] = []
    for step in range(10, 13):
        m = stab.measure_joint(_two_sided_pose(160.0, 110.0, 0.65, 0.90), joint, t_ms=step * 33.0, min_visibility=0.5)
        assert m is not None
        sides.append(m.side)
    assert sides == ["left", "left", "right"]


def test_measure_joint_is_idempotent_within_same_frame_and_resets_after_gap() -> None:
    stab = PoseStabilizer(fps=30.0, config=StabilizerConfig(max_gap_ms=500.0))
    joint = ("hip", "knee", "ankle")

    first = stab.measure_joint(KP(170.0), joint, t_ms=0.0, min_visibility=0.5)
    repeat = stab.measure_joint(KP(170.0), joint, t_ms=0.0, min_visibility=0.5)
    assert first == repeat

    # Nhảy khoảng trống > 500ms: bộ lọc reset ngay sang góc mới thay vì kéo chậm từ 170°.
    after_gap = stab.measure_joint(KP(90.0), joint, t_ms=900.0, min_visibility=0.5)
    assert after_gap is not None and after_gap.angle_deg == pytest.approx(90.0, abs=0.05)


def test_debounce_violations_ignores_transient_flash_and_keeps_sustained() -> None:
    stab = PoseStabilizer(fps=30.0, config=StabilizerConfig(min_violation_ms=150))  # round(4.5) = 4..5 frames
    v = PoseViolation(
        mistake_code="SQUAT_BACK_ROUNDING",
        joint=("shoulder", "hip", "knee"),
        side="left",
        measured_angle_deg=28.0,
        severity="critical",
    )

    # Nháy 2 frame rồi mất -> không báo lỗi.
    assert stab.debounce_violations([v]) == []
    assert stab.debounce_violations([v]) == []
    assert stab.debounce_violations([]) == []

    # Kéo dài 6 frame -> kích hoạt từ frame ngưỡng trở đi.
    triggered = [bool(stab.debounce_violations([v])) for _ in range(6)]
    assert not triggered[0] and not triggered[1]
    assert triggered[-1] is True


def test_filter_reps_drops_short_glitches_and_renumbers() -> None:
    stab = PoseStabilizer(fps=30.0, config=StabilizerConfig(min_rep_ms=400))
    reps = [
        RepEvent(1, 0, 50, 0, 50, 0, 95.0, 170.0, True),       # 100ms -> loại
        RepEvent(2, 500, 600, 100, 500, 200, 85.0, 170.0, True),  # 1200ms -> giữ (rep 1)
        RepEvent(3, 2000, 120, 30, 100, 0, 110.0, 165.0, False),  # 250ms -> loại
        RepEvent(4, 3000, 500, 50, 450, 100, 88.0, 172.0, True),  # 1000ms -> giữ (rep 2)
    ]
    kept = stab.filter_reps(reps)
    assert [r.rep_no for r in kept] == [1, 2]
    assert [r.start_offset_ms for r in kept] == [500, 3000]


# --- 3. PoseAnalyzer + PoseStabilizer noisy stress tests --------------------------------------------------------


def test_stabilized_analyzer_handles_heavy_gaussian_jitter_and_outlier_spikes() -> None:
    fps = 30.0
    rng = np.random.default_rng(42)
    clean_angles = _squat_wave(num_reps=5, fps=fps)

    # Thêm nhiễu Gaussian ±9° + spike nhảy cóc ±55° ở 10 frame ngẫu nhiên (kèm 1 frame gù lưng ảo).
    noisy_angles = [float(np.clip(a + rng.normal(0.0, 9.0), 30.0, 178.0)) for a in clean_angles]
    spike_indices = [4, 10, 68, 72, 140, 200, 250, 305]
    for idx in spike_indices:
        if idx < len(noisy_angles):
            noisy_angles[idx] = 85.0 if noisy_angles[idx] > 140.0 else 172.0

    raw_analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=fps)
    stab_analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=fps, stabilizer=PoseStabilizer(fps))

    for i, knee in enumerate(noisy_angles):
        # Chèn lỗi gù lưng giả kéo dài đúng 1 frame ở giữa bài.
        trunk = 25.0 if i == 35 else 170.0
        pose = KP(knee, trunk_deg=trunk)
        raw_analyzer.add_frame(pose)
        stab_analyzer.add_frame(pose)

    raw_summary = raw_analyzer.finish()
    stab_summary = stab_analyzer.finish()

    # Bản thô bị nhiễu làm đếm thừa rep ảo và bắt nhầm lỗi gù lưng 1 frame.
    assert len(raw_summary.rep_events) > 5
    assert "SQUAT_BACK_ROUNDING" in raw_summary.feedback_summary

    # Bản ổn định đếm chuẩn xác 5 rep và không báo lỗi gù lưng giả.
    assert len(stab_summary.rep_events) == 5
    assert "SQUAT_BACK_ROUNDING" not in stab_summary.feedback_summary
    assert stab_summary.correct_form_pct == 100.0


def test_stabilized_analyzer_survives_20pct_dropped_frames_and_catches_real_violation() -> None:
    fps = 30.0
    rng = np.random.default_rng(7)
    angles = _squat_wave(num_reps=4, fps=fps)

    stab_analyzer = PoseAnalyzer(SQ_RULE, 0.5, fps=fps, stabilizer=PoseStabilizer(fps))
    for i, knee in enumerate(angles):
        # Đảm bảo vùng vi phạm thật (frame 28..38 đang ở pha xuống/đáy) không bị drop.
        if not (28 <= i <= 38) and rng.random() < 0.20:
            stab_analyzer.add_frame(None)
            continue
        trunk = 28.0 if 28 <= i <= 38 else 170.0
        stab_analyzer.add_frame(KP(knee, trunk_deg=trunk))

    summary = stab_analyzer.finish()
    assert len(summary.rep_events) == 4
    assert "SQUAT_BACK_ROUNDING" in summary.feedback_summary


# --- 4. VFR FPS sanitization & H.264 transcode ------------------------------------------------------------------


def test_sanitize_fps_uses_ffprobe_for_vfr_and_falls_back_to_30(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    video = tmp_path / "vfr.mp4"
    video.write_bytes(b"dummy")

    monkeypatch.setattr("app.video_worker.video_io.shutil.which", lambda name: "/usr/bin/ffprobe")
    monkeypatch.setattr(
        "app.video_worker.video_io.subprocess.run",
        lambda *a, **kw: subprocess.CompletedProcess(a[0], 0, stdout="30000/1001\n", stderr=""),
    )
    assert sanitize_fps(1000.0, video) == pytest.approx(29.970029, abs=1e-4)

    monkeypatch.setattr("app.video_worker.video_io.shutil.which", lambda name: None)
    assert sanitize_fps(1000.0, video) == DEFAULT_FALLBACK_FPS

    for bad in (0.0, -5.0, math.nan, math.inf):
        with pytest.raises(VideoDecodeError):
            sanitize_fps(bad, video)


def test_transcode_to_h264_replaces_file_on_success_and_keeps_original_on_failure(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    video = tmp_path / "result.mp4"
    video.write_bytes(b"mp4v-bytes")
    recorded_cmd: list[str] = []

    def fake_run_ok(cmd: list[str], **kw: Any) -> subprocess.CompletedProcess[str]:
        recorded_cmd.extend(cmd)
        Path(cmd[-1]).write_bytes(b"h264-bytes")
        return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

    monkeypatch.setattr("app.video_worker.video_io.shutil.which", lambda name: "/usr/bin/ffmpeg")
    monkeypatch.setattr("app.video_worker.video_io.subprocess.run", fake_run_ok)

    assert transcode_to_h264(video) is True
    assert video.read_bytes() == b"h264-bytes"
    assert "-c:v" in recorded_cmd and "libx264" in recorded_cmd
    assert "+faststart" in recorded_cmd
    assert not video.with_suffix(".h264.mp4").exists()

    # Khi ffmpeg lỗi, giữ nguyên file gốc và trả False.
    monkeypatch.setattr(
        "app.video_worker.video_io.subprocess.run",
        lambda cmd, **kw: subprocess.CompletedProcess(cmd, 1, stdout="", stderr="err"),
    )
    assert transcode_to_h264(video) is False
    assert video.read_bytes() == b"h264-bytes"


# --- 5. Worker & CLI wiring -------------------------------------------------------------------------------------


def test_worker_resets_estimator_and_applies_stabilizer_config(tmp_path: Path) -> None:
    reset_calls = 0

    class ResettableEstimator:
        def __init__(self, poses: list[np.ndarray | None]) -> None:
            self._poses = list(poses)
            self._i = 0

        def reset(self) -> None:
            nonlocal reset_calls
            reset_calls += 1
            self._i = 0

        def predict(self, frame: np.ndarray) -> np.ndarray | None:
            pose = self._poses[self._i]
            self._i += 1
            return pose

    class StubSource:
        fps = 30.0
        width = 64
        height = 48

        def __init__(self, count: int) -> None:
            self._count = count

        def frames(self) -> Any:
            for _ in range(self._count):
                yield np.zeros((48, 64, 3), dtype=np.uint8)

    class StubSink:
        def write(self, frame: np.ndarray) -> None:
            pass

        def close(self) -> None:
            pass

    class StubCodec:
        def __init__(self, count: int) -> None:
            self._count = count

        def open_source(self, path: Path) -> StubSource:
            return StubSource(self._count)

        def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> StubSink:
            return StubSink()

        def draw(self, frame: np.ndarray, segments: Any, rep_count: int) -> np.ndarray:
            return frame

    submitted: list[Any] = []

    class StubBackend:
        def __init__(self) -> None:
            self._claimed = False

        def claim(self, worker_id: str) -> Any:
            if self._claimed:
                return None
            self._claimed = True
            return SimpleNamespace(job_id=uuid.uuid4(), exercise_slug="barbell-back-squat")

        def download_source(self, job_id: uuid.UUID, dest: Path) -> None:
            dest.write_bytes(b"fake")

        def submit_result(self, job_id: uuid.UUID, video_path: Path, result: Any) -> None:
            submitted.append(result)

        def submit_failure(self, job_id: uuid.UUID, message: str) -> None:
            raise AssertionError(f"unexpected failure: {message}")

    angles = _squat_wave(num_reps=2, fps=30.0)
    # Chèn 1 spike ảo + 1 frame gù lưng ảo -> stabilizer phải lọc sạch.
    angles[5] = 80.0
    poses = [KP(a, trunk_deg=25.0 if idx == 20 else 170.0) for idx, a in enumerate(angles)]

    deps = WorkerDeps(
        backend=StubBackend(),  # type: ignore[arg-type]
        estimator=ResettableEstimator(poses),
        rules=load_pose_rules(),
        codec=StubCodec(len(poses)),  # type: ignore[arg-type]
        worker_id="w-test",
        tmp_root=tmp_path,
        stabilizer_config=StabilizerConfig(),
    )
    assert run_once(deps) is Outcome.completed
    assert reset_calls == 1
    assert len(submitted) == 1
    assert len(submitted[0].rep_events) == 2
    assert submitted[0].correct_form_pct == 100.0


def test_cli_build_deps_respects_ai_pose_stabilize_flag(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("app.video_worker.cli.load_pose_estimator", lambda: object())
    monkeypatch.setattr("app.video_worker.cli.load_pose_rules", load_pose_rules)

    s_on = Settings(BACKEND_URL="http://localhost:8000", AI_WORKER_TOKEN="tok", AI_POSE_STABILIZE=True)
    s_off = Settings(BACKEND_URL="http://localhost:8000", AI_WORKER_TOKEN="tok", AI_POSE_STABILIZE=False)

    deps_on = _build_deps(s_on, "worker-on")
    deps_off = _build_deps(s_off, "worker-off")

    assert isinstance(deps_on.stabilizer_config, StabilizerConfig)
    assert deps_off.stabilizer_config is None
    assert isinstance(deps_on.codec, OpenCvCodec)
