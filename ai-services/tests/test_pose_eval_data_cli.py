"""Unit và integration test cho CLI `app.eval.pose_data`, thống kê GT và lazy import (PEDA-13)."""

import hashlib
import json
import runpy
import sys
import urllib.request
from pathlib import Path
from typing import Any

import pytest
from PIL import Image

import app.eval.pose_data as pose_data_pkg
from app.eval.pose_data import cli
from app.eval.pose_data.errors import EvalDependencyError
from app.eval.pose_data.joints import SW12
from app.eval.pose_data.paths import DATA_DIR_ENV, REPO_ROOT
from app.eval.pose_data.records import GtRecord, parse_gt_record, read_jsonl
from app.eval.pose_data.registry import DatasetEntry, DatasetFile
from app.eval.pose_data.stats import compute_gt_stats
from tests.pose_eval_fixtures import make_coco_mini, make_gt_record, make_penn_mat, write_zip
from tests.test_eval_utils import _top_level_imports

FORBIDDEN_TOP_LEVEL_IMPORTS = frozenset({
    "scipy",
    "cv2",
    "ultralytics",
    "torch",
    "mediapipe",
    "matplotlib",
})


@pytest.fixture(autouse=True)
def _block_network_and_clear_env(monkeypatch: pytest.MonkeyPatch) -> list[str]:
    calls: list[str] = []

    def _forbid_urlopen(*args: Any, **kwargs: Any) -> Any:
        calls.append(str(args[0]) if args else "")
        raise RuntimeError("network disabled in tests")

    monkeypatch.setattr(urllib.request, "urlopen", _forbid_urlopen)
    monkeypatch.delenv(DATA_DIR_ENV, raising=False)
    return calls


def _prepare_penn_fixture(data_dir: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    labels_dir = data_dir / "extracted" / "penn_action" / "Penn_Action" / "labels"
    labels_dir.mkdir(parents=True, exist_ok=True)
    for stem in ("0001", "0002", "0003"):
        (labels_dir / f"{stem}.mat").write_bytes(b"")

    frame_dir = data_dir / "extracted" / "penn_action" / "Penn_Action" / "frames" / "0001"
    frame_dir.mkdir(parents=True, exist_ok=True)
    Image.new("RGB", (480, 270)).save(frame_dir / "000001.jpg")

    mats: dict[str, dict[str, Any]] = {
        "0001": make_penn_mat(nframes=3, action="squat", pose="left", train=1),
        "0002": make_penn_mat(nframes=2, action="squat", pose="left", train=-1),
        "0003": make_penn_mat(nframes=2, action="tennis_serve", pose="left", train=1),
    }
    monkeypatch.setattr(cli, "load_penn_mat", lambda path: mats[path.stem])


def _prepare_coco_fixture(data_dir: Path) -> None:
    ann_path = (
        data_dir / "extracted" / "coco_val2017" / "annotations" / "person_keypoints_val2017.json"
    )
    ann_path.parent.mkdir(parents=True, exist_ok=True)
    ann_path.write_text(json.dumps(make_coco_mini()), encoding="utf-8")


def _make_demo_entry(dataset_id: str, files: tuple[DatasetFile, ...]) -> DatasetEntry:
    return DatasetEntry(
        id=dataset_id,
        title=f"Demo {dataset_id}",
        homepage="https://example.org",
        license="Research",
        citation="Author 2026",
        access="direct",
        accessed="2026-12-11",
        files=files,
    )


def _record_with_vis(
    sample_id: str,
    vis_list: list[int],
    *,
    view: str | None = "side",
    action: str = "squat",
) -> GtRecord:
    base = make_gt_record().to_json_dict()
    base["sample_id"] = sample_id
    base["view"] = view
    base["action"] = action
    base["joints"] = [[0.0, 0.0, 0] if v == 0 else [10.0, 20.0, v] for v in vis_list]
    return parse_gt_record(base)


# --- convert-penn, convert-coco, stats -----------------------------------------------------------------------


@pytest.mark.tc("PEDA-13")
def test_convert_penn_full_writes_split_jsonl_and_uses_image_header(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    _block_network_and_clear_env: list[str],
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    _prepare_penn_fixture(data_dir, monkeypatch)

    assert cli.main(["convert-penn", "--data-dir", str(data_dir)]) == 0
    assert capsys.readouterr().out == "penn_action\ttrain\t2\t5\npenn_action\ttest\t1\t2\n"

    train_recs = read_jsonl(data_dir / "gt" / "penn_action" / "train.jsonl", parse_gt_record)
    test_recs = read_jsonl(data_dir / "gt" / "penn_action" / "test.jsonl", parse_gt_record)
    assert (len(train_recs), len(test_recs)) == (5, 2)
    assert (train_recs[0].sample_id, train_recs[0].width) == ("penn:0001:000000", 480)
    assert train_recs[0].image_path == "extracted/penn_action/Penn_Action/frames/0001/000001.jpg"
    assert (test_recs[0].sample_id, test_recs[0].width) == ("penn:0002:000000", 481)
    assert _block_network_and_clear_env == []


@pytest.mark.tc("PEDA-13")
def test_convert_penn_fitness_only_excludes_non_fitness_actions(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    _prepare_penn_fixture(data_dir, monkeypatch)

    assert cli.main(["convert-penn", "--fitness-only", "--data-dir", str(data_dir)]) == 0
    assert capsys.readouterr().out == "penn_action\ttrain\t1\t3\npenn_action\ttest\t1\t2\n"
    train_recs = read_jsonl(data_dir / "gt" / "penn_action" / "train.jsonl", parse_gt_record)
    assert [r.video_id for r in train_recs] == ["0001", "0001", "0001"]


@pytest.mark.tc("PEDA-13")
def test_convert_penn_corrupt_image_falls_back_to_mat_dimensions(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    _prepare_penn_fixture(data_dir, monkeypatch)
    bad_frame = (
        data_dir / "extracted" / "penn_action" / "Penn_Action" / "frames" / "0002" / "000001.jpg"
    )
    bad_frame.parent.mkdir(parents=True, exist_ok=True)
    bad_frame.write_bytes(b"not-a-jpeg")

    assert cli.main(["convert-penn", "--data-dir", str(data_dir)]) == 0
    test_recs = read_jsonl(data_dir / "gt" / "penn_action" / "test.jsonl", parse_gt_record)
    assert test_recs[0].width == 481


@pytest.mark.tc("PEDA-13")
def test_convert_coco_writes_val_jsonl_and_stdout(
    tmp_path: Path,
    capsys: pytest.CaptureFixture[str],
    _block_network_and_clear_env: list[str],
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    _prepare_coco_fixture(data_dir)

    assert cli.main(["convert-coco", "--data-dir", str(data_dir)]) == 0
    assert capsys.readouterr().out == "coco_val2017\tval\t1\t1\n"
    coco_recs = read_jsonl(data_dir / "gt" / "coco_val2017" / "val.jsonl", parse_gt_record)
    assert [r.sample_id for r in coco_recs] == ["coco:200:7"]
    assert _block_network_and_clear_env == []


@pytest.mark.tc("PEDA-13")
def test_stats_after_penn_and_coco_writes_expected_summary(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    _block_network_and_clear_env: list[str],
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    _prepare_penn_fixture(data_dir, monkeypatch)
    _prepare_coco_fixture(data_dir)

    assert cli.main(["convert-penn", "--data-dir", str(data_dir)]) == 0
    assert cli.main(["convert-coco", "--data-dir", str(data_dir)]) == 0
    capsys.readouterr()

    assert cli.main(["stats", "--data-dir", str(data_dir)]) == 0
    stats_path = data_dir / "gt" / "stats.json"
    assert capsys.readouterr().out == f"stats\t8\t{stats_path}\n"

    stats = json.loads(stats_path.read_text(encoding="utf-8"))
    assert stats["records"] == 8
    assert stats["counts"] == [
        {"dataset": "coco_val2017", "split": "val", "action": "coco_person", "view": None, "records": 1},
        {"dataset": "penn_action", "split": "test", "action": "squat", "view": "side", "records": 2},
        {"dataset": "penn_action", "split": "train", "action": "squat", "view": "side", "records": 3},
        {"dataset": "penn_action", "split": "train", "action": "tennis_serve", "view": "side", "records": 2},
    ]
    coco_joints = stats["visible_ratio"][0]["joints"]
    penn_train_joints = stats["visible_ratio"][2]["joints"]
    assert list(coco_joints.keys()) == list(SW12)
    assert (coco_joints["left_shoulder"], coco_joints["right_knee"], coco_joints["right_ankle"]) == (
        1.0,
        0.0,
        0.0,
    )
    assert (penn_train_joints["left_shoulder"], _block_network_and_clear_env) == (1.0, [])


@pytest.mark.tc("PEDA-13")
def test_compute_gt_stats_handles_empty_null_view_and_half_up_rounding() -> None:
    assert compute_gt_stats([]) == {"records": 0, "counts": [], "visible_ratio": []}

    records = [
        _record_with_vis("p:1", [2] + [0] * 11, view=None, action="squat"),
        _record_with_vis("p:2", [1] + [2] * 11, view="front", action="squat"),
        _record_with_vis("p:3", [0] + [2] * 11, view="front", action="squat"),
    ]
    result = compute_gt_stats(records)
    assert result["records"] == 3
    assert result["counts"] == [
        {"dataset": "penn_action", "split": "train", "action": "squat", "view": None, "records": 1},
        {"dataset": "penn_action", "split": "train", "action": "squat", "view": "front", "records": 2},
    ]
    joints = result["visible_ratio"][0]["joints"]
    assert list(joints.keys()) == list(SW12)
    assert joints["left_shoulder"] == 0.3333
    assert joints["right_shoulder"] == 0.6667


# --- --data-dir và mã lỗi cấu hình / phụ thuộc / contract ----------------------------------------------------


@pytest.mark.tc("PEDA-13")
@pytest.mark.parametrize(
    "argv",
    [
        ["verify"],
        ["extract", "--dataset", "penn_action"],
        ["convert-penn"],
        ["convert-coco"],
        ["stats"],
    ],
)
def test_cli_data_dir_inside_repo_returns_exit_2(argv: list[str]) -> None:
    code = cli.main([*argv, "--data-dir", str(REPO_ROOT / "ai-services")])
    assert code == 2


@pytest.mark.tc("PEDA-13")
def test_cli_missing_data_dir_and_env_returns_exit_2() -> None:
    assert cli.main(["stats"]) == 2


@pytest.mark.tc("PEDA-13")
def test_cli_error_cases_return_expected_exit_codes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    assert cli.main(["convert-penn", "--data-dir", str(data_dir)]) == 2
    assert cli.main(["convert-coco", "--data-dir", str(data_dir)]) == 2
    assert cli.main(["stats", "--data-dir", str(data_dir)]) == 2

    labels_dir = data_dir / "extracted" / "penn_action" / "Penn_Action" / "labels"
    labels_dir.mkdir(parents=True)
    (labels_dir / "0001.mat").write_bytes(b"")
    monkeypatch.setattr(
        cli, "load_penn_mat", lambda _p: (_ for _ in ()).throw(EvalDependencyError("thiếu scipy"))
    )
    assert cli.main(["convert-penn", "--data-dir", str(data_dir)]) == 2

    coco_path = (
        data_dir / "extracted" / "coco_val2017" / "annotations" / "person_keypoints_val2017.json"
    )
    coco_path.parent.mkdir(parents=True)
    coco_path.write_text("{broken json", encoding="utf-8")
    assert cli.main(["convert-coco", "--data-dir", str(data_dir)]) == 1


# --- verify --------------------------------------------------------------------------------------------------


@pytest.mark.tc("PEDA-13")
def test_verify_reports_missing_ok_unknown_and_rejects_unknown_dataset(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()

    assert cli.main(["verify", "--data-dir", str(data_dir)]) == 1
    out = capsys.readouterr().out
    assert out.startswith("dataset\tfile\tstatus\tsha256\n")
    assert "penn_action\tPenn_Action.tar.gz\tmissing\t-\n" in out

    assert cli.main(["verify", "--dataset", "khong_co", "--data-dir", str(data_dir)]) == 2

    raw_demo = data_dir / "raw" / "demo"
    raw_demo.mkdir(parents=True)
    (raw_demo / "ok.bin").write_bytes(b"alpha")
    (raw_demo / "unk.bin").write_bytes(b"beta")
    ok_sha = hashlib.sha256(b"alpha").hexdigest()
    unk_sha = hashlib.sha256(b"beta").hexdigest()
    fake_entries = {
        "demo": _make_demo_entry(
            "demo",
            (
                DatasetFile("ok.bin", None, ok_sha, 5),
                DatasetFile("unk.bin", None, None, 4),
            ),
        ),
        "empty_ds": _make_demo_entry("empty_ds", ()),
    }
    monkeypatch.setattr(cli, "load_manifest", lambda: fake_entries)

    assert cli.main(["verify", "--data-dir", str(data_dir)]) == 0
    lines = capsys.readouterr().out.splitlines()
    assert lines == [
        "dataset\tfile\tstatus\tsha256",
        f"demo\tok.bin\tok\t{ok_sha}",
        f"demo\tunk.bin\tunknown\t{unk_sha}",
    ]


# --- extract -------------------------------------------------------------------------------------------------


@pytest.mark.tc("PEDA-13")
def test_extract_multiple_archives_succeeds_and_cleans_staging(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    data_dir = tmp_path / "data"
    raw_demo = data_dir / "raw" / "demo"
    raw_demo.mkdir(parents=True)
    write_zip(raw_demo / "a.zip", {"val2017/x.jpg": b"img"})
    write_zip(raw_demo / "b.zip", {"annotations/y.json": b"{}"})
    monkeypatch.setattr(cli, "load_manifest", lambda: {"demo": _make_demo_entry("demo", ())})

    assert cli.main(["extract", "--dataset", "demo", "--data-dir", str(data_dir)]) == 0
    assert (data_dir / "extracted" / "demo" / "val2017" / "x.jpg").read_bytes() == b"img"
    assert (data_dir / "extracted" / "demo" / "annotations" / "y.json").read_bytes() == b"{}"
    assert list((data_dir / "extracted").glob(".staging-*")) == []
    assert capsys.readouterr().out == "demo\ta.zip\t1 file\ndemo\tb.zip\t1 file\n"


@pytest.mark.tc("PEDA-13")
def test_extract_malicious_archive_leaves_dest_untouched_and_returns_1(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    raw_demo = data_dir / "raw" / "demo"
    raw_demo.mkdir(parents=True)
    write_zip(raw_demo / "a.zip", {"ok/file.txt": b"safe"})
    write_zip(raw_demo / "b.zip", {"../evil": b"bad"})
    monkeypatch.setattr(cli, "load_manifest", lambda: {"demo": _make_demo_entry("demo", ())})

    assert cli.main(["extract", "--dataset", "demo", "--data-dir", str(data_dir)]) == 1
    assert not (data_dir / "extracted" / "demo").exists()
    assert list((data_dir / "extracted").glob(".staging-*")) == []


@pytest.mark.tc("PEDA-13")
def test_extract_rejects_collision_nonempty_dest_no_archives_and_unknown_dataset(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    data_dir = tmp_path / "data"
    data_dir.mkdir()
    monkeypatch.setattr(cli, "load_manifest", lambda: {"demo": _make_demo_entry("demo", ())})

    assert cli.main(["extract", "--dataset", "khong_co", "--data-dir", str(data_dir)]) == 2
    assert cli.main(["extract", "--dataset", "demo", "--data-dir", str(data_dir)]) == 2

    raw_demo = data_dir / "raw" / "demo"
    raw_demo.mkdir(parents=True)
    write_zip(raw_demo / "a.zip", {"shared/a.txt": b"1"})
    write_zip(raw_demo / "b.zip", {"shared/b.txt": b"2"})
    assert cli.main(["extract", "--dataset", "demo", "--data-dir", str(data_dir)]) == 2
    assert not (data_dir / "extracted" / "demo").exists()

    (raw_demo / "b.zip").unlink()
    non_empty = data_dir / "extracted" / "demo"
    non_empty.mkdir(parents=True)
    (non_empty / "keep.txt").write_bytes(b"stay")
    assert cli.main(["extract", "--dataset", "demo", "--data-dir", str(data_dir)]) == 2


# --- Quét AST lazy import và __main__ ------------------------------------------------------------------------


@pytest.mark.tc("PEDA-13")
def test_pose_data_package_never_imports_forbidden_ml_libs_at_top_level() -> None:
    pkg_dir = Path(pose_data_pkg.__file__).parent
    files = sorted(pkg_dir.glob("*.py"))
    names = {path.name for path in files}
    assert {"cli.py", "penn.py", "stats.py", "__main__.py"}.issubset(names)

    offenders = {
        path.name: [mod for mod in _top_level_imports(path) if mod in FORBIDDEN_TOP_LEVEL_IMPORTS]
        for path in files
    }
    assert {name: mods for name, mods in offenders.items() if mods} == {}


@pytest.mark.tc("PEDA-13")
def test_module_entrypoint_exits_with_cli_return_code(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        sys,
        "argv",
        ["app.eval.pose_data", "stats", "--data-dir", str(REPO_ROOT / "ai-services")],
    )
    with pytest.raises(SystemExit) as exc_info:
        runpy.run_module("app.eval.pose_data", run_name="__main__")
    assert exc_info.value.code == 2
