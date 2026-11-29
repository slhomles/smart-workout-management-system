"""Nạp và kiểm `shared/constants/pose-rules.json`, nguồn ngưỡng duy nhất dùng chung với frontend (06 §3.3).

Cài lại đúng `frontend/src/utils/pose/rules-validate.ts` (bảng quy tắc fe-pose-logic §2.3, cùng `path` lỗi).
Riêng Python: `bool` không được coi là số; key lạ bị bỏ qua (spec ai-video-worker §6 ý 2).
"""

import json
import math
import re
from dataclasses import dataclass
from pathlib import Path
from typing import NoReturn

from app.core.config import SERVICE_ROOT

POSE_RULES_PATH = SERVICE_ROOT.parent / "shared" / "constants" / "pose-rules.json"

# Giống `catalog.exercises.slug` và ràng buộc `ck_exercise_mistakes_code_format` của DB (fe-pose-logic §2.3).
SLUG_PATTERN = re.compile(r"[a-z0-9]+(-[a-z0-9]+)*")
MISTAKE_CODE_PATTERN = re.compile(r"[A-Z][A-Z0-9_]*")
JOINT_NAMES = ("shoulder", "elbow", "wrist", "hip", "knee", "ankle")
PHASES = ("eccentric", "bottom", "concentric", "top")
SEVERITIES = ("info", "warning", "critical")
VIEWS = ("side", "front")
REP_STARTS = ("extended", "flexed")
FIRST_PHASES = ("eccentric", "concentric")
JOINT_TRIPLE_LENGTH = 3
MAX_DEGREE = 180
SUPPORTED_VERSION = 1

# Phân biệt key thiếu với giá trị `null`, như `undefined` khác `null` ở bản TypeScript.
_MISSING = object()


class PoseRulesError(ValueError):
    """Dữ liệu luật sai; `path` chỉ đúng field sai (`""` là gốc), theo bảng fe-pose-logic §2.3."""

    def __init__(self, message: str, *, path: str) -> None:
        super().__init__(f'pose-rules.json không hợp lệ tại "{path}": {message}')
        self.path = path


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
class FormCheck:
    """Một luật tư thế: góc tại khớp giữa của `joint` phải nằm trong [`min_deg`, `max_deg`] ở các pha `phases`."""

    mistake_code: str
    joint: tuple[str, str, str]
    min_deg: float | None
    max_deg: float | None
    phases: tuple[str, ...]
    severity: str


@dataclass(frozen=True)
class ExerciseRule:
    """Toàn bộ luật của một bài tập (khoá theo `catalog.exercises.slug`)."""

    source: str
    view: str
    rep: RepRule
    checks: tuple[FormCheck, ...]


@dataclass(frozen=True)
class PoseRules:
    """Nội dung đã kiểm của `pose-rules.json`."""

    version: int
    min_visibility: float
    exercises: dict[str, ExerciseRule]


def _fail(path: str, reason: str) -> NoReturn:
    raise PoseRulesError(reason, path=path)


def _as_number(value: object) -> float | None:
    # `True`/`False` là lớp con của `int` trong Python nhưng là boolean trong JSON, nên không tính là số.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def _expect_object(value: object, path: str) -> dict[str, object]:
    if not isinstance(value, dict):
        _fail(path, "phải là object")
    return value


def _expect_one_of(value: object, options: tuple[str, ...], path: str) -> str:
    if not isinstance(value, str) or value not in options:
        _fail(path, f"phải là một trong {', '.join(options)}")
    return value


def _expect_degree(value: object, path: str) -> float:
    number = _as_number(value)
    if number is None or not math.isfinite(number) or not 0 <= number <= MAX_DEGREE:
        _fail(path, f"phải là số hữu hạn trong [0, {MAX_DEGREE}]")
    return number


def _expect_degree_or_null(value: object, path: str) -> float | None:
    return None if value is None else _expect_degree(value, path)


def _expect_joint(value: object, path: str) -> tuple[str, str, str]:
    if not isinstance(value, list) or len(value) != JOINT_TRIPLE_LENGTH or not all(
        isinstance(name, str) and name in JOINT_NAMES for name in value
    ):
        _fail(path, f"phải là mảng {JOINT_TRIPLE_LENGTH} khớp thuộc {', '.join(JOINT_NAMES)}")
    first, middle, last = value
    return first, middle, last


def _expect_mistake_code(value: object, path: str) -> str:
    if not isinstance(value, str) or MISTAKE_CODE_PATTERN.fullmatch(value) is None:
        _fail(path, f"phải là chuỗi khớp ^{MISTAKE_CODE_PATTERN.pattern}$")
    return value


def _parse_thresholds(rep: dict[str, object], path: str) -> tuple[float, float, float]:
    extended = _expect_degree(rep.get("extended_deg", _MISSING), f"{path}.extended_deg")
    flexed = _expect_degree(rep.get("flexed_deg", _MISSING), f"{path}.flexed_deg")
    partial = _expect_degree(rep.get("partial_deg", _MISSING), f"{path}.partial_deg")
    if flexed >= extended:
        _fail(f"{path}.flexed_deg", "phải nhỏ hơn extended_deg")
    if partial <= flexed or partial >= extended:
        _fail(f"{path}.partial_deg", "phải nằm giữa flexed_deg và extended_deg")
    return extended, flexed, partial


def _parse_rep(value: object, path: str) -> RepRule:
    rep = _expect_object(value, path)
    joint = _expect_joint(rep.get("joint", _MISSING), f"{path}.joint")
    start = _expect_one_of(rep.get("start", _MISSING), REP_STARTS, f"{path}.start")
    first_phase = _expect_one_of(rep.get("first_phase", _MISSING), FIRST_PHASES, f"{path}.first_phase")
    extended, flexed, partial = _parse_thresholds(rep, path)
    raw_code = rep.get("partial_mistake_code", _MISSING)
    code = None if raw_code is None else _expect_mistake_code(raw_code, f"{path}.partial_mistake_code")
    return RepRule(joint, start, first_phase, extended, flexed, partial, code)


def _parse_bounds(check: dict[str, object], path: str) -> tuple[float | None, float | None]:
    min_deg = _expect_degree_or_null(check.get("min_deg", _MISSING), f"{path}.min_deg")
    max_deg = _expect_degree_or_null(check.get("max_deg", _MISSING), f"{path}.max_deg")
    if min_deg is None and max_deg is None:
        _fail(path, "min_deg và max_deg không được cùng null")
    if min_deg is not None and max_deg is not None and min_deg > max_deg:
        _fail(f"{path}.min_deg", "không được lớn hơn max_deg")
    return min_deg, max_deg


def _parse_phases(value: object, path: str) -> tuple[str, ...]:
    if not isinstance(value, list) or not value or not all(
        isinstance(phase, str) and phase in PHASES for phase in value
    ):
        _fail(path, f"phải là mảng không rỗng thuộc {', '.join(PHASES)}")
    return tuple(value)


def _parse_check(value: object, path: str) -> FormCheck:
    check = _expect_object(value, path)
    joint = _expect_joint(check.get("joint", _MISSING), f"{path}.joint")
    mistake_code = _expect_mistake_code(check.get("mistake_code", _MISSING), f"{path}.mistake_code")
    min_deg, max_deg = _parse_bounds(check, path)
    phases = _parse_phases(check.get("phases", _MISSING), f"{path}.phases")
    severity = _expect_one_of(check.get("severity", _MISSING), SEVERITIES, f"{path}.severity")
    return FormCheck(mistake_code, joint, min_deg, max_deg, phases, severity)


def _parse_checks(value: object, path: str) -> tuple[FormCheck, ...]:
    if not isinstance(value, list):
        _fail(path, "phải là mảng")
    return tuple(_parse_check(check, f"{path}.{index}") for index, check in enumerate(value))


def _parse_exercise(slug: str, value: object) -> ExerciseRule:
    path = f"exercises.{slug}"
    if SLUG_PATTERN.fullmatch(slug) is None:
        _fail(path, f"slug phải khớp ^{SLUG_PATTERN.pattern}$")
    exercise = _expect_object(value, path)
    source = exercise.get("source", _MISSING)
    if not isinstance(source, str) or source.strip() == "":
        _fail(f"{path}.source", "phải là chuỗi ghi nguồn, không rỗng")
    view = _expect_one_of(exercise.get("view", _MISSING), VIEWS, f"{path}.view")
    rep = _parse_rep(exercise.get("rep", _MISSING), f"{path}.rep")
    checks = _parse_checks(exercise.get("checks", _MISSING), f"{path}.checks")
    return ExerciseRule(source, view, rep, checks)


def validate_pose_rules(raw: object) -> PoseRules:
    """Kiểm dữ liệu luật theo fe-pose-logic §2.3; sai thì ném `PoseRulesError` tại field sai đầu tiên."""
    root = _expect_object(raw, "")
    if _as_number(root.get("version", _MISSING)) != SUPPORTED_VERSION:
        _fail("version", f"phải là {SUPPORTED_VERSION}")
    min_visibility = _as_number(root.get("min_visibility", _MISSING))
    # NaN không thoả phép so nào nên cũng bị loại ở đây.
    if min_visibility is None or not 0 < min_visibility <= 1:
        _fail("min_visibility", "phải là số trong (0, 1]")
    exercises = _expect_object(root.get("exercises", _MISSING), "exercises")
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
