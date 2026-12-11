"""Unit test cho RepCount-A adapter (PRFE-01), chỉ số đếm rep (PRFE-02) và export C4 (PRFE-07)."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator
from pathlib import Path
from typing import Any

import numpy as np
import pytest

from app.eval.pose_accuracy.runners import RunnerOutput
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import BLAZEPOSE33_IDX, SW12_COUNT
from app.eval.pose_data.replay import REPLAY_SCHEMA, ReplayPrediction
from app.eval.pose_data.sequences import (
    SEQUENCE_LAYOUT,
    SEQUENCE_SCHEMA,
    LandmarkSequence,
    SequenceFrame,
    SequenceLabels,
    SequenceOrigin,
    parse_landmark_sequence,
    write_sequence,
)
from app.eval.rep_form.export import (
    REPCOUNT_SOURCE,
    ExportDeps,
    ExportSummary,
    export_records,
    export_video,
)
from app.eval.rep_form.rep_metrics import (
    RepTruth,
    pred_counts,
    rep_count_metrics,
    rep_truth_from_records,
    rep_truth_from_sequences,
)
from app.eval.rep_form.repcount import (
    REPCOUNT_SLUG_MAP,
    RepCountRecord,
    load_records_jsonl,
    load_repcount_csv,
    write_records_jsonl,
)
from app.eval.rep_form.replay_io import load_sequence_dir
from app.video_worker.analyzer import frame_time_ms

FRAME_W = 640
FRAME_H = 480
FAKE_MODEL_ID = "blazepose-full@0.10.30+abcdef012345"
FAKE_SHA256 = "b" * 64


class _FakeBgrSource:
    """VideoSource giả phát `count` khung BGR có kênh B=255, G=10, R=20 và theo dõi đóng generator."""

    def __init__(self, count: int, fps: float = 30.0) -> None:
        self._count = count
        self.fps = fps
        self.width = FRAME_W
        self.height = FRAME_H
        self.is_closed = False

    def frames(self) -> Iterator[np.ndarray]:
        frame = np.zeros((16, 16, 3), dtype=np.uint8)
        frame[..., 0] = 255
        frame[..., 1] = 10
        frame[..., 2] = 20
        try:
            for _ in range(self._count):
                yield frame.copy()
        finally:
            self.is_closed = True


class _FakeExportCodec:
    """VideoCodec giả chỉ mở nguồn; cấm gọi open_sink hoặc draw."""

    def __init__(self, source: _FakeBgrSource) -> None:
        self._source = source
        self.opened_paths: list[Path] = []

    def open_source(self, path: Path) -> _FakeBgrSource:
        self.opened_paths.append(path)
        return self._source

    def open_sink(self, path: Path, fps: float, size: tuple[int, int]) -> Any:
        raise AssertionError("export không được gọi open_sink")

    def draw(self, frame: np.ndarray, segments: Any, rep_count: int) -> np.ndarray:
        raise AssertionError("export không được gọi draw")


class _FakePoseRunner:
    """PoseRunner giả ghi lại video_id, t_ms và ảnh RGB nhận được; trả khớp SW12 hoặc None."""

    def __init__(self, none_indices: set[int] | None = None) -> None:
        self._none_indices = set() if none_indices is None else set(none_indices)
        self._call_index = 0
        self.started_videos: list[str] = []
        self.received_t_ms: list[int | None] = []
        self.received_pixels: list[tuple[int, int, int]] = []

    @property
    def model_id(self) -> str:
        return FAKE_MODEL_ID

    def start_video(self, video_id: str) -> None:
        self.started_videos.append(video_id)
        self._call_index = 0

    def predict(self, image_rgb: np.ndarray, t_ms: int | None) -> RunnerOutput:
        idx = self._call_index
        self._call_index += 1
        self.received_t_ms.append(t_ms)
        self.received_pixels.append(
            (int(image_rgb[0, 0, 0]), int(image_rgb[0, 0, 1]), int(image_rgb[0, 0, 2]))
        )
        if idx in self._none_indices:
            return RunnerOutput(joints=None, latency_ms=1.0)
        joints = np.zeros((SW12_COUNT, 3), dtype=np.float64)
        for j in range(SW12_COUNT):
            joints[j] = [32.0 * (j + 1), 24.0 * (j + 1), 0.5 + 0.02 * j]
        return RunnerOutput(joints=joints, latency_ms=1.0)


def _sample_record(
    video_id: str = "a1",
    action_type: str = "squat",
    exercise_slug: str | None = "barbell-back-squat",
    cycles: tuple[tuple[int, int], ...] = ((0, 4), (5, 9)),
) -> RepCountRecord:
    return RepCountRecord(
        video_id=video_id,
        video_path=f"video/test/{video_id}.mp4",
        action_type=action_type,
        exercise_slug=exercise_slug,
        count=len(cycles),
        cycles=cycles,
        split="test",
        count_mismatch=False,
    )


# --- PRFE-01: RepCount-A CSV + JSONL ----------------------------------------------------------------------------


@pytest.mark.tc("PRFE-01")
def test_load_repcount_csv_parses_three_videos_mismatch_and_unmapped_slug(tmp_path: Path) -> None:
    csv_path = tmp_path / "test.csv"
    csv_path.write_text(
        ",type,name,count,L1,L2,L3,L4,L5,L6\n"
        "0,squat,a1.mp4,2,0,10,12,25,,\n"
        "1,push_up,b2.mp4,3.0,5.0,15.0,20.0,30.0,,\n"
        "2,jump_jack,c3.mp4,1,0,10,,,,\n",
        encoding="utf-8",
    )

    records = load_repcount_csv(csv_path)

    assert len(records) == 3
    first, second, third = records
    assert (first.video_id, first.video_path, first.split) == ("a1", "video/test/a1.mp4", "test")
    assert (first.exercise_slug, first.count, first.cycles, first.count_mismatch) == (
        "barbell-back-squat",
        2,
        ((0, 10), (12, 25)),
        False,
    )
    assert (second.exercise_slug, second.count, second.cycles, second.count_mismatch) == (
        "push-up",
        3,
        ((5, 15), (20, 30)),
        True,
    )
    assert (third.action_type, third.exercise_slug, third.count_mismatch) == ("jump_jack", None, False)


@pytest.mark.tc("PRFE-01")
def test_load_repcount_csv_sorts_cycle_columns_numerically_and_filters_classes(tmp_path: Path) -> None:
    csv_path = tmp_path / "valid.csv"
    csv_path.write_text(
        "type,name,count,L10,L2,L1,L9\n"
        "pull_up,p1.mp4,2,40,10,0,30\n"
        "bench_pressing,bp1.mp4,1,,20,5,\n"
        "squat,s1.mp4,1,,12,2,\n",
        encoding="utf-8",
    )

    all_records = load_repcount_csv(csv_path)
    assert [r.exercise_slug for r in all_records] == ["pull-up", "barbell-bench-press", "barbell-back-squat"]
    assert all_records[0].cycles == ((0, 10), (30, 40))
    assert all_records[0].video_path == "video/valid/p1.mp4"
    assert dict(REPCOUNT_SLUG_MAP) == {
        "squat": "barbell-back-squat",
        "push_up": "push-up",
        "pull_up": "pull-up",
        "bench_pressing": "barbell-bench-press",
    }

    squat_only = load_repcount_csv(csv_path, classes={"squat"})
    assert [r.video_id for r in squat_only] == ["s1"]


@pytest.mark.tc("PRFE-01")
@pytest.mark.parametrize(
    ("csv_body", "expected_fragment"),
    [
        ("type,name,L1,L2\nsquat,a1.mp4,0,10\n", "test.csv"),
        ("type,name,count,L1,L2,L3\nsquat,a1.mp4,1,0,10,15\n", "test.csv:2"),
        ("type,name,count,L1,L2\nsquat,a1.mp4,1,20,10\n", "test.csv:2"),
        ("type,name,count,L1,L2\nsquat,a1.mp4,1,10,10\n", "test.csv:2"),
        ("type,name,count,L1,L2\nsquat,a1.mp4,3.5,0,10\n", "test.csv:2.count"),
        ("type,name,count,L1,L2\nsquat,a1.mp4,1,0,3.5\n", "test.csv:2.L2"),
    ],
)
def test_load_repcount_csv_invalid_data_raises_contract_error(
    tmp_path: Path, csv_body: str, expected_fragment: str
) -> None:
    csv_path = tmp_path / "test.csv"
    csv_path.write_text(csv_body, encoding="utf-8")

    with pytest.raises(EvalContractError) as exc_info:
        load_repcount_csv(csv_path)

    assert expected_fragment in exc_info.value.path


@pytest.mark.tc("PRFE-01")
def test_load_repcount_csv_missing_file_raises_config_error(tmp_path: Path) -> None:
    with pytest.raises(EvalConfigError):
        load_repcount_csv(tmp_path / "missing.csv")


@pytest.mark.tc("PRFE-01")
def test_records_jsonl_roundtrip_is_deterministic_and_validates_errors(tmp_path: Path) -> None:
    rec_b = _sample_record(video_id="b2", action_type="push_up", exercise_slug="push-up")
    rec_a = _sample_record(video_id="a1", action_type="squat", exercise_slug="barbell-back-squat")
    out_1 = tmp_path / "sub1" / "records.jsonl"
    out_2 = tmp_path / "sub2" / "records.jsonl"

    write_records_jsonl(out_1, [rec_b, rec_a])
    write_records_jsonl(out_2, [rec_a, rec_b])

    assert out_1.read_bytes() == out_2.read_bytes()
    assert load_records_jsonl(out_1) == [rec_a, rec_b]

    with pytest.raises(EvalConfigError):
        load_records_jsonl(tmp_path / "absent.jsonl")

    broken = tmp_path / "broken.jsonl"
    broken.write_text("{bad json\n", encoding="utf-8")
    with pytest.raises(EvalConfigError):
        load_records_jsonl(broken)

    bad_type = tmp_path / "bad_type.jsonl"
    payload = rec_a.to_json_dict()
    payload["count"] = "two"
    bad_type.write_text(json.dumps(payload) + "\n", encoding="utf-8")
    with pytest.raises(EvalContractError):
        load_records_jsonl(bad_type)


# --- PRFE-02: Chỉ số đếm rep ------------------------------------------------------------------------------------


@pytest.mark.tc("PRFE-02")
def test_rep_count_metrics_spec_example_matches_exact_values() -> None:
    pred = {"v1": 5, "v2": 4, "v3": 7, "v4": 0}
    gt = {
        "v1": RepTruth(count=5, action="squat"),
        "v2": RepTruth(count=5, action="squat"),
        "v3": RepTruth(count=5, action="push_up"),
        "v4": RepTruth(count=2, action="push_up"),
    }

    result = rep_count_metrics(pred, gt)

    assert list(result) == ["n_videos", "n_missing", "mae", "nmae", "obo", "exact", "per_class", "ci95"]
    assert (result["n_videos"], result["n_missing"]) == (4, 0)
    assert result["mae"] == pytest.approx(1.25)
    assert result["nmae"] == pytest.approx(0.4)
    assert result["obo"] == pytest.approx(0.5)
    assert result["exact"] == pytest.approx(0.25)
    assert all(type(result[key]) is float for key in ("mae", "nmae", "obo", "exact"))


@pytest.mark.tc("PRFE-02")
def test_rep_count_metrics_per_class_and_bootstrap_ci95() -> None:
    pred = {"v1": 5, "v2": 4, "v3": 7, "v4": 0}
    gt = {
        "v1": RepTruth(count=5, action="squat"),
        "v2": RepTruth(count=5, action="squat"),
        "v3": RepTruth(count=5, action="push_up"),
        "v4": RepTruth(count=2, action="push_up"),
    }

    result = rep_count_metrics(pred, gt)
    per_class = result["per_class"]
    assert isinstance(per_class, dict)
    assert list(per_class) == ["push_up", "squat"]
    assert per_class["squat"] == {
        "n_videos": 2,
        "mae": pytest.approx(0.5),
        "nmae": pytest.approx(0.1),
        "obo": pytest.approx(1.0),
        "exact": pytest.approx(0.5),
    }
    assert per_class["push_up"] == {
        "n_videos": 2,
        "mae": pytest.approx(2.0),
        "nmae": pytest.approx(0.7),
        "obo": pytest.approx(0.0),
        "exact": pytest.approx(0.0),
    }

    ci95 = result["ci95"]
    assert isinstance(ci95, dict)
    for key in ("mae", "obo", "exact"):
        entry = ci95[key]
        assert entry["value"] == pytest.approx(result[key])
        assert entry["lo"] <= entry["value"] <= entry["hi"]
        assert entry["insufficient"] is False


@pytest.mark.tc("PRFE-02")
def test_rep_count_metrics_handles_missing_extra_and_zero_gt() -> None:
    pred = {"v1": 3, "v2": 1, "extra": 99}
    gt = {
        "v1": RepTruth(count=4, action="squat"),
        "v2": RepTruth(count=0, action="squat"),
        "v3": RepTruth(count=5, action="squat"),
    }

    result = rep_count_metrics(pred, gt)
    assert (result["n_videos"], result["n_missing"]) == (2, 1)
    assert result["mae"] == pytest.approx(1.0)
    # v2 có gt=0 nên chỉ v1 (|3-4|/4 = 0.25) vào nMAE.
    assert result["nmae"] == pytest.approx(0.25)

    all_zero = rep_count_metrics({"z1": 1}, {"z1": RepTruth(count=0, action="squat")})
    assert all_zero["nmae"] is None
    ci_zero = all_zero["ci95"]
    assert isinstance(ci_zero, dict)
    assert ci_zero["mae"]["insufficient"] is True


@pytest.mark.tc("PRFE-02")
def test_rep_count_metrics_empty_input_returns_none_and_insufficient_ci() -> None:
    empty = rep_count_metrics({}, {"v1": RepTruth(count=3, action="squat")})
    assert (empty["n_videos"], empty["n_missing"]) == (0, 1)
    assert (empty["mae"], empty["nmae"], empty["obo"], empty["exact"]) == (None, None, None, None)
    assert empty["per_class"] == {}
    ci95 = empty["ci95"]
    assert isinstance(ci95, dict)
    for key in ("mae", "obo", "exact"):
        assert ci95[key] == {"value": None, "lo": None, "hi": None, "insufficient": True}


def _minimal_sequence(
    sequence_id: str,
    exercise_slug: str,
    rep_count: int | None,
) -> LandmarkSequence:
    return LandmarkSequence(
        schema=SEQUENCE_SCHEMA,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        source=REPCOUNT_SOURCE,
        fps=30.0,
        width=FRAME_W,
        height=FRAME_H,
        layout=SEQUENCE_LAYOUT,
        model_id=None,
        frames=(SequenceFrame(t_ms=0, landmarks=None),),
        labels=SequenceLabels(rep_count=rep_count, rep_bounds_ms=None, dataset_mistakes=(), expected_codes=()),
        origin=SequenceOrigin(sequence_id, None, None, None),
    )


@pytest.mark.tc("PRFE-02")
def test_rep_truth_and_pred_counts_helpers() -> None:
    rec = _sample_record(video_id="v1", action_type="squat")
    assert rep_truth_from_records([rec]) == {"v1": RepTruth(count=2, action="squat")}

    seq_with_gt = _minimal_sequence("s1", "barbell-back-squat", rep_count=4)
    seq_no_gt = _minimal_sequence("s2", "push-up", rep_count=None)
    assert rep_truth_from_sequences({"s1": seq_with_gt, "s2": seq_no_gt}) == {
        "s1": RepTruth(count=4, action="barbell-back-squat")
    }

    replay = ReplayPrediction(
        schema=REPLAY_SCHEMA,
        sequence_id="s1",
        exercise_slug="barbell-back-squat",
        engine="py",
        engine_version="0.1.0+raw",
        rules_sha256=FAKE_SHA256,
        rep_count=3,
        rep_events=(),
        evaluated_frames=10,
        mistake_counts=(),
        count_unit="frames",
        partial_reps=0,
        hold_ms=None,
    )
    assert pred_counts({"s1": replay}) == {"s1": 3}


# --- PRFE-07: Export video -> C4 --------------------------------------------------------------------------------


@pytest.mark.tc("PRFE-07")
def test_export_video_ten_frames_produces_valid_c4_with_exact_timestamps(tmp_path: Path) -> None:
    source = _FakeBgrSource(count=10, fps=30.0)
    runner = _FakePoseRunner(none_indices={3})
    deps = ExportDeps(codec=_FakeExportCodec(source), runner=runner)
    record = _sample_record(video_id="squat_01", cycles=((1, 4), (5, 9)))

    seq = export_video(tmp_path / "squat_01.mp4", record, deps)
    out_file = tmp_path / "squat_01.json"
    write_sequence(out_file, seq)
    parsed = parse_landmark_sequence(json.loads(out_file.read_text(encoding="utf-8")))

    assert parsed == seq
    assert [f.t_ms for f in seq.frames] == [frame_time_ms(i, 30.0) for i in range(10)]
    assert seq.frames[3].landmarks is None
    assert (seq.source, seq.model_id, seq.origin.dataset_sample_id) == (
        REPCOUNT_SOURCE,
        FAKE_MODEL_ID,
        "squat_01",
    )
    assert seq.labels.rep_bounds_ms == (
        (frame_time_ms(1, 30.0), frame_time_ms(4, 30.0)),
        (frame_time_ms(5, 30.0), frame_time_ms(9, 30.0)),
    )


@pytest.mark.tc("PRFE-07")
def test_export_video_converts_bgr_to_rgb_normalizes_joints_and_closes_source(tmp_path: Path) -> None:
    source = _FakeBgrSource(count=10, fps=29.97)
    runner = _FakePoseRunner()
    deps = ExportDeps(codec=_FakeExportCodec(source), runner=runner)
    record = _sample_record(video_id="squat_ntsc", cycles=((0, 5),))

    seq = export_video(tmp_path / "squat_ntsc.mp4", record, deps)

    assert [f.t_ms for f in seq.frames] == [frame_time_ms(i, 29.97) for i in range(10)]
    assert runner.started_videos == ["squat_ntsc"]
    assert runner.received_pixels[0] == (20, 10, 255)
    assert source.is_closed is True

    frame0_lm = seq.frames[0].landmarks
    assert frame0_lm is not None
    # Khớp SW12 đầu tiên (left_shoulder -> BlazePose idx 11): x=32/640, y=24/480, z=0.0, vis=0.5.
    assert frame0_lm[BLAZEPOSE33_IDX[0]] == pytest.approx((32.0 / FRAME_W, 24.0 / FRAME_H, 0.0, 0.5))
    assert frame0_lm[0] == (0.0, 0.0, 0.0, 0.0)


@pytest.mark.tc("PRFE-07")
def test_export_video_rejects_unmapped_slug_and_empty_video(tmp_path: Path) -> None:
    deps = ExportDeps(codec=_FakeExportCodec(_FakeBgrSource(count=0)), runner=_FakePoseRunner())
    unmapped = _sample_record(video_id="jump_01", action_type="jump_jack", exercise_slug=None)

    with pytest.raises(EvalConfigError):
        export_video(tmp_path / "jump_01.mp4", unmapped, deps)

    valid_rec = _sample_record(video_id="empty_01")
    with pytest.raises(EvalContractError):
        export_video(tmp_path / "empty_01.mp4", valid_rec, deps)


@pytest.mark.tc("PRFE-07")
def test_export_records_counts_written_and_skips_without_logging_abs_path(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    videos_root = tmp_path / "raw"
    valid_rec = _sample_record(video_id="ok_01", cycles=((0, 5),))
    missing_rec = _sample_record(video_id="miss_01", cycles=((0, 5),))
    no_rule_rec = _sample_record(video_id="norule_01", action_type="jump_jack", exercise_slug=None)

    video_file = videos_root / valid_rec.video_path
    video_file.parent.mkdir(parents=True, exist_ok=True)
    video_file.write_bytes(b"fake-mp4")

    out_dir = tmp_path / "c4_out"
    deps = ExportDeps(codec=_FakeExportCodec(_FakeBgrSource(count=10)), runner=_FakePoseRunner())

    with caplog.at_level(logging.INFO, logger="app.eval.rep_form.export"):
        summary = export_records([no_rule_rec, missing_rec, valid_rec], videos_root, out_dir, deps)

    assert summary == ExportSummary(written=1, skipped_no_rule=1, skipped_missing_video=1)
    loaded = load_sequence_dir(out_dir)
    assert list(loaded) == ["ok_01"]
    assert "miss_01" in caplog.text and "norule_01" in caplog.text
    assert str(tmp_path) not in caplog.text
