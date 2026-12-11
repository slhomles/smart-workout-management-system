"""Bản ghi ground truth `sw-gt/v1` và đọc/ghi JSONL (C2, spec ai-pose-eval-data §2.4)."""

import json
import re
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol, TypeVar

from app.eval.pose_data.checks import (
    expect_enum,
    expect_finite_number,
    expect_int,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalContractError, fail
from app.eval.pose_data.joints import SW12_COUNT

GT_SCHEMA = "sw-gt/v1"
GT_DATASETS: tuple[str, ...] = ("penn_action", "coco_val2017")
GT_VIEWS: tuple[str, ...] = ("side", "front", "back", "other")
GT_SPLITS: tuple[str, ...] = ("train", "val", "test")
VALID_VISIBILITIES: tuple[int, ...] = (0, 1, 2)
JOINT_COORDS_LEN = 3
BBOX_LEN = 4

_DRIVE_PREFIX = re.compile(r"^[A-Za-z]:")

JointPoint = tuple[float, float, int]
BBoxXyxy = tuple[float, float, float, float]
T = TypeVar("T")


class JsonDictable(Protocol):
    """Giao thức cho đối tượng chuyển được sang dict để ghi từng dòng JSONL."""

    def to_json_dict(self) -> dict[str, Any]:
        """Trả dict theo đúng thứ tự khoá của contract."""


@dataclass(frozen=True)
class GtRecord:
    """Một bản ghi ground truth cho một người trong một khung ảnh (`sw-gt/v1`)."""

    schema: str
    dataset: str
    sample_id: str
    video_id: str | None
    frame_idx: int | None
    t_ms: int | None
    image_path: str
    width: int
    height: int
    joints: tuple[JointPoint, ...]
    bbox_xyxy: BBoxXyxy | None
    action: str
    exercise_slug: str | None
    view: str | None
    split: str
    subject_id: str | None

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 16 trường trong bảng spec §2.4."""
        return {
            "schema": self.schema,
            "dataset": self.dataset,
            "sample_id": self.sample_id,
            "video_id": self.video_id,
            "frame_idx": self.frame_idx,
            "t_ms": self.t_ms,
            "image_path": self.image_path,
            "width": self.width,
            "height": self.height,
            "joints": [[x, y, v] for x, y, v in self.joints],
            "bbox_xyxy": None if self.bbox_xyxy is None else list(self.bbox_xyxy),
            "action": self.action,
            "exercise_slug": self.exercise_slug,
            "view": self.view,
            "split": self.split,
            "subject_id": self.subject_id,
        }


def _expect_nullable_str(value: object, path: str) -> str | None:
    return None if value is None else expect_str(value, path, allow_empty=True)


def _expect_nullable_nonneg_int(value: object, path: str) -> int | None:
    return None if value is None else expect_int(value, path, min_value=0)


def _parse_relative_path(value: object, path: str) -> str:
    text = expect_str(value, path)
    if text.startswith("/") or "\\" in text or _DRIVE_PREFIX.match(text) is not None:
        fail(path, "phải là đường dẫn tương đối dùng dấu '/'")
    return text


def _parse_joint(item: object, path: str) -> JointPoint:
    coords = expect_list(item, path, length=JOINT_COORDS_LEN)
    x = expect_finite_number(coords[0], f"{path}[0]")
    y = expect_finite_number(coords[1], f"{path}[1]")
    v = expect_int(coords[2], f"{path}[2]")
    if v not in VALID_VISIBILITIES:
        fail(f"{path}[2]", "phải thuộc {0, 1, 2}")
    if v == 0 and x != 0:
        fail(f"{path}[0]", "phải bằng 0 khi v = 0")
    if v == 0 and y != 0:
        fail(f"{path}[1]", "phải bằng 0 khi v = 0")
    return (x, y, v)


def _parse_joints(value: object) -> tuple[JointPoint, ...]:
    items = expect_list(value, "joints", length=SW12_COUNT)
    return tuple(_parse_joint(item, f"joints[{idx}]") for idx, item in enumerate(items))


def _parse_bbox(value: object) -> BBoxXyxy | None:
    if value is None:
        return None
    coords = expect_list(value, "bbox_xyxy", length=BBOX_LEN)
    x1 = expect_finite_number(coords[0], "bbox_xyxy[0]")
    y1 = expect_finite_number(coords[1], "bbox_xyxy[1]")
    x2 = expect_finite_number(coords[2], "bbox_xyxy[2]")
    y2 = expect_finite_number(coords[3], "bbox_xyxy[3]")
    if x2 <= x1 or y2 <= y1:
        fail("bbox_xyxy", "phải thoả x2 > x1 và y2 > y1")
    return (x1, y1, x2, y2)


def _parse_identity(raw: dict[str, object]) -> tuple[str, str, str, str | None]:
    schema = require_key(raw, "schema")
    if schema != GT_SCHEMA:
        fail("schema", f'phải bằng "{GT_SCHEMA}"')
    dataset = expect_enum(require_key(raw, "dataset"), GT_DATASETS, "dataset")
    sample_id = expect_str(require_key(raw, "sample_id"), "sample_id")
    video_id = _expect_nullable_str(require_key(raw, "video_id"), "video_id")
    return GT_SCHEMA, dataset, sample_id, video_id


def _parse_frame_meta(raw: dict[str, object]) -> tuple[int | None, int | None, str, int, int]:
    frame_idx = _expect_nullable_nonneg_int(require_key(raw, "frame_idx"), "frame_idx")
    t_ms = _expect_nullable_nonneg_int(require_key(raw, "t_ms"), "t_ms")
    image_path = _parse_relative_path(require_key(raw, "image_path"), "image_path")
    width = expect_int(require_key(raw, "width"), "width", min_value=1)
    height = expect_int(require_key(raw, "height"), "height", min_value=1)
    return frame_idx, t_ms, image_path, width, height


def _parse_labels(raw: dict[str, object]) -> tuple[str, str | None, str | None, str, str | None]:
    action = expect_str(require_key(raw, "action"), "action", allow_empty=True)
    exercise_slug = _expect_nullable_str(require_key(raw, "exercise_slug"), "exercise_slug")
    raw_view = require_key(raw, "view")
    view = None if raw_view is None else expect_enum(raw_view, GT_VIEWS, "view")
    split = expect_enum(require_key(raw, "split"), GT_SPLITS, "split")
    subject_id = _expect_nullable_str(require_key(raw, "subject_id"), "subject_id")
    return action, exercise_slug, view, split, subject_id


def parse_gt_record(obj: object) -> GtRecord:
    """Kiểm và chuyển JSON object thành `GtRecord`; bỏ qua key lạ, ném `EvalContractError` khi sai."""
    raw = expect_object(obj, "")
    schema, dataset, sample_id, video_id = _parse_identity(raw)
    frame_idx, t_ms, image_path, width, height = _parse_frame_meta(raw)
    joints = _parse_joints(require_key(raw, "joints"))
    bbox_xyxy = _parse_bbox(require_key(raw, "bbox_xyxy"))
    action, exercise_slug, view, split, subject_id = _parse_labels(raw)
    return GtRecord(
        schema=schema,
        dataset=dataset,
        sample_id=sample_id,
        video_id=video_id,
        frame_idx=frame_idx,
        t_ms=t_ms,
        image_path=image_path,
        width=width,
        height=height,
        joints=joints,
        bbox_xyxy=bbox_xyxy,
        action=action,
        exercise_slug=exercise_slug,
        view=view,
        split=split,
        subject_id=subject_id,
    )


def write_jsonl(path: Path, records: Iterable[JsonDictable]) -> None:
    """Ghi danh sách bản ghi ra JSONL UTF-8 (tạo thư mục cha nếu thiếu), giữ đúng thứ tự khoá."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        for record in records:
            line = json.dumps(
                record.to_json_dict(),
                ensure_ascii=False,
                separators=(",", ":"),
                allow_nan=False,
            )
            handle.write(f"{line}\n")


def _parse_jsonl_line(text: str, line_no: int, parse: Callable[[object], T]) -> T:
    try:
        payload = json.loads(text)
    except json.JSONDecodeError as exc:
        raise EvalContractError(f"JSON không hợp lệ: {exc.msg}", path=f"line {line_no}") from exc
    try:
        return parse(payload)
    except EvalContractError as exc:
        inner_path = f"line {line_no}: {exc.path}" if exc.path else f"line {line_no}"
        raise EvalContractError(exc.reason, path=inner_path) from exc


def read_jsonl(path: Path, parse: Callable[[object], T]) -> list[T]:
    """Đọc từng dòng JSONL, bỏ dòng trống; dòng lỗi ném `EvalContractError` gắn tiền tố `line <n>`."""
    results: list[T] = []
    with path.open("r", encoding="utf-8") as handle:
        for line_no, raw_line in enumerate(handle, start=1):
            stripped = raw_line.strip()
            if not stripped:
                continue
            results.append(_parse_jsonl_line(stripped, line_no, parse))
    return results
