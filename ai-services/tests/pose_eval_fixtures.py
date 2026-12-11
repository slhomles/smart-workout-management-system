"""Fixture tổng hợp dùng chung cho test package `app.eval.pose_data`."""

import io
import stat
import tarfile
import zipfile
from collections.abc import Iterable
from pathlib import Path
from typing import Any, Literal

import numpy as np

from app.eval.pose_data.records import GT_SCHEMA, GtRecord, parse_gt_record

PENN_HEAD_SENTINEL = (123.45, 234.56)
PENN_DEFAULT_HEIGHT = 270
PENN_DEFAULT_WIDTH = 481
PENN_JOINTS_COUNT = 13


def make_penn_mat(
    nframes: int = 3,
    *,
    action: str = "squat",
    pose: str = "left",
    train: int = -1,
) -> dict[str, Any]:
    """Tạo dict giả giống kết quả `scipy.io.loadmat(..., squeeze_me=True)` (spec §6 ý 1)."""
    frames = np.arange(nframes, dtype=np.float64)[:, None]
    joints = np.arange(PENN_JOINTS_COUNT, dtype=np.float64)[None, :]
    x = 60.0 + joints * 20.0 + frames * 2.0
    y = 40.0 + joints * 15.0 + frames * 1.5
    x[:, 0] = PENN_HEAD_SENTINEL[0]
    y[:, 0] = PENN_HEAD_SENTINEL[1]
    visibility = np.ones((nframes, PENN_JOINTS_COUNT), dtype=np.uint8)
    bbox = np.column_stack([50.0 + frames[:, 0], np.full(nframes, 30.0), 350.0 + frames[:, 0], np.full(nframes, 250.0)])

    # Với 1 khung, `loadmat(..., squeeze_me=True)` nén mảng 2D xuống 1D (spec §6 ý 1).
    if nframes == 1:
        x, y, visibility, bbox = x[0], y[0], visibility[0], bbox[0]

    return {
        "action": action,
        "pose": pose,
        "x": x,
        "y": y,
        "visibility": visibility,
        "train": train,
        "bbox": bbox,
        "dimensions": np.array([PENN_DEFAULT_HEIGHT, PENN_DEFAULT_WIDTH, nframes], dtype=np.uint16),
        "nframes": nframes,
    }


def make_coco_keypoints(labeled_sw12: int, *, include_face: bool = True) -> list[float | int]:
    """Tạo mảng 51 phần tử COCO-17: 5 điểm mặt + 12 điểm thân với `labeled_sw12` điểm có `v > 0`."""
    coords: list[float | int] = []
    for face_idx in range(5):
        if include_face:
            coords.extend([10.0 + face_idx, 12.0 + face_idx, 2])
        else:
            coords.extend([0.0, 0.0, 0])
    for body_idx in range(12):
        kp_idx = body_idx + 5
        if body_idx < labeled_sw12:
            vis = 1 if body_idx == labeled_sw12 - 1 else 2
            coords.extend([100.0 + kp_idx * 10.0, 200.0 + kp_idx * 5.0, vis])
        else:
            # Cố ý đặt toạ độ khác 0 khi v = 0 để kiểm adapter ép x = y = 0.
            coords.extend([77.0, 88.0, 0])
    return coords


def _coco_person_ann(
    ann_id: int,
    image_id: int,
    bbox: list[float],
    keypoints: list[float | int],
) -> dict[str, Any]:
    return {
        "id": ann_id,
        "image_id": image_id,
        "category_id": 1,
        "iscrowd": 0,
        "bbox": bbox,
        "keypoints": keypoints,
    }


def make_coco_mini() -> dict[str, Any]:
    """Tạo COCO mini có 2 ảnh và đủ các ca lọc của PEDA-07; chỉ duy nhất annotation id=7 hợp lệ."""
    images = [
        {"id": 100, "file_name": "000000000100.jpg", "width": 640, "height": 480},
        {"id": 200, "file_name": "000000000200.jpg", "width": 800, "height": 600},
    ]
    crowd = _coco_person_ann(2, 100, [10.0, 10.0, 200.0, 200.0], make_coco_keypoints(12))
    crowd["iscrowd"] = 1
    annotations: list[dict[str, Any]] = [
        {"id": 1, "image_id": 100, "category_id": 2, "iscrowd": 0, "bbox": [10, 10, 200, 200]},
        crowd,
        _coco_person_ann(3, 100, [10.0, 10.0, 200.0, 200.0], [0] * 51),
        _coco_person_ann(4, 100, [20.0, 30.0, 50.0, 50.0], make_coco_keypoints(12)),
        _coco_person_ann(5, 100, [10.0, 20.0, 150.0, 200.0], make_coco_keypoints(6)),
        _coco_person_ann(6, 200, [10.0, 20.0, 150.0, 200.0], make_coco_keypoints(7)),
        _coco_person_ann(7, 200, [40.5, 50.0, 120.0, 180.0], make_coco_keypoints(10)),
    ]
    return {"images": images, "annotations": annotations}


def _coco_gt_fields(frame_idx: int | None) -> dict[str, Any]:
    return {
        "sample_id": f"coco:200:{0 if frame_idx is None else frame_idx}",
        "image_path": "extracted/coco_val2017/val2017/000000000200.jpg",
        "action": "coco_person",
        "exercise_slug": None,
        "view": None,
    }


def _penn_gt_fields(video_id: str | None, frame_idx: int | None) -> dict[str, Any]:
    vid = "0000" if video_id is None else video_id
    idx = 0 if frame_idx is None else frame_idx
    return {
        "sample_id": f"penn:{vid}:{idx:06d}",
        "image_path": f"extracted/penn_action/Penn_Action/frames/{vid}/{idx + 1:06d}.jpg",
        "action": "squat",
        "exercise_slug": "barbell-back-squat",
        "view": "side",
    }


def make_gt_record(
    video_id: str | None = "0001",
    frame_idx: int | None = 0,
    *,
    dataset: str = "penn_action",
    split: str = "train",
) -> GtRecord:
    """Dựng `GtRecord` hợp lệ qua `parse_gt_record` để phục vụ test lấy mẫu và chia tập."""
    specific = (
        _coco_gt_fields(frame_idx)
        if dataset == "coco_val2017"
        else _penn_gt_fields(video_id, frame_idx)
    )
    payload: dict[str, Any] = {
        "schema": GT_SCHEMA,
        "dataset": dataset,
        "video_id": video_id,
        "frame_idx": frame_idx,
        "t_ms": None if frame_idx is None else frame_idx * 33,
        "width": 480,
        "height": 270,
        "joints": [[float(10 + idx * 5), float(20 + idx * 5), 2] for idx in range(12)],
        "bbox_xyxy": [10.0, 20.0, 200.0, 220.0],
        "split": split,
        "subject_id": None,
        **specific,
    }
    return parse_gt_record(payload)


def make_tar_special(name: str, member_type: bytes, linkname: str = "") -> tarfile.TarInfo:
    """Tạo `TarInfo` đặc biệt (symlink, hardlink, thiết bị, FIFO) cho test giải nén an toàn."""
    info = tarfile.TarInfo(name=name)
    info.type = member_type
    info.linkname = linkname
    return info


def write_tar(
    path: Path,
    files: dict[str, bytes],
    extra_members: Iterable[tarfile.TarInfo] = (),
) -> Path:
    """Ghi archive `.tar.gz`/`.tgz`/`.tar` tổng hợp kèm danh sách `TarInfo` đặc biệt nếu cần."""
    mode: Literal["w:gz", "w"] = "w:gz" if path.name.lower().endswith((".tar.gz", ".tgz")) else "w"
    with tarfile.open(path, mode) as handle:
        for name, data in files.items():
            info = tarfile.TarInfo(name=name)
            info.size = len(data)
            handle.addfile(info, io.BytesIO(data))
        for member in extra_members:
            handle.addfile(member)
    return path


def write_zip(
    path: Path,
    files: dict[str, bytes],
    symlinks: dict[str, str] | None = None,
) -> Path:
    """Ghi archive `.zip` tổng hợp, có thể chèn phần tử symlink POSIX qua `external_attr`."""
    with zipfile.ZipFile(path, "w") as handle:
        for name, data in files.items():
            handle.writestr(name, data)
        for link_name, target in (symlinks or {}).items():
            info = zipfile.ZipInfo(link_name)
            info.external_attr = (stat.S_IFLNK | 0o777) << 16
            handle.writestr(info, target.encode("utf-8"))
    return path
