"""Kiểu dữ liệu và hàm kiểm nguyên tố cho `shared/constants/pose-rules.json` (v1 + mở rộng v2).

Tách từ `rules.py` để giữ mỗi module gọn dưới ngưỡng 300 dòng (spec ai-pose-rules-v2 §6).
Không import từ `rules.py` để tránh vòng phụ thuộc.
"""

import math
import re
from collections.abc import Callable
from dataclasses import dataclass
from typing import NoReturn

# Giống ràng buộc `ck_exercise_mistakes_code_format` của DB (fe-pose-logic §2.3).
MISTAKE_CODE_PATTERN = re.compile(r"[A-Z][A-Z0-9_]*")
JOINT_NAMES = ("shoulder", "elbow", "wrist", "hip", "knee", "ankle")
PHASES = ("eccentric", "bottom", "concentric", "top", "hold")
SEVERITIES = ("info", "warning", "critical")
JOINT_TRIPLE_LENGTH = 3
JOINT_PAIR_LENGTH = 2
MAX_DEGREE = 180
MAX_TILT_DEGREE = 90
MAX_MARGIN_DEGREE = 20
CHECK_TYPES = ("joint_angle", "segment_tilt", "x_alignment", "knee_valgus")
TILT_AXES = ("vertical", "horizontal")
MAX_ALIGNMENT_RATIO = 5.0
MAX_VALGUS_RATIO = 2.0
VALGUS_JOINT: tuple[str, str, str] = ("hip", "knee", "knee")

# Phân biệt key thiếu với giá trị `null`, như `undefined` khác `null` ở bản TypeScript.
MISSING = object()


class PoseRulesError(ValueError):
    """Dữ liệu luật sai; `path` chỉ đúng field sai (`""` là gốc), theo bảng fe-pose-logic §2.3."""

    def __init__(self, message: str, *, path: str) -> None:
        super().__init__(f'pose-rules.json không hợp lệ tại "{path}": {message}')
        self.path = path


@dataclass(frozen=True)
class FormCheck:
    """Một luật tư thế (spec ai-pose-rules-v2 §2.2); `joint` tô đỏ cạnh skeleton khi vi phạm.

    - `joint_angle`: góc khớp giữa của `joint` trong [`min_deg`, `max_deg`] (độ, [0, 180]).
    - `segment_tilt`: nghiêng `segment` theo `axis`, `min_deg`/`max_deg` ∈ [0, 90]; `joint == (A, B, B)`.
    - `x_alignment`: lệch ngang `points`/`torso_len` ≤ `max_ratio`; `joint == (A, B, B)`, `min_deg`/`max_deg` = `None`.
    - `knee_valgus`: 2 gối / 2 hông ≥ `min_ratio`; `joint == ("hip", "knee", "knee")`, `min_deg`/`max_deg` = `None`.
    - `margin_deg`: biên dung sai tuỳ chọn ∈ [0, 20] (độ) cho `joint_angle`/`segment_tilt`; `None` nếu không đặt.
    """

    mistake_code: str
    joint: tuple[str, str, str]
    min_deg: float | None
    max_deg: float | None
    phases: tuple[str, ...]
    severity: str
    check_type: str = "joint_angle"
    segment: tuple[str, str] | None = None
    axis: str | None = None
    points: tuple[str, str] | None = None
    max_ratio: float | None = None
    min_ratio: float | None = None
    margin_deg: float | None = None


def fail(path: str, reason: str) -> NoReturn:
    """Ném `PoseRulesError` gắn đúng `path` của field sai."""
    raise PoseRulesError(reason, path=path)


def as_number(value: object) -> float | None:
    """Chuyển int/float sang float; trả `None` với `bool` và mọi kiểu khác."""
    # `True`/`False` là lớp con của `int` trong Python nhưng là boolean trong JSON, nên không tính là số.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def expect_object(value: object, path: str) -> dict[str, object]:
    """Kiểm giá trị là JSON object (dict)."""
    if not isinstance(value, dict):
        fail(path, "phải là object")
    return value


def expect_one_of(value: object, options: tuple[str, ...], path: str) -> str:
    """Kiểm giá trị là chuỗi thuộc tập `options`."""
    if not isinstance(value, str) or value not in options:
        fail(path, f"phải là một trong {', '.join(options)}")
    return value


def expect_degree(value: object, path: str, max_degree: int = MAX_DEGREE) -> float:
    """Kiểm giá trị là số hữu hạn trong `[0, max_degree]`."""
    number = as_number(value)
    if number is None or not math.isfinite(number) or not 0 <= number <= max_degree:
        fail(path, f"phải là số hữu hạn trong [0, {max_degree}]")
    return number


def expect_degree_or_null(value: object, path: str, max_degree: int = MAX_DEGREE) -> float | None:
    """Kiểm giá trị là `None` hoặc góc hợp lệ trong `[0, max_degree]`."""
    return None if value is None else expect_degree(value, path, max_degree)


def expect_positive_ratio(value: object, path: str, max_ratio: float) -> float:
    """Kiểm giá trị là số hữu hạn trong `(0, max_ratio]`."""
    number = as_number(value)
    if number is None or not math.isfinite(number) or not 0 < number <= max_ratio:
        fail(path, f"phải là số hữu hạn trong (0, {max_ratio}]")
    return number


def expect_joint(value: object, path: str) -> tuple[str, str, str]:
    """Kiểm mảng đúng 3 tên khớp hợp lệ."""
    if not isinstance(value, list) or len(value) != JOINT_TRIPLE_LENGTH or not all(
        isinstance(name, str) and name in JOINT_NAMES for name in value
    ):
        fail(path, f"phải là mảng {JOINT_TRIPLE_LENGTH} khớp thuộc {', '.join(JOINT_NAMES)}")
    first, middle, last = value
    return first, middle, last


def expect_joint_pair(value: object, path: str) -> tuple[str, str]:
    """Kiểm mảng đúng 2 tên khớp hợp lệ (cho `segment_tilt` và `x_alignment`)."""
    if not isinstance(value, list) or len(value) != JOINT_PAIR_LENGTH or not all(
        isinstance(name, str) and name in JOINT_NAMES for name in value
    ):
        fail(path, f"phải là mảng {JOINT_PAIR_LENGTH} khớp thuộc {', '.join(JOINT_NAMES)}")
    first, second = value
    return first, second


def expect_mistake_code(value: object, path: str) -> str:
    """Kiểm chuỗi mã lỗi viết hoa dạng `UPPER_SNAKE_CASE`."""
    if not isinstance(value, str) or MISTAKE_CODE_PATTERN.fullmatch(value) is None:
        fail(path, f"phải là chuỗi khớp ^{MISTAKE_CODE_PATTERN.pattern}$")
    return value


def _parse_bounds(
    check: dict[str, object], path: str, max_degree: int = MAX_DEGREE
) -> tuple[float | None, float | None]:
    min_deg = expect_degree_or_null(check.get("min_deg", MISSING), f"{path}.min_deg", max_degree)
    max_deg = expect_degree_or_null(check.get("max_deg", MISSING), f"{path}.max_deg", max_degree)
    if min_deg is None and max_deg is None:
        fail(path, "min_deg và max_deg không được cùng null")
    if min_deg is not None and max_deg is not None and min_deg > max_deg:
        fail(f"{path}.min_deg", "không được lớn hơn max_deg")
    return min_deg, max_deg


def _parse_phases(value: object, path: str) -> tuple[str, ...]:
    if not isinstance(value, list) or not value or not all(
        isinstance(phase, str) and phase in PHASES for phase in value
    ):
        fail(path, f"phải là mảng không rỗng thuộc {', '.join(PHASES)}")
    return tuple(value)


def _parse_optional_margin(check: dict[str, object], path: str) -> float | None:
    """Kiểm `margin_deg` tuỳ chọn trên `joint_angle`/`segment_tilt`: thiếu hoặc `null` → `None`, số ∈ [0, 20]."""
    raw_margin = check.get("margin_deg", MISSING)
    if raw_margin is MISSING or raw_margin is None:
        return None
    return expect_degree(raw_margin, f"{path}.margin_deg", MAX_MARGIN_DEGREE)


def _forbid_margin(check: dict[str, object], path: str) -> None:
    """Cấm đặt key `margin_deg` (kể cả `null`) trên `x_alignment`/`knee_valgus`."""
    if check.get("margin_deg", MISSING) is not MISSING:
        fail(f"{path}.margin_deg", "chỉ hỗ trợ trên joint_angle và segment_tilt")


def _parse_joint_angle_check(check: dict[str, object], path: str) -> FormCheck:
    joint = expect_joint(check.get("joint", MISSING), f"{path}.joint")
    mistake_code = expect_mistake_code(check.get("mistake_code", MISSING), f"{path}.mistake_code")
    min_deg, max_deg = _parse_bounds(check, path, MAX_DEGREE)
    phases = _parse_phases(check.get("phases", MISSING), f"{path}.phases")
    severity = expect_one_of(check.get("severity", MISSING), SEVERITIES, f"{path}.severity")
    margin_deg = _parse_optional_margin(check, path)
    return FormCheck(mistake_code, joint, min_deg, max_deg, phases, severity, margin_deg=margin_deg)


def _parse_segment_tilt_check(check: dict[str, object], path: str) -> FormCheck:
    segment = expect_joint_pair(check.get("segment", MISSING), f"{path}.segment")
    mistake_code = expect_mistake_code(check.get("mistake_code", MISSING), f"{path}.mistake_code")
    axis = expect_one_of(check.get("axis", MISSING), TILT_AXES, f"{path}.axis")
    min_deg, max_deg = _parse_bounds(check, path, MAX_TILT_DEGREE)
    phases = _parse_phases(check.get("phases", MISSING), f"{path}.phases")
    severity = expect_one_of(check.get("severity", MISSING), SEVERITIES, f"{path}.severity")
    margin_deg = _parse_optional_margin(check, path)
    start, end = segment
    return FormCheck(
        mistake_code,
        (start, end, end),
        min_deg,
        max_deg,
        phases,
        severity,
        check_type="segment_tilt",
        segment=segment,
        axis=axis,
        margin_deg=margin_deg,
    )


def _parse_x_alignment_check(check: dict[str, object], path: str) -> FormCheck:
    _forbid_margin(check, path)
    points = expect_joint_pair(check.get("points", MISSING), f"{path}.points")
    mistake_code = expect_mistake_code(check.get("mistake_code", MISSING), f"{path}.mistake_code")
    max_ratio = expect_positive_ratio(check.get("max_ratio", MISSING), f"{path}.max_ratio", MAX_ALIGNMENT_RATIO)
    phases = _parse_phases(check.get("phases", MISSING), f"{path}.phases")
    severity = expect_one_of(check.get("severity", MISSING), SEVERITIES, f"{path}.severity")
    first, second = points
    return FormCheck(
        mistake_code,
        (first, second, second),
        None,
        None,
        phases,
        severity,
        check_type="x_alignment",
        points=points,
        max_ratio=max_ratio,
    )


def _parse_knee_valgus_check(check: dict[str, object], path: str) -> FormCheck:
    _forbid_margin(check, path)
    mistake_code = expect_mistake_code(check.get("mistake_code", MISSING), f"{path}.mistake_code")
    min_ratio = expect_positive_ratio(check.get("min_ratio", MISSING), f"{path}.min_ratio", MAX_VALGUS_RATIO)
    phases = _parse_phases(check.get("phases", MISSING), f"{path}.phases")
    severity = expect_one_of(check.get("severity", MISSING), SEVERITIES, f"{path}.severity")
    return FormCheck(
        mistake_code,
        VALGUS_JOINT,
        None,
        None,
        phases,
        severity,
        check_type="knee_valgus",
        min_ratio=min_ratio,
    )


_CHECK_PARSERS: dict[str, Callable[[dict[str, object], str], FormCheck]] = {
    "joint_angle": _parse_joint_angle_check,
    "segment_tilt": _parse_segment_tilt_check,
    "x_alignment": _parse_x_alignment_check,
    "knee_valgus": _parse_knee_valgus_check,
}


def _parse_check(value: object, path: str) -> FormCheck:
    check = expect_object(value, path)
    raw_type = check.get("type", MISSING)
    check_type = "joint_angle" if raw_type is MISSING else expect_one_of(raw_type, CHECK_TYPES, f"{path}.type")
    return _CHECK_PARSERS[check_type](check, path)


def parse_checks(value: object, path: str) -> tuple[FormCheck, ...]:
    """Kiểm và chuyển mảng `checks` của một bài tập sang tuple `FormCheck`."""
    if not isinstance(value, list):
        fail(path, "phải là mảng")
    return tuple(_parse_check(check, f"{path}.{index}") for index, check in enumerate(value))
