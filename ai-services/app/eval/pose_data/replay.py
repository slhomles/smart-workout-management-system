"""Validator kết quả replay `sw-replay/v1` (C5, spec ai-pose-eval-data §2.11)."""

import re
from dataclasses import dataclass
from typing import Any

from app.eval.pose_data.checks import (
    expect_enum,
    expect_int,
    expect_list,
    expect_number_in_range,
    expect_object,
    expect_optional_int,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail

REPLAY_SCHEMA = "sw-replay/v1"
REPLAY_ENGINES: tuple[str, ...] = ("ts", "py")
COUNT_UNITS: tuple[str, ...] = ("issues", "frames")
ANGLE_MIN_DEG = 0.0
ANGLE_MAX_DEG = 180.0

_SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")


@dataclass(frozen=True)
class RepEvent:
    """Một rep trong kết quả replay, khớp đủ 9 trường của `RepEventInput`."""

    rep_no: int
    start_offset_ms: int
    eccentric_ms: int
    pause_bottom_ms: int
    concentric_ms: int
    pause_top_ms: int
    min_joint_angle_deg: float | None
    max_joint_angle_deg: float | None
    is_full_rom: bool

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 9 trường của `RepEventInput`."""
        return {
            "rep_no": self.rep_no,
            "start_offset_ms": self.start_offset_ms,
            "eccentric_ms": self.eccentric_ms,
            "pause_bottom_ms": self.pause_bottom_ms,
            "concentric_ms": self.concentric_ms,
            "pause_top_ms": self.pause_top_ms,
            "min_joint_angle_deg": self.min_joint_angle_deg,
            "max_joint_angle_deg": self.max_joint_angle_deg,
            "is_full_rom": self.is_full_rom,
        }


@dataclass(frozen=True)
class ReplayPrediction:
    """Kết quả replay chuẩn `sw-replay/v1` gồm đúng 13 trường theo spec §2.11."""

    schema: str
    sequence_id: str
    exercise_slug: str
    engine: str
    engine_version: str
    rules_sha256: str
    rep_count: int
    rep_events: tuple[RepEvent, ...]
    evaluated_frames: int
    mistake_counts: tuple[tuple[str, int], ...]
    count_unit: str
    partial_reps: int
    hold_ms: int | None

    def to_json_dict(self) -> dict[str, Any]:
        """Xuất dict theo đúng thứ tự 13 trường trong bảng C5 spec §2.11."""
        return {
            "schema": self.schema,
            "sequence_id": self.sequence_id,
            "exercise_slug": self.exercise_slug,
            "engine": self.engine,
            "engine_version": self.engine_version,
            "rules_sha256": self.rules_sha256,
            "rep_count": self.rep_count,
            "rep_events": [event.to_json_dict() for event in self.rep_events],
            "evaluated_frames": self.evaluated_frames,
            "mistake_counts": dict(self.mistake_counts),
            "count_unit": self.count_unit,
            "partial_reps": self.partial_reps,
            "hold_ms": self.hold_ms,
        }


def _parse_sha256(value: object, path: str) -> str:
    text = expect_str(value, path)
    if _SHA256_PATTERN.fullmatch(text) is None:
        fail(path, "phải gồm đúng 64 ký tự hex thường")
    return text


def _parse_bool(value: object, path: str) -> bool:
    if not isinstance(value, bool):
        fail(path, "phải là boolean")
    return value


def _parse_optional_angle(value: object, path: str) -> float | None:
    if value is None:
        return None
    return expect_number_in_range(value, path, min_value=ANGLE_MIN_DEG, max_value=ANGLE_MAX_DEG)


def _require_nonneg_int(raw: dict[str, object], key: str, parent: str) -> int:
    field_path = f"{parent}.{key}"
    return expect_int(require_key(raw, key, field_path), field_path, min_value=0)


def _parse_rep_event(item: object, path: str) -> RepEvent:
    raw = expect_object(item, path)
    rep_no = expect_int(require_key(raw, "rep_no", f"{path}.rep_no"), f"{path}.rep_no", min_value=1)
    min_angle = _parse_optional_angle(
        require_key(raw, "min_joint_angle_deg", f"{path}.min_joint_angle_deg"),
        f"{path}.min_joint_angle_deg",
    )
    max_angle = _parse_optional_angle(
        require_key(raw, "max_joint_angle_deg", f"{path}.max_joint_angle_deg"),
        f"{path}.max_joint_angle_deg",
    )
    if min_angle is not None and max_angle is not None and max_angle < min_angle:
        fail(f"{path}.max_joint_angle_deg", "phải lớn hơn hoặc bằng min_joint_angle_deg")
    is_full_rom = _parse_bool(
        require_key(raw, "is_full_rom", f"{path}.is_full_rom"), f"{path}.is_full_rom"
    )
    return RepEvent(
        rep_no=rep_no,
        start_offset_ms=_require_nonneg_int(raw, "start_offset_ms", path),
        eccentric_ms=_require_nonneg_int(raw, "eccentric_ms", path),
        pause_bottom_ms=_require_nonneg_int(raw, "pause_bottom_ms", path),
        concentric_ms=_require_nonneg_int(raw, "concentric_ms", path),
        pause_top_ms=_require_nonneg_int(raw, "pause_top_ms", path),
        min_joint_angle_deg=min_angle,
        max_joint_angle_deg=max_angle,
        is_full_rom=is_full_rom,
    )


def _parse_mistake_counts(value: object) -> tuple[tuple[str, int], ...]:
    raw_counts = expect_object(value, "mistake_counts")
    items: list[tuple[str, int]] = []
    for code, count in raw_counts.items():
        if not isinstance(code, str) or not code.strip():
            fail("mistake_counts", "mã lỗi phải là chuỗi không rỗng")
        parsed_count = expect_int(count, f"mistake_counts.{code}", min_value=1)
        items.append((code, parsed_count))
    return tuple(items)


def _parse_replay_header(raw: dict[str, object]) -> tuple[str, str, str, str, str, str]:
    schema = require_key(raw, "schema")
    if schema != REPLAY_SCHEMA:
        fail("schema", f'phải bằng "{REPLAY_SCHEMA}"')
    sequence_id = expect_str(require_key(raw, "sequence_id"), "sequence_id")
    exercise_slug = expect_str(require_key(raw, "exercise_slug"), "exercise_slug")
    engine = expect_enum(require_key(raw, "engine"), REPLAY_ENGINES, "engine")
    engine_version = expect_str(require_key(raw, "engine_version"), "engine_version")
    rules_sha256 = _parse_sha256(require_key(raw, "rules_sha256"), "rules_sha256")
    return REPLAY_SCHEMA, sequence_id, exercise_slug, engine, engine_version, rules_sha256


def parse_replay_prediction(obj: object) -> ReplayPrediction:
    """Kiểm và chuyển JSON object thành `ReplayPrediction`; bỏ qua key lạ, ném `EvalContractError` khi sai."""
    raw = expect_object(obj, "")
    schema, sequence_id, exercise_slug, engine, engine_version, rules_sha256 = _parse_replay_header(
        raw
    )
    rep_count = expect_int(require_key(raw, "rep_count"), "rep_count", min_value=0)
    raw_events = expect_list(require_key(raw, "rep_events"), "rep_events")
    rep_events = tuple(
        _parse_rep_event(item, f"rep_events[{idx}]") for idx, item in enumerate(raw_events)
    )
    evaluated_frames = expect_int(
        require_key(raw, "evaluated_frames"), "evaluated_frames", min_value=0
    )
    mistake_counts = _parse_mistake_counts(require_key(raw, "mistake_counts"))
    count_unit = expect_enum(require_key(raw, "count_unit"), COUNT_UNITS, "count_unit")
    partial_reps = expect_int(require_key(raw, "partial_reps"), "partial_reps", min_value=0)
    hold_ms = expect_optional_int(require_key(raw, "hold_ms"), "hold_ms", min_value=0)
    return ReplayPrediction(
        schema=schema,
        sequence_id=sequence_id,
        exercise_slug=exercise_slug,
        engine=engine,
        engine_version=engine_version,
        rules_sha256=rules_sha256,
        rep_count=rep_count,
        rep_events=rep_events,
        evaluated_frames=evaluated_frames,
        mistake_counts=mistake_counts,
        count_unit=count_unit,
        partial_reps=partial_reps,
        hold_ms=hold_ms,
    )
