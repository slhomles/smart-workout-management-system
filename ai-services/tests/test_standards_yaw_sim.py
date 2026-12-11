"""Kiểm thử E3: phép chiếu 3D->2D (`projection.py`) và mô phỏng góc đặt camera (`yaw_sim.py`)."""

import math
from pathlib import Path

import numpy as np
import pytest

from app.eval.pose_data.errors import EvalConfigError
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.projection import (
    MEASUREMENTS,
    CameraSpec,
    build_body_frame,
    measure_2d,
    measure_3d,
    project_2d,
    shoulder_torso_ratio,
    to_camera_coords,
)
from app.eval.standards.yaw_sim import (
    SIDE_VIEW_MAX_RATIO,
    YawErrorRow,
    YawRatioRow,
    YawSimResult,
    max_yaw_for_error,
    run_yaw_sim,
    synthetic_squat_sequences,
    write_yaw_sim,
)

_BONE_PAIRS: tuple[tuple[int, int], ...] = (
    (0, 2),  # left_shoulder - left_elbow
    (2, 4),  # left_elbow - left_wrist
    (0, 6),  # left_shoulder - left_hip
    (6, 8),  # left_hip - left_knee
    (8, 10),  # left_knee - left_ankle
    (1, 3),  # right_shoulder - right_elbow
    (3, 5),  # right_elbow - right_wrist
    (1, 7),  # right_shoulder - right_hip
    (7, 9),  # right_hip - right_knee
    (9, 11),  # right_knee - right_ankle
)


def _sagittal_skeleton(half_width: float = 0.20) -> np.ndarray:
    """Khung xương SW12 (12, 3) có mỗi bên nằm trọn trong mặt phẳng dọc x = ±half_width, trục z hướng lên."""
    # Thứ tự SW12: shoulder(L,R), elbow(L,R), wrist(L,R), hip(L,R), knee(L,R), ankle(L,R).
    yz_by_joint = (
        (0.10, 1.40),  # shoulder: nghiêng thân nhẹ về trước (+y)
        (0.28, 1.16),  # elbow
        (0.50, 1.24),  # wrist: khuỷu gập rõ
        (0.00, 0.90),  # hip
        (0.32, 0.56),  # knee: gối gập rõ về trước (+y)
        (0.04, 0.12),  # ankle
    )
    rows: list[list[float]] = []
    for y_val, z_val in yz_by_joint:
        rows.append([half_width, y_val, z_val])
        rows.append([-half_width, y_val, z_val])
    return np.asarray(rows, dtype=np.float64)


def _bone_lengths(points3d: np.ndarray) -> list[float]:
    return [float(np.linalg.norm(points3d[a] - points3d[b])) for a, b in _BONE_PAIRS]


@pytest.mark.tc("PSTD-07")
def test_project_2d_sagittal_yaw_zero_matches_3d_all_measurements() -> None:
    """Với khung xương phẳng dọc tại yaw=0, góc 2D khớp góc 3D trong ±0.01° cho cả 6 phép đo."""
    skeleton = _sagittal_skeleton()
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None

    pts2d = project_2d(skeleton, frame, CameraSpec(yaw_deg=0.0, pitch_deg=0.0))
    assert pts2d is not None

    for measurement in MEASUREMENTS:
        true_val = measure_3d(skeleton, measurement, frame)
        projected_val = measure_2d(pts2d, measurement)
        assert true_val is not None
        assert projected_val is not None
        assert abs(projected_val - true_val) <= 0.01, f"lệch ở {measurement}: 2D={projected_val}, 3D={true_val}"


@pytest.mark.tc("PSTD-07")
def test_to_camera_coords_rotation_preserves_3d_bone_lengths() -> None:
    """Phép xoay sang toạ độ camera bảo toàn độ dài mọi xương 3D (±1e-9) ở yaw 0–90°."""
    skeleton = _sagittal_skeleton()
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None
    expected_lengths = _bone_lengths(skeleton)

    for yaw, pitch in ((0.0, 0.0), (30.0, 0.0), (60.0, 15.0), (90.0, 0.0)):
        cam_pts = to_camera_coords(skeleton, frame, CameraSpec(yaw_deg=yaw, pitch_deg=pitch))
        assert cam_pts.shape == (12, 3)
        actual_lengths = _bone_lengths(cam_pts)
        for before, after in zip(expected_lengths, actual_lengths, strict=True):
            assert abs(after - before) <= 1e-9


@pytest.mark.tc("PSTD-07")
def test_project_2d_yaw_ninety_creates_nonzero_knee_angle_error() -> None:
    """Khi xoay chính diện (yaw=90°), góc gối 2D bị bẹp và lệch đáng kể so với góc gối 3D."""
    skeleton = _sagittal_skeleton()
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None

    pts2d = project_2d(skeleton, frame, CameraSpec(yaw_deg=90.0, pitch_deg=0.0))
    assert pts2d is not None
    true_knee = measure_3d(skeleton, "angle:hip-knee-ankle", frame)
    proj_knee = measure_2d(pts2d, "angle:hip-knee-ankle")
    assert true_knee is not None
    assert proj_knee is not None
    assert abs(proj_knee - true_knee) > 1.0


@pytest.mark.tc("PSTD-07")
def test_project_2d_perspective_yaw_zero_matches_sagittal_3d() -> None:
    """Chiếu phối cảnh ở yaw=0 trên mặt phẳng dọc cùng độ sâu giữ đúng góc 2D = 3D."""
    skeleton = _sagittal_skeleton()
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None

    pts2d = project_2d(skeleton, frame, CameraSpec(yaw_deg=0.0, pitch_deg=0.0, focal=800.0, distance=3.0))
    assert pts2d is not None
    for measurement in MEASUREMENTS:
        true_val = measure_3d(skeleton, measurement, frame)
        projected_val = measure_2d(pts2d, measurement)
        assert true_val is not None
        assert projected_val is not None
        assert abs(projected_val - true_val) <= 0.01


@pytest.mark.tc("PSTD-07")
def test_projection_degenerate_lateral_and_invalid_config() -> None:
    """Khung có hông trái/phải trùng nhau theo mặt ngang trả None; tham số sai ném EvalConfigError."""
    degenerate = _sagittal_skeleton()
    degenerate[6, :2] = [0.0, 0.0]
    degenerate[7, :2] = [0.0, 0.0]
    assert build_body_frame(degenerate, up_axis=2) is None

    skeleton = _sagittal_skeleton()
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None
    with pytest.raises(EvalConfigError):
        build_body_frame(skeleton, up_axis=3)
    with pytest.raises(EvalConfigError):
        build_body_frame(np.zeros((10, 3)), up_axis=2)
    with pytest.raises(EvalConfigError):
        project_2d(skeleton, frame, CameraSpec(yaw_deg=0.0, focal=500.0, distance=None))


@pytest.mark.tc("PSTD-08")
def test_synthetic_squat_sequences_has_valid_ec3d_metadata() -> None:
    """Chuỗi squat tổng hợp dựng sẵn có đầy đủ siêu dữ liệu chuẩn Sequence3D."""
    sequences = synthetic_squat_sequences()
    assert len(sequences) >= 1
    first = sequences[0]
    assert (first.act, first.exercise_slug, first.label, first.label_name) == (
        "SQUAT",
        "barbell-back-squat",
        "1",
        "correct",
    )
    assert first.sequence_id.startswith("synthetic:squat:")
    assert first.joints3d.ndim == 3 and first.joints3d.shape[1:] == (12, 3)


@pytest.mark.tc("PSTD-08")
def test_run_yaw_sim_synthetic_squat_ratio_increases_monotonically() -> None:
    """Trên khung xương squat tổng hợp, tỉ lệ vai/thân trung vị tăng đơn điệu theo yaw 0:90:10."""
    result = run_yaw_sim(synthetic_squat_sequences(), range(0, 91, 10), [0])
    assert (len(result.ratios), len(result.errors)) == (10, 10 * len(MEASUREMENTS))
    medians = [row.median for row in result.ratios]
    assert None not in medians
    diffs = np.diff(np.asarray(medians, dtype=np.float64))
    assert bool(np.all(diffs > 0.0))


@pytest.mark.tc("PSTD-08")
def test_shoulder_torso_ratio_matches_framing_ts_hand_calculation() -> None:
    """Tỉ lệ vai/thân khớp công thức `framing.ts` tính tay ở yaw=0°, yaw=90° và ca bỏ bên độ dài 0."""
    skeleton = _sagittal_skeleton(half_width=0.20)
    frame = build_body_frame(skeleton, up_axis=2)
    assert frame is not None

    pts_yaw0 = project_2d(skeleton, frame, CameraSpec(yaw_deg=0.0, pitch_deg=0.0))
    pts_yaw90 = project_2d(skeleton, frame, CameraSpec(yaw_deg=90.0, pitch_deg=0.0))
    assert pts_yaw0 is not None
    assert pts_yaw90 is not None

    ratio_0 = shoulder_torso_ratio(pts_yaw0)
    ratio_90 = shoulder_torso_ratio(pts_yaw90)
    assert ratio_0 is not None
    assert ratio_90 is not None
    # yaw=0: hai vai trùng điểm chiếu -> span=0; yaw=90: span=0.40, torso=0.50 -> 0.80.
    assert math.isclose(ratio_0, 0.0, abs_tol=1e-9)
    assert math.isclose(ratio_90, 0.40 / 0.50, abs_tol=1e-9)

    one_side_zero = pts_yaw90.copy()
    one_side_zero[1] = one_side_zero[7]  # right_shoulder trùng right_hip -> bỏ bên phải khỏi trung bình
    expected_span = math.hypot(
        float(one_side_zero[0, 0] - one_side_zero[1, 0]),
        float(one_side_zero[0, 1] - one_side_zero[1, 1]),
    )
    ratio_single = shoulder_torso_ratio(one_side_zero)
    assert ratio_single is not None
    assert math.isclose(ratio_single, expected_span / 0.50, abs_tol=1e-9)


@pytest.mark.tc("PSTD-08")
def test_max_yaw_for_error_returns_expected_limits_on_handcrafted_result() -> None:
    """`max_yaw_for_error` chọn yaw lớn nhất thoả mọi phép đo, bỏ ca p95 None và pitch vắng mặt."""
    result = YawSimResult(
        errors=(
            YawErrorRow(0, 0, "angle:hip-knee-ankle", 0.1, 0.4, 10),
            YawErrorRow(0, 0, "tilt:hip-shoulder:vertical", 0.2, 0.8, 10),
            YawErrorRow(20, 0, "angle:hip-knee-ankle", 1.5, 3.2, 10),
            YawErrorRow(20, 0, "tilt:hip-shoulder:vertical", 2.0, 4.9, 10),
            YawErrorRow(30, 0, "angle:hip-knee-ankle", 1.0, 2.0, 10),
            YawErrorRow(30, 0, "tilt:hip-shoulder:vertical", None, None, 0),
            YawErrorRow(40, 0, "angle:hip-knee-ankle", 3.5, 8.2, 10),
            YawErrorRow(40, 0, "tilt:hip-shoulder:vertical", 2.5, 4.5, 10),
            YawErrorRow(50, 0, "angle:hip-knee-ankle", 7.0, 12.0, 10),
            YawErrorRow(50, 0, "tilt:hip-shoulder:vertical", 4.0, 9.5, 10),
        ),
        ratios=(YawRatioRow(0, 0, 0.0, 0.0, 0.0, 10),),
    )

    assert max_yaw_for_error(result, 5.0, pitch=0) == 20
    assert max_yaw_for_error(result, 10.0, pitch=0) == 40
    assert max_yaw_for_error(result, 0.2, pitch=0) is None
    assert max_yaw_for_error(result, 10.0, pitch=15) is None


@pytest.mark.tc("PSTD-08")
def test_write_yaw_sim_produces_byte_identical_files(tmp_path: Path) -> None:
    """Hai lần xuất `write_yaw_sim` tạo CSV và Markdown giống từng byte."""
    result = run_yaw_sim(synthetic_squat_sequences(), range(0, 91, 10), [0])
    paths_a = write_yaw_sim(result, tmp_path / "run_a")
    paths_b = write_yaw_sim(result, tmp_path / "run_b")
    expected_names = ["yaw_sim.csv", "ratio.csv", "yaw_sim.md"]
    assert [p.name for p in paths_a] == expected_names
    assert [p.name for p in paths_b] == expected_names
    assert [p.read_bytes() for p in paths_a] == [p.read_bytes() for p in paths_b]


@pytest.mark.tc("PSTD-08")
def test_write_yaw_sim_csv_headers_and_markdown_threshold_reference(tmp_path: Path) -> None:
    """File xuất có đúng header CSV, nêu mốc 0.55 cùng ngưỡng 5°/10° và không lộ đường dẫn tuyệt đối."""
    result = run_yaw_sim(synthetic_squat_sequences(), range(0, 91, 10), [0])
    out_dir = tmp_path / "report"
    write_yaw_sim(result, out_dir)

    yaw_header = (out_dir / "yaw_sim.csv").read_text(encoding="utf-8").splitlines()[0]
    ratio_header = (out_dir / "ratio.csv").read_text(encoding="utf-8").splitlines()[0]
    md_text = (out_dir / "yaw_sim.md").read_text(encoding="utf-8")

    assert yaw_header == "yaw_deg,pitch_deg,measurement,median_abs_err,p95_abs_err,n"
    assert ratio_header == "yaw_deg,pitch_deg,median_ratio,p5_ratio,p95_ratio,n"
    assert f"{SIDE_VIEW_MAX_RATIO:.2f}" in md_text
    assert "5°" in md_text and "10°" in md_text
    assert str(tmp_path) not in md_text


@pytest.mark.tc("PSTD-08")
def test_run_yaw_sim_skips_degenerate_frames_and_rejects_bad_config() -> None:
    """Khung lateral suy biến bị bỏ qua khi chạy mô phỏng; cấu hình sai ném EvalConfigError."""
    valid = _sagittal_skeleton()
    degenerate = _sagittal_skeleton()
    degenerate[6, :2] = [0.0, 0.0]
    degenerate[7, :2] = [0.0, 0.0]
    seq = Sequence3D(
        sequence_id="synthetic:squat:mix",
        act="SQUAT",
        exercise_slug="barbell-back-squat",
        subject_id="synthetic",
        label="1",
        label_name="correct",
        split="train",
        fps=30.0,
        joints3d=np.stack([valid, degenerate], axis=0),
    )

    result = run_yaw_sim([seq], [0], [0])
    assert result.ratios[0].n == 1
    assert all(row.n == 1 for row in result.errors)

    with pytest.raises(EvalConfigError):
        run_yaw_sim([seq], [], [0])
    with pytest.raises(EvalConfigError):
        run_yaw_sim([seq], [0], [0], up_axis=5)
    bad_seq = Sequence3D(
        sequence_id="synthetic:squat:bad",
        act="SQUAT",
        exercise_slug="barbell-back-squat",
        subject_id="synthetic",
        label="1",
        label_name="correct",
        split="train",
        fps=30.0,
        joints3d=np.zeros((2, 10, 3), dtype=np.float64),
    )
    with pytest.raises(EvalConfigError):
        run_yaw_sim([bad_seq], [0], [0])
