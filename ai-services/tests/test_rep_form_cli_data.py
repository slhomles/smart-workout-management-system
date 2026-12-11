"""Test 4 lệnh CLI sinh dữ liệu trong `app.eval.rep_form` (`convert-repcount`, `export-landmarks`, `synth-ec3d`, `run-py`)."""

from __future__ import annotations

import hashlib
import json
import logging
from collections.abc import Iterator
from dataclasses import dataclass, replace
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.core.config import get_settings
from app.eval.pose_accuracy.metrics_schema import METRICS_SCHEMA, parse_metrics
from app.eval.pose_accuracy.runners import RunnerOutput
from app.eval.pose_data.joints import SW12, SW12_COUNT, sw12_to_blazepose33, to_sw12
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
from app.eval.rep_form import cli_data
from app.eval.rep_form.cli import EXIT_CONFIG_ERROR, EXIT_OK, main
from app.eval.rep_form.ec3d_synth import SYNTH_SOURCE
from app.eval.rep_form.engine_py import (
    ENGINE_NAME,
    ENGINE_VERSION_RAW,
    ENGINE_VERSION_STABILIZED,
    WARMUP_FRAMES,
    PyEngineConfig,
    run_on_sequence,
)
from app.eval.rep_form.export import sequence_file_name
from app.eval.rep_form.repcount import RepCountRecord, load_records_jsonl, write_records_jsonl
from app.eval.rep_form.replay_io import load_replay_dir, load_sequence_dir, replay_file_name
from app.eval.standards.cli_io import write_sequences_jsonl
from app.eval.standards.ec3d import Sequence3D
from app.eval.standards.yaw_sim import synthetic_squat_sequences
from app.video_worker.analyzer import frame_time_ms
from app.video_worker.rules import POSE_RULES_PATH, load_pose_rules
from tests.test_video_worker_robustness import _squat_wave
from tests.test_video_worker_rules import KP

SQUAT_SLUG = "barbell-back-squat"
CLI_LOGGER = "app.eval.rep_form.cli"
FRAME_W = 640
FRAME_H = 480
FAKE_MODEL_ID = "blazepose-full@0.10.30+abcdef012345"
EXPECTED_SPEED_KEYS = {
    "weights",
    "engine_version",
    "warmup_frames",
    "videos",
    "sec_per_video_min_mean",
    "sec_per_video_min_median",
}
EXPECTED_COMMAND_ORDER = (
    "convert-repcount",
    "export-landmarks",
    "synth-ec3d",
    "run-py",
    "score-reps",
    "parity",
    "score-form",
)


class _FakeSource:
    """VideoSource giả phát `count` khung đen nhỏ."""

    def __init__(self, count: int, fps: float = 30.0) -> None:
        self._count = count
        self.fps = fps
        self.width = FRAME_W
        self.height = FRAME_H

    def frames(self) -> Iterator[np.ndarray]:
        for _ in range(self._count):
            yield np.zeros((16, 16, 3), dtype=np.uint8)


class _FakeBgrSource:
    """VideoSource giả phát `count` khung BGR cố định."""

    def __init__(self, count: int, fps: float = 30.0) -> None:
        self._count = count
        self.fps = fps
        self.width = FRAME_W
        self.height = FRAME_H

    def frames(self) -> Iterator[np.ndarray]:
        frame = np.zeros((16, 16, 3), dtype=np.uint8)
        frame[..., 0] = 255
        frame[..., 1] = 10
        frame[..., 2] = 20
        for _ in range(self._count):
            yield frame.copy()


class _FakeEstimator:
    """PoseEstimator giả phát lại chuỗi pose squat và hỗ trợ reset giữa các video."""

    def __init__(self, poses: list[np.ndarray | None]) -> None:
        self._poses = poses
        self._index = 0

    def reset(self) -> None:
        self._index = 0

    def predict(self, frame: np.ndarray) -> np.ndarray | None:
        pose = self._poses[self._index]
        self._index += 1
        return pose


def _coco17_to_c4_landmarks(pose: np.ndarray | None) -> tuple[LandmarkPoint, ...] | None:
    if pose is None:
        return None
    bp33 = sw12_to_blazepose33(to_sw12(pose, "coco17"), FRAME_W, FRAME_H)
    return tuple((float(row[0]), float(row[1]), float(row[2]), float(row[3])) for row in bp33)


def _squat_c4_sequence(sequence_id: str, num_reps: int = 5) -> LandmarkSequence:
    fps = 30.0
    angles = _squat_wave(num_reps=num_reps, fps=fps)
    frames = tuple(
        SequenceFrame(
            t_ms=frame_time_ms(idx, fps),
            landmarks=_coco17_to_c4_landmarks(KP(angle)),
        )
        for idx, angle in enumerate(angles)
    )
    return LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=SQUAT_SLUG,
        source=SYNTH_SOURCE,
        fps=fps,
        width=FRAME_W,
        height=FRAME_H,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=frames,
        labels=SequenceLabels(None, None, (), ()),
        origin=SequenceOrigin(sequence_id, None, None, None),
    )


def _fake_c7_angle_entry() -> dict[str, Any]:
    return {
        "measurement": "angle:hip-knee-ankle",
        "exercises": [SQUAT_SLUG],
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


def _write_fake_c7_metrics(path: Path) -> Path:
    ci_ok = {"value": 0.9, "lo": 0.85, "hi": 0.95}
    pck_norm = {"0.05": ci_ok, "0.1": ci_ok, "0.2": ci_ok}
    per_joint = {joint: 0.9 for joint in SW12}
    nme_per_joint = {joint: 0.03 + 0.005 * idx for idx, joint in enumerate(SW12)}
    nme_ci = {"value": 0.05, "lo": 0.04, "hi": 0.06}
    payload = parse_metrics({
        "schema": METRICS_SCHEMA,
        "model_id": FAKE_MODEL_ID,
        "dataset": "penn_action",
        "split": "test",
        "condition": "clean",
        "protocol": "full_frame",
        "n_videos": 4,
        "n_frames": 40,
        "n_excluded_torso": 0,
        "detection_rate": ci_ok,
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
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return path


def _test_squat_seq(sequence_id: str, split: str = "test", label_name: str = "correct") -> Sequence3D:
    base = synthetic_squat_sequences()[0]
    return replace(base, sequence_id=sequence_id, subject_id="Vidit", label_name=label_name, split=split)


def _sample_record(
    video_id: str,
    action_type: str = "squat",
    exercise_slug: str | None = SQUAT_SLUG,
) -> RepCountRecord:
    return RepCountRecord(
        video_id=video_id,
        video_path=f"video/test/{video_id}.mp4",
        action_type=action_type,
        exercise_slug=exercise_slug,
        count=2,
        cycles=((0, 4), (5, 9)),
        split="test",
        count_mismatch=False,
    )


def _make_fake_codec_cls(source_factory: Any) -> type[Any]:
    class _Codec:
        def open_source(self, path: Path) -> Any:
            return source_factory()

        def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> Any:
            raise AssertionError("không được gọi open_sink")

        def draw(self, frame: np.ndarray, segments: Any, rep_count: int) -> np.ndarray:
            raise AssertionError("không được gọi draw")

    return _Codec


def _make_fake_runner_cls(calls: list[tuple[Path, str, str]]) -> type[Any]:
    class _Runner:
        def __init__(self, task_path: Path, variant: str, mode: str) -> None:
            calls.append((task_path, variant, mode))

        @property
        def model_id(self) -> str:
            return FAKE_MODEL_ID

        def start_video(self, video_id: str) -> None:
            return None

        def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
            joints = np.zeros((SW12_COUNT, 3), dtype=np.float64)
            for j in range(SW12_COUNT):
                joints[j] = [32.0 * (j + 1), 24.0 * (j + 1), 0.8]
            return RunnerOutput(joints=joints, latency_ms=1.0)

    return _Runner


@dataclass
class _CliEnv:
    """Gom các fixture pytest để kiểm CLI lỗi gọn và trong ngưỡng số tham số."""

    tmp_path: Path
    monkeypatch: pytest.MonkeyPatch
    capsys: pytest.CaptureFixture[str]
    caplog: pytest.LogCaptureFixture


@pytest.fixture
def cli_env(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    caplog: pytest.LogCaptureFixture,
) -> _CliEnv:
    return _CliEnv(tmp_path=tmp_path, monkeypatch=monkeypatch, capsys=capsys, caplog=caplog)


def _cli_error_logs(caplog: pytest.LogCaptureFixture) -> list[str]:
    return [
        rec.getMessage()
        for rec in caplog.records
        if rec.name == CLI_LOGGER and rec.levelno == logging.ERROR
    ]


def _run_expect_config_error(
    env: _CliEnv,
    argv: list[str],
    expected_error: str,
    forbidden_out: Path | None = None,
) -> None:
    with env.caplog.at_level(logging.ERROR, logger=CLI_LOGGER):
        code = main(argv)
    stdout = env.capsys.readouterr().out
    errors = _cli_error_logs(env.caplog)
    is_out_created = forbidden_out is not None and forbidden_out.exists()
    assert (code, stdout, is_out_created, len(errors)) == (EXIT_CONFIG_ERROR, "", False, 1)
    assert expected_error in errors[0], f"không thấy {expected_error!r} trong log lỗi {errors!r}"


# --- 1 & 2: convert-repcount ------------------------------------------------------------------------------------


def _write_repcount_csv(raw_dir: Path) -> Path:
    csv_path = raw_dir / "annotation" / "test.csv"
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    csv_path.write_text(
        ",type,name,count,L1,L2,L3,L4,L5,L6\n"
        "0,squat,a1.mp4,2,0,10,12,25,,\n"
        "1,push_up,b2.mp4,1,5,15,20,30,,\n"
        "2,jump_jack,c3.mp4,1,0,10,,,,\n",
        encoding="utf-8",
    )
    return csv_path


@dataclass(frozen=True)
class _ConvertRepcountErrorCase:
    case_id: str
    has_csv: bool
    has_data_dir: bool
    classes: str | None
    expected_error: str


CONVERT_REPCOUNT_ERROR_CASES: tuple[_ConvertRepcountErrorCase, ...] = (
    _ConvertRepcountErrorCase(
        "missing_data_dir", True, False, None, "chưa cấu hình thư mục dữ liệu",
    ),
    _ConvertRepcountErrorCase(
        "empty_classes", True, True, " , ", "--classes phải chứa ít nhất một lớp",
    ),
    _ConvertRepcountErrorCase(
        "missing_csv", False, True, None, "không tìm thấy tệp CSV RepCount",
    ),
)


def test_convert_repcount_valid_csv_writes_filtered_jsonl_and_summary(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    raw_dir = tmp_path / "raw_repcount"
    _write_repcount_csv(raw_dir)
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    code = main(["convert-repcount", "--raw", str(raw_dir), "--data-dir", str(data_dir)])
    out_file = data_dir.resolve() / "gt" / "repcount_a" / "test.jsonl"
    records = load_records_jsonl(out_file)

    assert (
        code,
        capsys.readouterr().out,
        [(rec.video_id, rec.exercise_slug, rec.count_mismatch) for rec in records],
    ) == (
        EXIT_OK,
        f"convert-repcount\t2\t1\t{out_file}\n",
        [("a1", SQUAT_SLUG, False), ("b2", "push-up", True)],
    )


@pytest.mark.parametrize(
    "case",
    CONVERT_REPCOUNT_ERROR_CASES,
    ids=[case.case_id for case in CONVERT_REPCOUNT_ERROR_CASES],
)
def test_convert_repcount_invalid_config_logs_specific_error_and_returns_two(
    cli_env: _CliEnv,
    case: _ConvertRepcountErrorCase,
) -> None:
    cli_env.monkeypatch.delenv("AI_EVAL_PUBLIC_DATA_DIR", raising=False)
    raw_dir = cli_env.tmp_path / "raw"
    raw_dir.mkdir()
    if case.has_csv:
        _write_repcount_csv(raw_dir)
    argv = ["convert-repcount", "--raw", str(raw_dir)]
    forbidden_out: Path | None = None
    if case.has_data_dir:
        data_dir = cli_env.tmp_path / "data"
        data_dir.mkdir()
        argv.extend(["--data-dir", str(data_dir)])
        forbidden_out = data_dir / "gt"
    if case.classes is not None:
        argv.extend(["--classes", case.classes])

    _run_expect_config_error(cli_env, argv, case.expected_error, forbidden_out)


# --- 3: synth-ec3d ----------------------------------------------------------------------------------------------


@dataclass(frozen=True)
class _SynthEc3dErrorCase:
    case_id: str
    has_metrics: bool
    split: str
    expected_error: str


SYNTH_EC3D_ERROR_CASES: tuple[_SynthEc3dErrorCase, ...] = (
    _SynthEc3dErrorCase("empty_split", True, "nope", "không có chuỗi EC3D nào thuộc split"),
    _SynthEc3dErrorCase("missing_metrics", False, "test", "không tìm thấy tệp JSON"),
)


def _read_dir_bytes(directory: Path) -> dict[str, bytes]:
    return {path.name: path.read_bytes() for path in sorted(directory.iterdir())}


def test_synth_ec3d_same_seed_is_byte_identical_and_changes_with_seed(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    ec3d_file = tmp_path / "ec3d.jsonl"
    write_sequences_jsonl(ec3d_file, [
        _test_squat_seq("ec3d:SQUAT:Vidit:1:1", split="test", label_name="correct"),
        _test_squat_seq("ec3d:SQUAT:Vidit:4:1", split="test", label_name="not_low_enough"),
        _test_squat_seq("ec3d:SQUAT:Hugues:1:1", split="train", label_name="correct"),
    ])
    metrics_file = _write_fake_c7_metrics(tmp_path / "metrics.json")
    out1, out2, out_seed1 = tmp_path / "out1", tmp_path / "out2", tmp_path / "out_seed1"

    code1 = main(["synth-ec3d", "--ec3d", str(ec3d_file), "--metrics", str(metrics_file), "--seed", "0", "--out", str(out1)])
    stdout1 = capsys.readouterr().out
    code2 = main(["synth-ec3d", "--ec3d", str(ec3d_file), "--metrics", str(metrics_file), "--seed", "0", "--out", str(out2)])
    capsys.readouterr()
    code3 = main(["synth-ec3d", "--ec3d", str(ec3d_file), "--metrics", str(metrics_file), "--seed", "1", "--out", str(out_seed1)])

    expected_names = {sequence_file_name("ec3d:SQUAT:Vidit:1:1"), sequence_file_name("ec3d:SQUAT:Vidit:4:1")}
    bytes1, bytes2, bytes_seed1 = _read_dir_bytes(out1), _read_dir_bytes(out2), _read_dir_bytes(out_seed1)
    loaded = load_sequence_dir(out1)
    meta = [(seq.source, seq.origin.noise_seed) for seq in loaded.values()]
    assert (code1, code2, code3, stdout1, set(bytes1)) == (EXIT_OK, EXIT_OK, EXIT_OK, f"synth-ec3d\t2\t{out1}\n", expected_names)
    assert (bytes1 == bytes2, bytes1 != bytes_seed1, meta) == (True, True, [(SYNTH_SOURCE, 0), (SYNTH_SOURCE, 0)])


@pytest.mark.parametrize(
    "case",
    SYNTH_EC3D_ERROR_CASES,
    ids=[case.case_id for case in SYNTH_EC3D_ERROR_CASES],
)
def test_synth_ec3d_invalid_input_logs_specific_error_and_returns_two(
    cli_env: _CliEnv,
    case: _SynthEc3dErrorCase,
) -> None:
    ec3d_file = cli_env.tmp_path / "ec3d.jsonl"
    write_sequences_jsonl(ec3d_file, [_test_squat_seq("ec3d:SQUAT:Vidit:1:1", split="test")])
    metrics_path = (
        _write_fake_c7_metrics(cli_env.tmp_path / "metrics.json")
        if case.has_metrics
        else cli_env.tmp_path / "missing.json"
    )
    out_dir = cli_env.tmp_path / "synth_out"
    argv = [
        "synth-ec3d",
        "--ec3d", str(ec3d_file),
        "--metrics", str(metrics_path),
        "--split", case.split,
        "--out", str(out_dir),
    ]

    _run_expect_config_error(cli_env, argv, case.expected_error, out_dir)


# --- 4, 5, 6: run-py --------------------------------------------------------------------------------------------


def test_run_py_sequences_uses_custom_rules_sha_and_matches_direct_engine(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
) -> None:
    seq = _squat_c4_sequence("sq_wave_01", num_reps=5)
    seq_dir = tmp_path / "c4"
    write_sequence(seq_dir / sequence_file_name(seq.sequence_id), seq)

    default_bytes = POSE_RULES_PATH.read_bytes()
    custom_bytes = default_bytes + b"\n"
    custom_rules_path = tmp_path / "pose-rules-custom.json"
    custom_rules_path.write_bytes(custom_bytes)
    custom_sha = hashlib.sha256(custom_bytes).hexdigest()
    default_sha = hashlib.sha256(default_bytes).hexdigest()

    out_dir = tmp_path / "c5_out"
    code = main(["run-py", "--sequences", str(seq_dir), "--rules", str(custom_rules_path), "--out", str(out_dir)])

    expected_name = replay_file_name(seq.sequence_id, ENGINE_NAME)
    loaded = load_replay_dir(out_dir)[seq.sequence_id]
    direct = run_on_sequence(
        seq,
        PyEngineConfig(load_pose_rules(custom_rules_path), custom_sha, get_settings().AI_POSE_STABILIZE),
    )

    assert (code, capsys.readouterr().out, [p.name for p in out_dir.iterdir()]) == (
        EXIT_OK,
        f"run-py\t1\t{out_dir}\n",
        [expected_name],
    )
    assert (loaded.rules_sha256 == custom_sha, loaded.rules_sha256 != default_sha) == (True, True)
    assert loaded.to_json_dict() == direct.to_json_dict()


def _make_video_fixture(tmp_path: Path) -> tuple[Path, Path]:
    videos_dir = tmp_path / "videos"
    videos_dir.mkdir()
    for name in ("b.mp4", "a.MP4", "notes.txt"):
        (videos_dir / name).write_bytes(b"")
    weights_file = tmp_path / "best.pt"
    weights_file.write_bytes(b"weights")
    return videos_dir, weights_file


def test_run_py_videos_runs_sorted_videos_once_and_writes_speed_json(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    poses: list[np.ndarray | None] = [KP(angle) for angle in _squat_wave(num_reps=5, fps=30.0)]
    load_calls: list[str] = []

    def _fake_loader(weights: str) -> _FakeEstimator:
        load_calls.append(weights)
        return _FakeEstimator(poses)

    monkeypatch.setattr(cli_data, "load_yolo_pose", _fake_loader)
    monkeypatch.setattr(cli_data, "OpenCvCodec", _make_fake_codec_cls(lambda: _FakeSource(len(poses), fps=30.0)))
    videos_dir, weights_file = _make_video_fixture(tmp_path)
    out_dir = tmp_path / "c5_vid"

    code = main(["run-py", "--videos", str(videos_dir), "--weights", str(weights_file), "--exercise", SQUAT_SLUG, "--out", str(out_dir)])
    speed_path = out_dir / "_speed.json"
    speed_text = speed_path.read_text(encoding="utf-8")
    speed = json.loads(speed_text)
    expected_version = ENGINE_VERSION_STABILIZED if get_settings().AI_POSE_STABILIZE else ENGINE_VERSION_RAW

    assert (code, capsys.readouterr().out, load_calls) == (
        EXIT_OK, f"run-py\t2\t{out_dir}\nwrote\t{speed_path}\n", [str(weights_file)],
    )
    assert (set(speed), speed["weights"], speed["engine_version"], speed["warmup_frames"]) == (
        EXPECTED_SPEED_KEYS, "best.pt", expected_version, WARMUP_FRAMES,
    )
    assert (
        [item["sequence_id"] for item in speed["videos"]],
        [item["frame_count"] for item in speed["videos"]],
        sorted(load_replay_dir(out_dir)),
        str(tmp_path) in speed_text,
    ) == (["a", "b"], [len(poses), len(poses)], ["a", "b"], False)


_VIDEO_DIR_FILES: dict[str, tuple[str, ...]] = {
    "valid": ("a.mp4",),
    "dup": ("clip.mp4", "clip.mov"),
    "txt_only": ("notes.txt",),
}


@dataclass(frozen=True)
class _RunPyVideoErrorCase:
    case_id: str
    videos_mode: str
    weights_mode: str
    exercise: str | None
    expected_error: str


RUN_PY_VIDEO_ERROR_CASES: tuple[_RunPyVideoErrorCase, ...] = (
    _RunPyVideoErrorCase(
        "videos_missing_weights", "valid", "omit", SQUAT_SLUG,
        "bắt buộc phải truyền cả --weights và --exercise",
    ),
    _RunPyVideoErrorCase(
        "videos_missing_exercise", "valid", "valid", None,
        "bắt buộc phải truyền cả --weights và --exercise",
    ),
    _RunPyVideoErrorCase(
        "videos_missing_dir", "missing", "valid", SQUAT_SLUG,
        "thư mục --videos không tồn tại hoặc không phải thư mục",
    ),
    _RunPyVideoErrorCase(
        "videos_duplicate_stem", "dup", "valid", SQUAT_SLUG,
        "trùng tên gốc video",
    ),
    _RunPyVideoErrorCase(
        "videos_no_valid_video", "txt_only", "valid", SQUAT_SLUG,
        "không chứa tệp video hợp lệ nào",
    ),
    _RunPyVideoErrorCase(
        "videos_missing_weights_file", "valid", "missing", SQUAT_SLUG,
        "không tìm thấy tệp trọng số",
    ),
    _RunPyVideoErrorCase(
        "videos_unknown_exercise", "valid", "valid", "no-such-slug",
        "không có luật tư thế cho bài tập",
    ),
)


@dataclass(frozen=True)
class _RunPySeqErrorCase:
    case_id: str
    is_empty_dir: bool
    extra_flag: str | None
    expected_error: str


RUN_PY_SEQ_ERROR_CASES: tuple[_RunPySeqErrorCase, ...] = (
    _RunPySeqErrorCase(
        "sequences_with_weights", False, "weights",
        "chế độ --sequences không nhận --weights hoặc --exercise",
    ),
    _RunPySeqErrorCase(
        "sequences_with_exercise", False, "exercise",
        "chế độ --sequences không nhận --weights hoặc --exercise",
    ),
    _RunPySeqErrorCase(
        "sequences_empty_dir", True, None,
        "không chứa chuỗi C4 nào",
    ),
)


def _prepare_videos_dir(tmp_path: Path, mode: str) -> Path:
    videos_dir = tmp_path / f"vids_{mode}"
    if mode == "missing":
        return videos_dir
    videos_dir.mkdir()
    for name in _VIDEO_DIR_FILES[mode]:
        (videos_dir / name).write_bytes(b"")
    return videos_dir


def _build_run_py_video_argv(tmp_path: Path, case: _RunPyVideoErrorCase, out_dir: Path) -> list[str]:
    argv = ["run-py", "--videos", str(_prepare_videos_dir(tmp_path, case.videos_mode)), "--out", str(out_dir)]
    if case.weights_mode == "valid":
        weights = tmp_path / "best.pt"
        weights.write_bytes(b"w")
        argv.extend(["--weights", str(weights)])
    elif case.weights_mode == "missing":
        argv.extend(["--weights", str(tmp_path / "no.pt")])
    if case.exercise is not None:
        argv.extend(["--exercise", case.exercise])
    return argv


def _build_run_py_seq_argv(tmp_path: Path, case: _RunPySeqErrorCase, out_dir: Path) -> list[str]:
    seq_dir = tmp_path / "seqs"
    if case.is_empty_dir:
        seq_dir.mkdir()
    else:
        seq = _squat_c4_sequence("sq_valid_01", num_reps=2)
        write_sequence(seq_dir / sequence_file_name(seq.sequence_id), seq)
    argv = ["run-py", "--sequences", str(seq_dir), "--out", str(out_dir)]
    if case.extra_flag == "weights":
        weights = tmp_path / "best.pt"
        weights.write_bytes(b"w")
        argv.extend(["--weights", str(weights)])
    elif case.extra_flag == "exercise":
        argv.extend(["--exercise", SQUAT_SLUG])
    return argv


@pytest.mark.parametrize(
    "case",
    RUN_PY_VIDEO_ERROR_CASES,
    ids=[case.case_id for case in RUN_PY_VIDEO_ERROR_CASES],
)
def test_run_py_videos_invalid_config_skips_model_load_and_returns_two(
    cli_env: _CliEnv,
    case: _RunPyVideoErrorCase,
) -> None:
    loader_calls: list[str] = []

    def _forbidden_loader(weights: str) -> Any:
        loader_calls.append(weights)
        raise AssertionError("không được nạp model khi cấu hình đầu vào lỗi")

    cli_env.monkeypatch.setattr(cli_data, "load_yolo_pose", _forbidden_loader)
    out_dir = cli_env.tmp_path / "out"
    argv = _build_run_py_video_argv(cli_env.tmp_path, case, out_dir)

    _run_expect_config_error(cli_env, argv, case.expected_error, out_dir)
    assert loader_calls == []


@pytest.mark.parametrize(
    "case",
    RUN_PY_SEQ_ERROR_CASES,
    ids=[case.case_id for case in RUN_PY_SEQ_ERROR_CASES],
)
def test_run_py_sequences_invalid_config_skips_model_load_and_returns_two(
    cli_env: _CliEnv,
    case: _RunPySeqErrorCase,
) -> None:
    loader_calls: list[str] = []

    def _forbidden_loader(weights: str) -> Any:
        loader_calls.append(weights)
        raise AssertionError("không được nạp model khi cấu hình đầu vào lỗi")

    cli_env.monkeypatch.setattr(cli_data, "load_yolo_pose", _forbidden_loader)
    out_dir = cli_env.tmp_path / "out"
    argv = _build_run_py_seq_argv(cli_env.tmp_path, case, out_dir)

    _run_expect_config_error(cli_env, argv, case.expected_error, out_dir)
    assert loader_calls == []


def test_run_py_videos_import_error_logs_dependency_error_and_returns_two(
    cli_env: _CliEnv,
) -> None:
    load_calls: list[str] = []

    def _missing_ml(weights: str) -> Any:
        load_calls.append(weights)
        raise ImportError("No module named 'ultralytics'")

    cli_env.monkeypatch.setattr(cli_data, "load_yolo_pose", _missing_ml)
    vids = _prepare_videos_dir(cli_env.tmp_path, "valid")
    weights = cli_env.tmp_path / "best.pt"
    weights.write_bytes(b"w")
    out_dir = cli_env.tmp_path / "out"
    argv = [
        "run-py",
        "--videos", str(vids),
        "--weights", str(weights),
        "--exercise", SQUAT_SLUG,
        "--out", str(out_dir),
    ]

    _run_expect_config_error(cli_env, argv, "thiếu thư viện để chạy YOLOv8-Pose", out_dir)
    assert load_calls == [str(weights)]


# --- 7: export-landmarks ----------------------------------------------------------------------------------------


def _write_export_labels(path: Path) -> Path:
    write_records_jsonl(path, [
        _sample_record("a1", action_type="squat", exercise_slug=SQUAT_SLUG),
        _sample_record("b2", action_type="jump_jack", exercise_slug=None),
        _sample_record("c3", action_type="squat", exercise_slug=SQUAT_SLUG),
    ])
    return path


def test_export_landmarks_writes_valid_c4_and_counts_skips(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    runner_calls: list[tuple[Path, str, str]] = []
    monkeypatch.setattr(cli_data, "BlazePoseRunner", _make_fake_runner_cls(runner_calls))
    monkeypatch.setattr(cli_data, "OpenCvCodec", _make_fake_codec_cls(lambda: _FakeBgrSource(count=6)))

    labels_path = _write_export_labels(tmp_path / "test.jsonl")
    videos_root = tmp_path / "repcount_raw"
    vid_file = videos_root / "video" / "test" / "a1.mp4"
    vid_file.parent.mkdir(parents=True)
    vid_file.write_bytes(b"fake")
    task_file = tmp_path / "pose_landmarker_full.task"
    task_file.write_bytes(b"task")
    out_dir = tmp_path / "c4_export"

    code = main([
        "export-landmarks",
        "--task", str(task_file),
        "--videos", str(videos_root),
        "--labels", str(labels_path),
        "--out", str(out_dir),
    ])
    assert (code, capsys.readouterr().out, [p.name for p in out_dir.iterdir()], runner_calls) == (
        EXIT_OK,
        f"export-landmarks\t1\t1\t1\t{out_dir}\n",
        [sequence_file_name("a1")],
        [(task_file, "full", "video")],
    )


def test_export_landmarks_missing_videos_dir_skips_runner_init_and_returns_two(
    cli_env: _CliEnv,
) -> None:
    runner_calls: list[tuple[Path, str, str]] = []
    cli_env.monkeypatch.setattr(cli_data, "BlazePoseRunner", _make_fake_runner_cls(runner_calls))
    labels_path = _write_export_labels(cli_env.tmp_path / "test.jsonl")
    task_file = cli_env.tmp_path / "pose_landmarker_full.task"
    task_file.write_bytes(b"task")
    out_dir = cli_env.tmp_path / "c4_missing"
    argv = [
        "export-landmarks",
        "--task", str(task_file),
        "--videos", str(cli_env.tmp_path / "no_videos"),
        "--labels", str(labels_path),
        "--out", str(out_dir),
    ]

    _run_expect_config_error(
        cli_env,
        argv,
        "thư mục --videos không tồn tại hoặc không phải thư mục",
        out_dir,
    )
    assert runner_calls == []


# --- 8: Help order ----------------------------------------------------------------------------------------------


def test_cli_help_lists_all_seven_commands_in_spec_order(
    capsys: pytest.CaptureFixture[str],
) -> None:
    with pytest.raises(SystemExit) as exc_info:
        main(["--help"])

    stdout = capsys.readouterr().out
    positions = [stdout.index(name) for name in EXPECTED_COMMAND_ORDER]
    assert (exc_info.value.code, positions == sorted(positions)) == (EXIT_OK, True)
