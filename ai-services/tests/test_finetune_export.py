"""Unit test cho `app.eval.finetune.yolo_export` (PFTN-01, PFTN-02, PFTN-03, PFTN-13)."""

import json
import zipfile
from pathlib import Path

import numpy as np
import pytest

from app.eval.finetune.yolo_export import ExportConfig, export_yolo
from app.eval.pose_accuracy.predictions import PredRecord, write_predictions
from app.eval.pose_data.errors import EvalConfigError, EvalContractError
from app.eval.pose_data.joints import COCO17_IDX, SW12, SW12_COUNT, flip_lr
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.records import GtRecord, write_jsonl
from app.eval.pose_data.registry import sha256_file
from tests.pose_accuracy_fixtures import make_gt, make_pred, pred_joints_from_gt, torso_100_gt_joints


def _write_fake_image(data_dir: Path, record: GtRecord) -> Path:
    img_path = data_dir / record.image_path
    img_path.parent.mkdir(parents=True, exist_ok=True)
    img_path.write_bytes(b"\xff\xd8\xff\xd9")
    return img_path


def _setup_penn_train(
    data_dir: Path,
    records: list[GtRecord],
    *,
    create_images: bool = True,
) -> Path:
    gt_path = dataset_dirs(data_dir, "penn_action").gt_file("train")
    write_jsonl(gt_path, records)
    if create_images:
        for record in records:
            _write_fake_image(data_dir, record)
    return gt_path


def _parse_simple_yaml(text: str) -> dict[str, str]:
    parsed: dict[str, str] = {}
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        key, sep, value = line.partition(":")
        assert sep == ":"
        parsed[key.strip()] = value.strip()
    return parsed


def _parse_yolo_line(line: str) -> tuple[int, list[float], list[tuple[float, float, int]]]:
    tokens = line.strip().split(" ")
    assert len(tokens) == 56
    cls_id = int(tokens[0])
    bbox = [float(tok) for tok in tokens[1:5]]
    kpts: list[tuple[float, float, int]] = []
    for idx in range(17):
        base = 5 + idx * 3
        kpts.append((float(tokens[base]), float(tokens[base + 1]), int(tokens[base + 2])))
    return cls_id, bbox, kpts


def _make_mixed_vis_joints() -> list[tuple[float, float, int]]:
    joints: list[tuple[float, float, int]] = []
    for idx in range(SW12_COUNT):
        vis = 2 if idx < 8 else (1 if idx < 10 else 0)
        if vis == 0:
            joints.append((0.0, 0.0, 0))
        else:
            joints.append((100.0 + idx * 20.0, 60.0 + idx * 15.0, vis))
    return joints


def _make_ten_train_videos() -> list[GtRecord]:
    records: list[GtRecord] = []
    for vid_num in range(1, 11):
        vid = f"{vid_num:04d}"
        for frame_idx in range(2):
            records.append(
                make_gt(torso_100_gt_joints(), video_id=vid, frame_idx=frame_idx, split="train")
            )
    return records


def _flipped_gt_tuples(gt_joints: list[tuple[float, float, int]]) -> list[tuple[float, float, int]]:
    arr = flip_lr(np.asarray(gt_joints, dtype=np.float64))
    return [(float(x), float(y), int(v)) for x, y, v in arr]


def _video_ids_in(split_dir: Path) -> set[str]:
    return {path.stem.split("_")[0] for path in split_dir.glob("*.jpg")}


@pytest.mark.tc("PFTN-01")
def test_export_yolo_label_full_joints_format_and_visibility(tmp_path: Path) -> None:
    """Bản ghi đủ khớp xuất đúng class 0, bbox chuẩn hoá 6 chữ số, mặt `0 0 0` và giữ nguyên `v`."""
    rec = make_gt(
        _make_mixed_vis_joints(),
        video_id="0001",
        frame_idx=0,
        width=400,
        height=200,
        bbox_xyxy=[40.0, 20.0, 240.0, 180.0],
        split="train",
    )
    _setup_penn_train(tmp_path, [rec])

    result = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0))

    label_text = (result.out_dir / "labels" / "train" / "0001_000000.txt").read_text(encoding="utf-8")
    tokens = label_text.strip().split(" ")
    assert tokens[:5] == ["0", "0.350000", "0.500000", "0.500000", "0.800000"]
    cls_id, _, kpts = _parse_yolo_line(label_text)
    assert cls_id == 0
    assert kpts[:5] == [(0.0, 0.0, 0)] * 5
    for sw_idx, (jx, jy, jv) in enumerate(rec.joints):
        expected = (0.0, 0.0, 0) if jv == 0 else (round(jx / 400, 6), round(jy / 200, 6), jv)
        assert kpts[COCO17_IDX[sw_idx]] == expected


@pytest.mark.tc("PFTN-01")
def test_export_yolo_missing_bbox_builds_padded_box_and_skips_empty_joints(tmp_path: Path) -> None:
    """Thiếu bbox → dựng từ khớp có `v > 0` nới 10%; không có khớp nào → bỏ khung (`skipped = 1`)."""
    no_bbox_joints = torso_100_gt_joints(
        {"left_ankle": (120.0, 200.0, 1), "right_ankle": (140.0, 200.0, 2)}
    )
    no_bbox_rec = make_gt(
        no_bbox_joints, video_id="0001", frame_idx=1, width=400, height=300, bbox_xyxy=None, split="train"
    )
    empty_rec = make_gt(
        [(0.0, 0.0, 0)] * SW12_COUNT,
        video_id="0001",
        frame_idx=3,
        width=400,
        height=200,
        bbox_xyxy=None,
        split="train",
    )
    _setup_penn_train(tmp_path, [no_bbox_rec, empty_rec])

    result = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0))

    assert result.manifest["skipped"] == 1
    assert result.manifest["n_images"] == {"train": 1, "val": 0}
    assert not (result.out_dir / "labels" / "train" / "0001_000003.txt").exists()
    assert not (result.out_dir / "images" / "train" / "0001_000003.jpg").exists()

    # Khớp x in [100, 160] (pad 6 -> [94, 166]), y in [100, 200] (pad 10 -> [90, 210]).
    _, no_bbox_vals, _ = _parse_yolo_line(
        (result.out_dir / "labels" / "train" / "0001_000001.txt").read_text(encoding="utf-8")
    )
    assert no_bbox_vals == pytest.approx([130.0 / 400, 150.0 / 300, 72.0 / 400, 120.0 / 300], abs=1e-6)


@pytest.mark.tc("PFTN-01")
def test_export_yolo_clamps_out_of_bounds_coords_and_bbox(tmp_path: Path) -> None:
    """Toạ độ khớp và bbox vượt biên ảnh được kẹp trong [0, 1] và giữ nguyên `v`."""
    oob_joints: list[tuple[float, float, int]] = [(0.0, 0.0, 0)] * SW12_COUNT
    oob_joints[0] = (-25.0, -10.0, 2)
    oob_joints[1] = (450.0, 250.0, 1)
    clamped_rec = make_gt(
        oob_joints,
        video_id="0001",
        frame_idx=2,
        width=400,
        height=200,
        bbox_xyxy=[-20.0, -10.0, 440.0, 230.0],
        split="train",
    )
    _setup_penn_train(tmp_path, [clamped_rec])

    result = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0))

    _, clamped_bbox, clamped_kpts = _parse_yolo_line(
        (result.out_dir / "labels" / "train" / "0001_000002.txt").read_text(encoding="utf-8")
    )
    assert clamped_bbox == [0.5, 0.5, 1.0, 1.0]
    assert clamped_kpts[COCO17_IDX[0]] == (0.0, 0.0, 2)
    assert clamped_kpts[COCO17_IDX[1]] == (1.0, 1.0, 1)


@pytest.mark.tc("PFTN-02")
def test_export_yolo_data_yaml_structure_without_path_or_pyyaml(tmp_path: Path) -> None:
    """`data.yaml` đúng `kpt_shape`, `flip_idx`, `names`, không có `path:`, đọc được bằng phân tích chuỗi."""
    rec = make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=0, split="train")
    _setup_penn_train(tmp_path, [rec])

    result = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0))

    parsed = _parse_simple_yaml(result.data_yaml.read_text(encoding="utf-8"))
    assert parsed == {
        "train": "images/train",
        "val": "images/val",
        "kpt_shape": "[17, 3]",
        "flip_idx": "[0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]",
        "names": "{0: person}",
    }


@pytest.mark.tc("PFTN-03")
def test_export_yolo_video_level_split_determinism_and_manifest(tmp_path: Path) -> None:
    """10 video train chia rời nhau theo video, lặp lại cùng seed ra y hệt, manifest khớp số đếm."""
    gt_path = _setup_penn_train(tmp_path, _make_ten_train_videos())
    out_a = tmp_path / "out_a"
    out_b = tmp_path / "out_b"

    res_a = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.2, seed=42, out_dir=out_a))
    res_b = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.2, seed=42, out_dir=out_b))

    train_a = _video_ids_in(out_a / "images" / "train")
    val_a = _video_ids_in(out_a / "images" / "val")
    assert train_a.isdisjoint(val_a)
    assert (len(train_a), len(val_a)) == (8, 2)
    assert train_a == _video_ids_in(out_b / "images" / "train")
    assert val_a == _video_ids_in(out_b / "images" / "val")
    assert res_a.zip_path is None
    assert res_b.manifest == res_a.manifest

    expected_manifest = {
        "schema": "sw-yolo-export/v1",
        "source_gt_sha256": sha256_file(gt_path),
        "n_videos": {"train": 8, "val": 2},
        "n_images": {"train": 16, "val": 4},
        "skipped": 0,
        "stride": 1,
        "val_frac": 0.2,
        "seed": 42,
        "fitness_only": True,
        "lr_aligned": False,
        "lr_flipped": 0,
        "align_predictions_sha256": None,
    }
    assert json.loads(res_a.manifest_path.read_text(encoding="utf-8")) == expected_manifest


@pytest.mark.tc("PFTN-03")
def test_export_yolo_rejects_test_split_without_writing_files(tmp_path: Path) -> None:
    """Gặp bất kỳ bản ghi `split != 'train'` (kể cả ngoài `FITNESS_ACTIONS`) → `EvalContractError`, không ghi file."""
    train_rec = make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=0, split="train")
    test_rec = make_gt(
        torso_100_gt_joints(), video_id="0002", frame_idx=0, action="baseball_swing", split="test"
    )
    _setup_penn_train(tmp_path, [train_rec, test_rec])
    out_dir = tmp_path / "yolo" / "penn_fitness"

    with pytest.raises(EvalContractError) as exc_info:
        export_yolo(ExportConfig(data_dir=tmp_path, out_dir=out_dir, make_zip=True))

    assert "records[1].split" in exc_info.value.path
    assert not out_dir.exists()
    assert not (out_dir.parent / "penn_fitness.zip").exists()


@pytest.mark.tc("PFTN-13")
def test_export_yolo_lr_alignment_flips_only_inverted_frame(tmp_path: Path) -> None:
    """Khung 1 GT lật so với dự đoán bị lật lại; khung 2 khớp và khung 3 thiếu dự đoán giữ nguyên."""
    gt_joints = torso_100_gt_joints()
    flipped_gt = _flipped_gt_tuples(gt_joints)
    rec_1 = make_gt(flipped_gt, video_id="0001", frame_idx=0, width=640, height=480, split="train")
    rec_2 = make_gt(gt_joints, video_id="0001", frame_idx=1, width=640, height=480, split="train")
    rec_3 = make_gt(flipped_gt, video_id="0001", frame_idx=2, width=640, height=480, split="train")
    _setup_penn_train(tmp_path, [rec_1, rec_2, rec_3])

    pred_1: PredRecord = make_pred(rec_1, pred_joints_from_gt(gt_joints))
    pred_2: PredRecord = make_pred(rec_2, pred_joints_from_gt(gt_joints))
    pred_path = tmp_path / "runs" / "pred-yolo-clean-full_frame.jsonl"
    write_predictions(pred_path, [pred_1, pred_2])

    result = export_yolo(
        ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0, align_lr_predictions=pred_path)
    )

    assert result.manifest["lr_aligned"] is True
    assert result.manifest["lr_flipped"] == 1
    assert result.manifest["align_predictions_sha256"] == sha256_file(pred_path)

    ls_coco = COCO17_IDX[SW12.index("left_shoulder")]
    rs_coco = COCO17_IDX[SW12.index("right_shoulder")]
    labels_dir = result.out_dir / "labels" / "train"
    _, _, kpts_1 = _parse_yolo_line((labels_dir / "0001_000000.txt").read_text(encoding="utf-8"))
    _, _, kpts_2 = _parse_yolo_line((labels_dir / "0001_000001.txt").read_text(encoding="utf-8"))
    _, _, kpts_3 = _parse_yolo_line((labels_dir / "0001_000002.txt").read_text(encoding="utf-8"))

    assert (kpts_1[ls_coco][0], kpts_1[rs_coco][0]) == pytest.approx((100.0 / 640, 160.0 / 640), abs=1e-6)
    assert kpts_2[ls_coco][0] == pytest.approx(100.0 / 640, abs=1e-6)
    assert (kpts_3[ls_coco][0], kpts_3[rs_coco][0]) == pytest.approx((160.0 / 640, 100.0 / 640), abs=1e-6)


@pytest.mark.tc("PFTN-13")
def test_export_yolo_without_align_predictions_keeps_original_orientation(tmp_path: Path) -> None:
    """Không truyền file dự đoán → không lật khung nào, `lr_aligned=False`, `align_predictions_sha256=None`."""
    flipped_gt = _flipped_gt_tuples(torso_100_gt_joints())
    rec = make_gt(flipped_gt, video_id="0001", frame_idx=0, width=640, height=480, split="train")
    _setup_penn_train(tmp_path, [rec])

    result = export_yolo(ExportConfig(data_dir=tmp_path, val_frac=0.0, seed=0))

    assert result.manifest["lr_aligned"] is False
    assert result.manifest["lr_flipped"] == 0
    assert result.manifest["align_predictions_sha256"] is None
    ls_coco = COCO17_IDX[SW12.index("left_shoulder")]
    _, _, kpts = _parse_yolo_line(
        (result.out_dir / "labels" / "train" / "0001_000000.txt").read_text(encoding="utf-8")
    )
    assert kpts[ls_coco][0] == pytest.approx(160.0 / 640, abs=1e-6)


def test_export_yolo_make_zip_fitness_filter_and_stride(tmp_path: Path) -> None:
    """Kiểm nén `penn_fitness.zip` với đường dẫn POSIX sắp thứ tự, lọc `FITNESS_ACTIONS` và `stride`."""
    records = [
        make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=0, action="squat", split="train"),
        make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=1, action="squat", split="train"),
        make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=2, action="squat", split="train"),
        make_gt(
            torso_100_gt_joints(), video_id="0002", frame_idx=0, action="baseball_swing", split="train"
        ),
    ]
    _setup_penn_train(tmp_path, records)

    result = export_yolo(
        ExportConfig(data_dir=tmp_path, fitness_only=True, stride=2, val_frac=0.0, make_zip=True)
    )

    assert result.manifest["n_images"] == {"train": 2, "val": 0}
    assert result.manifest["n_videos"] == {"train": 1, "val": 0}
    assert result.zip_path == result.out_dir.parent / "penn_fitness.zip"
    assert result.zip_path.is_file()
    with zipfile.ZipFile(result.zip_path, "r") as zf:
        names = zf.namelist()
    assert names == sorted(names)
    expected_entries = {
        "data.yaml",
        "dataset-manifest.json",
        "images/train/0001_000000.jpg",
        "images/train/0001_000002.jpg",
        "labels/train/0001_000000.txt",
        "labels/train/0001_000002.txt",
    }
    assert set(names) == expected_entries


def test_export_yolo_missing_inputs_raise_config_error(tmp_path: Path) -> None:
    """Thiếu file GT, thiếu file dự đoán căn trái/phải, hoặc thiếu ảnh nguồn đều báo `EvalConfigError`."""
    with pytest.raises(EvalConfigError):
        export_yolo(ExportConfig(data_dir=tmp_path))

    rec = make_gt(torso_100_gt_joints(), video_id="0001", frame_idx=0, split="train")
    _setup_penn_train(tmp_path, [rec], create_images=False)

    with pytest.raises(EvalConfigError):
        export_yolo(
            ExportConfig(data_dir=tmp_path, align_lr_predictions=tmp_path / "missing.jsonl")
        )

    with pytest.raises(EvalConfigError):
        export_yolo(ExportConfig(data_dir=tmp_path))
    assert not (tmp_path / "yolo" / "penn_fitness").exists()
