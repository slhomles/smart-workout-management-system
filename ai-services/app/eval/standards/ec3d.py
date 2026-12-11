"""Adapter nạp `data_3D.pickle` của EC3D an toàn và đổi khớp sang SW12 (spec ai-pose-standards-v3 §2.2)."""

import io
import json
import math
import pickle
import pickletools
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType
from typing import Any

import numpy as np

from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.joints import SW12_COUNT

_REQUIRED_MAP_KEYS = (
    "joint_layout", "sw12_index", "up_axis", "fps",
    "labels", "excluded_labels", "exercise_slug", "split",
)
_STR_OPCODES = frozenset({
    "SHORT_BINUNICODE", "BINUNICODE", "BINUNICODE8",
    "UNICODE", "STRING", "SHORT_BINSTRING", "BINSTRING",
})
_PUT_OPCODES = frozenset({"PUT", "BINPUT", "LONG_BINPUT"})
_GET_OPCODES = frozenset({"GET", "BINGET", "LONG_BINGET"})
_PASS_THROUGH_OPCODES = frozenset({"PROTO", "FRAME"})
ALLOWED_PICKLE_GLOBALS: frozenset[tuple[str, str]] = frozenset({
    ("numpy.core.multiarray", "_reconstruct"), ("numpy", "ndarray"), ("numpy", "dtype"),
})
DEFAULT_MAP_PATH: Path = Path(__file__).parent / "maps" / "ec3d.json"
BODY25_JOINT_COUNT, LABEL_COLS, COORD_DIMS = 25, 5, 3


class UnsafePickleError(ValueError):
    """Ném khi file pickle tham chiếu global ngoài danh sách trắng numpy."""


class RestrictedUnpickler(pickle.Unpickler):
    """Unpickler chỉ cho phép đúng 3 global numpy cần để đọc mảng của EC3D."""

    def find_class(self, module: str, name: str) -> Any:
        """Kiểm danh sách trắng trước khi nạp bất kỳ global nào."""
        if (module, name) not in ALLOWED_PICKLE_GLOBALS:
            raise UnsafePickleError(f"pickle chứa global không được phép: {module}.{name}")
        return super().find_class(module, name)


@dataclass(frozen=True)
class Ec3dMap:
    """Bản đồ khớp, nhãn, bài tập và phân chia người tập của EC3D."""

    joint_layout: str
    sw12_index: tuple[int, ...]
    up_axis: int
    fps: float
    labels: Mapping[str, str]
    excluded_labels: frozenset[str]
    exercise_slug: Mapping[str, str]
    split: Mapping[str, tuple[str, ...]]


@dataclass(frozen=True)
class Sequence3D:
    """Một chuỗi (rep) 3D đã sắp theo `frame` và ánh xạ sang 12 khớp SW12."""

    sequence_id: str
    act: str
    exercise_slug: str
    subject_id: str
    label: str
    label_name: str
    split: str
    fps: float
    joints3d: np.ndarray


@dataclass
class _InspectState:
    found: set[str] = field(default_factory=set)
    recent_strs: list[str] = field(default_factory=list)
    memo: dict[int, str | None] = field(default_factory=dict)
    last_val: str | None = None


def _record_global_op(op_name: str, arg: Any, state: _InspectState) -> None:
    if op_name in ("GLOBAL", "INST"):
        parts = str(arg).split(maxsplit=1)
        state.found.add(f"{parts[0]}.{parts[1]}" if len(parts) == 2 else str(arg))
    elif op_name == "STACK_GLOBAL" and len(state.recent_strs) >= 2:
        name = state.recent_strs.pop()
        module = state.recent_strs.pop()
        state.found.add(f"{module}.{name}")
    state.last_val = None


def _handle_memo_op(op_name: str, arg: Any, state: _InspectState) -> None:
    if op_name == "MEMOIZE":
        state.memo[len(state.memo)] = state.last_val
        return
    if op_name in _PUT_OPCODES:
        state.memo[int(arg)] = state.last_val
        return
    val = state.memo.get(int(arg))
    state.last_val = val
    if isinstance(val, str):
        state.recent_strs.append(val)


def _step_inspect_op(op_name: str, arg: Any, state: _InspectState) -> None:
    if op_name in ("GLOBAL", "INST", "STACK_GLOBAL"):
        _record_global_op(op_name, arg, state)
    elif op_name in _STR_OPCODES:
        text = str(arg)
        state.recent_strs.append(text)
        state.last_val = text
    elif op_name == "MEMOIZE" or op_name in _PUT_OPCODES or op_name in _GET_OPCODES:
        _handle_memo_op(op_name, arg, state)
    elif op_name not in _PASS_THROUGH_OPCODES:
        state.last_val = None


def inspect_pickle(path: Path) -> list[str]:
    """Liệt kê mọi global (`module.name`, sắp xếp, không trùng) trong file pickle mà không nạp."""
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file pickle: {path}")
    state = _InspectState()
    for op, arg, _ in pickletools.genops(path.read_bytes()):
        _step_inspect_op(op.name, arg, state)
    return sorted(state.found)


def _read_json_map(path: Path) -> dict[str, Any]:
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file bản đồ EC3D: {path}")
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise EvalConfigError(f"không đọc được JSON bản đồ EC3D ({path}): {exc}") from exc
    if not isinstance(raw, dict):
        raise EvalConfigError("bản đồ EC3D phải là JSON object")
    return raw


def _parse_sw12_index(raw: object) -> tuple[int, ...]:
    if not isinstance(raw, list) or len(raw) != SW12_COUNT:
        raise EvalConfigError(f"khoá sw12_index phải là mảng đúng {SW12_COUNT} số nguyên")
    for item in raw:
        if isinstance(item, bool) or not isinstance(item, int) or not (0 <= item < BODY25_JOINT_COUNT):
            raise EvalConfigError(f"khoá sw12_index chứa chỉ số không hợp lệ: {item!r}")
    return tuple(raw)


def _parse_str_mapping(raw: object, key: str) -> Mapping[str, str]:
    if not isinstance(raw, dict):
        raise EvalConfigError(f"khoá {key} phải là object ánh xạ chuỗi")
    for map_key, map_val in raw.items():
        if not isinstance(map_key, str) or not isinstance(map_val, str) or not map_val.strip():
            raise EvalConfigError(f"khoá {key} chỉ chấp nhận cặp chuỗi không rỗng")
    return MappingProxyType(dict(raw))


def _parse_str_list(raw: object, key: str) -> tuple[str, ...]:
    if not isinstance(raw, list) or any(not isinstance(item, str) for item in raw):
        raise EvalConfigError(f"khoá {key} phải là danh sách chuỗi")
    return tuple(raw)


def _parse_split(raw: object) -> Mapping[str, tuple[str, ...]]:
    if not isinstance(raw, dict):
        raise EvalConfigError("khoá split phải là object ánh xạ tên tập sang danh sách người tập")
    parsed: dict[str, tuple[str, ...]] = {}
    for split_name, subjects in raw.items():
        if not isinstance(split_name, str) or not split_name.strip():
            raise EvalConfigError("khoá split chứa tên tập không hợp lệ")
        parsed[split_name] = _parse_str_list(subjects, f"split.{split_name}")
    return MappingProxyType(parsed)


def _parse_axis_and_fps(up_axis: object, fps_raw: object) -> tuple[int, float]:
    if isinstance(up_axis, bool) or not isinstance(up_axis, int) or up_axis not in (0, 1, 2):
        raise EvalConfigError("khoá up_axis phải là số nguyên 0, 1 hoặc 2")
    if isinstance(fps_raw, bool) or not isinstance(fps_raw, int | float):
        raise EvalConfigError("khoá fps phải là số dương hữu hạn")
    fps = float(fps_raw)
    if not math.isfinite(fps) or fps <= 0.0:
        raise EvalConfigError("khoá fps phải là số dương hữu hạn")
    return up_axis, fps


def load_ec3d_map(path: Path | None = None) -> Ec3dMap:
    """Đọc và kiểm tra file bản đồ EC3D (mặc định `maps/ec3d.json`); lỗi cấu hình ném `EvalConfigError`."""
    data = _read_json_map(DEFAULT_MAP_PATH if path is None else path)
    missing = [key for key in _REQUIRED_MAP_KEYS if key not in data]
    if missing:
        raise EvalConfigError(f"bản đồ EC3D thiếu khoá bắt buộc: {', '.join(missing)}")
    joint_layout = data["joint_layout"]
    if not isinstance(joint_layout, str) or not joint_layout.strip():
        raise EvalConfigError("khoá joint_layout phải là chuỗi không rỗng")
    up_axis, fps = _parse_axis_and_fps(data["up_axis"], data["fps"])
    return Ec3dMap(
        joint_layout=joint_layout,
        sw12_index=_parse_sw12_index(data["sw12_index"]),
        up_axis=up_axis,
        fps=fps,
        labels=_parse_str_mapping(data["labels"], "labels"),
        excluded_labels=frozenset(_parse_str_list(data["excluded_labels"], "excluded_labels")),
        exercise_slug=_parse_str_mapping(data["exercise_slug"], "exercise_slug"),
        split=_parse_split(data["split"]),
    )


def _extract_arrays(path: Path) -> tuple[np.ndarray, np.ndarray]:
    if not path.is_file():
        raise EvalConfigError(f"không tìm thấy file pickle EC3D: {path}")
    payload = RestrictedUnpickler(io.BytesIO(path.read_bytes())).load()
    if not isinstance(payload, dict):
        fail("ec3d", "nội dung pickle phải là dict chứa labels và poses")
    labels = payload.get("labels")
    if not isinstance(labels, np.ndarray) or labels.ndim != 2 or labels.shape[1] != LABEL_COLS:
        fail("labels", f"phải là ndarray dạng (N, {LABEL_COLS})")
    poses = payload.get("poses")
    if not isinstance(poses, np.ndarray) or poses.ndim != 3 or poses.shape[1:] != (COORD_DIMS, BODY25_JOINT_COUNT):
        fail("poses", f"phải là ndarray dạng (N, {COORD_DIMS}, {BODY25_JOINT_COUNT})")
    if labels.shape[0] != poses.shape[0]:
        fail("poses", f"số khung poses ({poses.shape[0]}) không khớp labels ({labels.shape[0]})")
    return labels, poses


def _build_split_lookup(mapping: Ec3dMap) -> dict[str, str]:
    lookup: dict[str, str] = {}
    for split_name, subjects in mapping.split.items():
        for subject in subjects:
            if subject in lookup:
                raise EvalConfigError(f"người tập {subject!r} xuất hiện ở nhiều tập trong split")
            lookup[subject] = split_name
    return lookup


def _validate_row_codes(
    codes: tuple[str, str, str], mapping: Ec3dMap, split_lookup: dict[str, str]
) -> None:
    act, subject, label = codes
    if act not in mapping.exercise_slug:
        raise EvalConfigError(f"bài tập EC3D không có trong exercise_slug: {act!r}")
    if label not in mapping.labels:
        raise EvalConfigError(f"mã nhãn EC3D không có trong labels: {label!r}")
    if subject not in split_lookup:
        raise EvalConfigError(f"người tập EC3D không có trong split: {subject!r}")


def _group_rows(
    labels: np.ndarray, mapping: Ec3dMap, split_lookup: dict[str, str]
) -> dict[tuple[str, str, str, str], list[tuple[int, int]]]:
    groups: dict[tuple[str, str, str, str], list[tuple[int, int]]] = {}
    for row_idx in range(labels.shape[0]):
        act, sub, lab, rep, frame_raw = (str(cell) for cell in labels[row_idx])
        if lab in mapping.excluded_labels:
            continue
        _validate_row_codes((act, sub, lab), mapping, split_lookup)
        try:
            frame_num = int(frame_raw)
        except ValueError:
            fail(f"labels[{row_idx}][4]", f"chỉ số frame không phải số nguyên: {frame_raw!r}")
        groups.setdefault((act, sub, lab, rep), []).append((frame_num, row_idx))
    return groups


def _extract_joints3d(
    poses: np.ndarray, frames: list[tuple[int, int]], sw12_index: tuple[int, ...]
) -> np.ndarray:
    ordered_rows = [row_idx for _, row_idx in sorted(frames, key=lambda pair: pair[0])]
    # Mỗi khung gốc `(3, 25)` -> chuyển vị `(25, 3)` rồi lấy 12 khớp theo `sw12_index`.
    return np.asarray(poses[ordered_rows].transpose(0, 2, 1)[:, list(sw12_index), :], dtype=np.float64).copy()


def load_ec3d(path: Path, mapping: Ec3dMap) -> list[Sequence3D]:
    """Nạp file `data_3D.pickle` của EC3D an toàn và trả danh sách `Sequence3D` sắp ổn định theo `sequence_id`."""
    labels, poses = _extract_arrays(path)
    split_lookup = _build_split_lookup(mapping)
    groups = _group_rows(labels, mapping, split_lookup)
    ordered = sorted(groups.items(), key=lambda item: f"ec3d:{':'.join(item[0])}")
    return [
        Sequence3D(
            sequence_id=f"ec3d:{':'.join(key)}",
            act=key[0],
            exercise_slug=mapping.exercise_slug[key[0]],
            subject_id=key[1],
            label=key[2],
            label_name=mapping.labels[key[2]],
            split=split_lookup[key[1]],
            fps=mapping.fps,
            joints3d=_extract_joints3d(poses, frames, mapping.sw12_index),
        )
        for key, frames in ordered
    ]
