"""Nạp và kiểm `shared/constants/pose-rules.json`, nguồn ngưỡng duy nhất dùng chung với frontend (06 §3.3).

Cài lại đúng `frontend/src/utils/pose/rules-validate.ts` (bảng quy tắc fe-pose-logic §2.3, cùng `path` lỗi)
và mở rộng v2 tương thích ngược theo spec `docs/features/ai-pose-rules-v2.md` §2.2.
Riêng Python: `bool` không được coi là số; key lạ bị bỏ qua (spec ai-video-worker §6 ý 2).
"""

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

from app.core.config import SERVICE_ROOT
from app.video_worker.rules_schema import (
    MISSING,
    FormCheck,
    PoseRulesError,
    as_number,
    expect_degree,
    expect_joint,
    expect_mistake_code,
    expect_object,
    expect_one_of,
    fail,
    parse_checks,
)

__all__ = [
    "ExerciseRule",
    "FIRST_PHASES",
    "FormCheck",
    "MODES",
    "POSE_RULES_PATH",
    "PoseRules",
    "PoseRulesError",
    "REP_STARTS",
    "RepRule",
    "SLUG_PATTERN",
    "SUPPORTED_VERSION",
    "VIEWS",
    "load_pose_rules",
    "validate_pose_rules",
]

POSE_RULES_PATH = SERVICE_ROOT.parent / "shared" / "constants" / "pose-rules.json"

# Giống `catalog.exercises.slug` của DB (fe-pose-logic §2.3).
SLUG_PATTERN = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
VIEWS = ("side", "front")
REP_STARTS = ("extended", "flexed")
FIRST_PHASES = ("eccentric", "concentric")
MODES = ("reps", "isometric")
SUPPORTED_VERSION = 1


@dataclass(frozen=True)
class RepRule:
    """Luật đếm rep của một bài: khớp đo, vị trí bắt đầu, pha đầu và ba ngưỡng góc (độ)."""

    joint: tuple[str, str, str]
    start: str
    first_phase: str
    extended_deg: float
    flexed_deg: float
    partial_deg: float
    partial_mistake_code: str | None


@dataclass(frozen=True)
class ExerciseRule:
    """Toàn bộ luật của một bài tập (khoá theo `catalog.exercises.slug`)."""

    source: str
    view: str
    rep: RepRule | None
    checks: tuple[FormCheck, ...]
    mode: str = "reps"
    hold_joint: tuple[str, str, str] | None = None


@dataclass(frozen=True)
class PoseRules:
    """Nội dung đã kiểm của `pose-rules.json`."""

    version: int
    min_visibility: float
    exercises: dict[str, ExerciseRule]


def _parse_thresholds(rep: dict[str, object], path: str) -> tuple[float, float, float]:
    extended = expect_degree(rep.get("extended_deg", MISSING), f"{path}.extended_deg")
    flexed = expect_degree(rep.get("flexed_deg", MISSING), f"{path}.flexed_deg")
    partial = expect_degree(rep.get("partial_deg", MISSING), f"{path}.partial_deg")
    if flexed >= extended:
        fail(f"{path}.flexed_deg", "phải nhỏ hơn extended_deg")
    if partial <= flexed or partial >= extended:
        fail(f"{path}.partial_deg", "phải nằm giữa flexed_deg và extended_deg")
    return extended, flexed, partial


def _parse_rep(value: object, path: str) -> RepRule:
    rep = expect_object(value, path)
    joint = expect_joint(rep.get("joint", MISSING), f"{path}.joint")
    start = expect_one_of(rep.get("start", MISSING), REP_STARTS, f"{path}.start")
    first_phase = expect_one_of(rep.get("first_phase", MISSING), FIRST_PHASES, f"{path}.first_phase")
    extended, flexed, partial = _parse_thresholds(rep, path)
    raw_code = rep.get("partial_mistake_code", MISSING)
    code = None if raw_code is None else expect_mistake_code(raw_code, f"{path}.partial_mistake_code")
    return RepRule(joint, start, first_phase, extended, flexed, partial, code)


def _parse_mode(exercise: dict[str, object], path: str) -> str:
    raw_mode = exercise.get("mode", MISSING)
    if raw_mode is MISSING:
        return "reps"
    return expect_one_of(raw_mode, MODES, f"{path}.mode")


def _parse_exercise(slug: str, value: object) -> ExerciseRule:
    path = f"exercises.{slug}"
    if SLUG_PATTERN.fullmatch(slug) is None:
        fail(path, f"slug phải khớp ^{SLUG_PATTERN.pattern}$")
    exercise = expect_object(value, path)
    source = exercise.get("source", MISSING)
    if not isinstance(source, str) or source.strip() == "":
        fail(f"{path}.source", "phải là chuỗi ghi nguồn, không rỗng")
    view = expect_one_of(exercise.get("view", MISSING), VIEWS, f"{path}.view")
    mode = _parse_mode(exercise, path)
    if mode == "isometric":
        rep: RepRule | None = None
        hold_joint: tuple[str, str, str] | None = expect_joint(
            exercise.get("hold_joint", MISSING), f"{path}.hold_joint"
        )
    else:
        rep = _parse_rep(exercise.get("rep", MISSING), f"{path}.rep")
        hold_joint = None
    checks = parse_checks(exercise.get("checks", MISSING), f"{path}.checks")
    return ExerciseRule(source, view, rep, checks, mode=mode, hold_joint=hold_joint)


def validate_pose_rules(raw: object) -> PoseRules:
    """Kiểm dữ liệu luật theo fe-pose-logic §2.3 và ai-pose-rules-v2 §2.2; sai thì ném `PoseRulesError`."""
    root = expect_object(raw, "")
    if as_number(root.get("version", MISSING)) != SUPPORTED_VERSION:
        fail("version", f"phải là {SUPPORTED_VERSION}")
    min_visibility = as_number(root.get("min_visibility", MISSING))
    # NaN không thoả phép so nào nên cũng bị loại ở đây.
    if min_visibility is None or not 0 < min_visibility <= 1:
        fail("min_visibility", "phải là số trong (0, 1]")
    exercises = expect_object(root.get("exercises", MISSING), "exercises")
    parsed = {str(slug): _parse_exercise(str(slug), value) for slug, value in exercises.items()}
    return PoseRules(SUPPORTED_VERSION, min_visibility, parsed)


def _reject_constant(name: str) -> NoReturn:
    # JSON chuẩn (và `JSON.parse` của frontend) không có NaN/Infinity; `json` của Python mặc định lại nhận.
    raise ValueError(f"hằng số {name} không hợp lệ trong JSON")


def load_pose_rules(path: Path = POSE_RULES_PATH) -> PoseRules:
    """Đọc và kiểm file luật; file không tồn tại thì `FileNotFoundError` lan ra, nội dung hỏng thì `PoseRulesError`."""
    content = path.read_bytes()
    try:
        raw = json.loads(content.decode("utf-8"), parse_constant=_reject_constant)
    except ValueError as error:
        raise PoseRulesError(f"không đọc được JSON: {error}", path="") from error
    return validate_pose_rules(raw)
