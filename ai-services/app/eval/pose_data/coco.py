"""Adapter chuyển `person_keypoints_val2017.json` của COCO sang bản ghi GT `sw-gt/v1` (spec §2.6)."""

from collections.abc import Mapping
from typing import Any

from app.eval.pose_data.checks import (
    expect_finite_number,
    expect_int,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail
from app.eval.pose_data.joints import COCO17_IDX
from app.eval.pose_data.records import GT_SCHEMA, VALID_VISIBILITIES, GtRecord, parse_gt_record

COCO_PERSON_CATEGORY_ID = 1
COCO_MIN_AREA = 96 * 96
COCO_MIN_LABELED_JOINTS = 8
COCO_KEYPOINT_COUNT = 17
COCO_KEYPOINT_VALUES = COCO_KEYPOINT_COUNT * 3

_ImageMeta = tuple[str, int, int]


def _index_images(raw_images: list[object]) -> dict[int, _ImageMeta]:
    index: dict[int, _ImageMeta] = {}
    for idx, item in enumerate(raw_images):
        path = f"images[{idx}]"
        img = expect_object(item, path)
        img_id = expect_int(require_key(img, "id", f"{path}.id"), f"{path}.id")
        file_name = expect_str(
            require_key(img, "file_name", f"{path}.file_name"), f"{path}.file_name"
        )
        width = expect_int(require_key(img, "width", f"{path}.width"), f"{path}.width", min_value=1)
        height = expect_int(
            require_key(img, "height", f"{path}.height"), f"{path}.height", min_value=1
        )
        index[img_id] = (file_name, width, height)
    return index


def _parse_coco_bbox(raw_bbox: object, path: str) -> tuple[float, float, float, float]:
    coords = expect_list(raw_bbox, path, length=4)
    bx = expect_finite_number(coords[0], f"{path}[0]")
    by = expect_finite_number(coords[1], f"{path}[1]")
    bw = expect_finite_number(coords[2], f"{path}[2]")
    bh = expect_finite_number(coords[3], f"{path}[3]")
    return bx, by, bw, bh


def _parse_coco_joints(raw_kp: object, path: str) -> tuple[list[list[float | int]], int]:
    values = expect_list(raw_kp, path, length=COCO_KEYPOINT_VALUES)
    joints: list[list[float | int]] = []
    labeled_count = 0
    for kp_idx in COCO17_IDX:
        base = kp_idx * 3
        x = expect_finite_number(values[base], f"{path}[{base}]")
        y = expect_finite_number(values[base + 1], f"{path}[{base + 1}]")
        v = expect_int(values[base + 2], f"{path}[{base + 2}]")
        if v not in VALID_VISIBILITIES:
            fail(f"{path}[{base + 2}]", "phải thuộc {0, 1, 2}")
        if v == 0:
            joints.append([0.0, 0.0, 0])
        else:
            joints.append([x, y, v])
            labeled_count += 1
    return joints, labeled_count


def _build_coco_record(
    ids: tuple[int, int],
    image_meta: _ImageMeta,
    joints: list[list[float | int]],
    bbox_xyxy: list[float],
) -> GtRecord:
    image_id, ann_id = ids
    file_name, width, height = image_meta
    payload: dict[str, Any] = {
        "schema": GT_SCHEMA,
        "dataset": "coco_val2017",
        "sample_id": f"coco:{image_id}:{ann_id}",
        "video_id": None,
        "frame_idx": None,
        "t_ms": None,
        "image_path": f"extracted/coco_val2017/val2017/{file_name}",
        "width": width,
        "height": height,
        "joints": joints,
        "bbox_xyxy": bbox_xyxy,
        "action": "coco_person",
        "exercise_slug": None,
        "view": None,
        "split": "val",
        "subject_id": None,
    }
    return parse_gt_record(payload)


def _convert_annotation(
    item: object, idx: int, image_index: dict[int, _ImageMeta]
) -> GtRecord | None:
    path = f"annotations[{idx}]"
    ann = expect_object(item, path)
    category_id = expect_int(
        require_key(ann, "category_id", f"{path}.category_id"), f"{path}.category_id"
    )
    iscrowd = expect_int(require_key(ann, "iscrowd", f"{path}.iscrowd"), f"{path}.iscrowd")
    # Lọc không phải người hoặc crowd trước vì các annotation đó không đảm bảo đủ keypoints.
    if category_id != COCO_PERSON_CATEGORY_ID or iscrowd != 0:
        return None
    ann_id = expect_int(require_key(ann, "id", f"{path}.id"), f"{path}.id")
    image_id = expect_int(require_key(ann, "image_id", f"{path}.image_id"), f"{path}.image_id")
    image_meta = image_index.get(image_id)
    if image_meta is None:
        fail(f"{path}.image_id", f"không tìm thấy image_id {image_id} trong images")
    bx, by, bw, bh = _parse_coco_bbox(require_key(ann, "bbox", f"{path}.bbox"), f"{path}.bbox")
    joints, labeled_count = _parse_coco_joints(
        require_key(ann, "keypoints", f"{path}.keypoints"), f"{path}.keypoints"
    )
    is_large_enough = bw > 0.0 and bh > 0.0 and bw * bh >= COCO_MIN_AREA
    if not is_large_enough or labeled_count < COCO_MIN_LABELED_JOINTS:
        return None
    return _build_coco_record((image_id, ann_id), image_meta, joints, [bx, by, bx + bw, by + bh])


def coco_to_records(annotations: Mapping[str, Any]) -> list[GtRecord]:
    """Chuyển nội dung `person_keypoints_val2017.json` thành danh sách `GtRecord` hợp lệ."""
    if not isinstance(annotations, Mapping):
        fail("", "phải là object")
    raw = dict(annotations)
    raw_images = expect_list(require_key(raw, "images"), "images")
    raw_anns = expect_list(require_key(raw, "annotations"), "annotations")
    image_index = _index_images(raw_images)
    records: list[GtRecord] = []
    for idx, item in enumerate(raw_anns):
        record = _convert_annotation(item, idx, image_index)
        if record is not None:
            records.append(record)
    return records
