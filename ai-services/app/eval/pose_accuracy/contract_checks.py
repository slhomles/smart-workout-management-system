"""Hàm kiểm hợp đồng dùng chung cho `sw-metrics/v1` và `sw-compare/v1` (tái sử dụng `pose_data.checks`)."""

from collections.abc import Sequence

from app.eval.pose_data.checks import (
    expect_finite_number,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import fail

NumberBounds = tuple[float | None, float | None]
UNIT_BOUNDS: NumberBounds = (0.0, 1.0)
NONNEG_BOUNDS: NumberBounds = (0.0, None)


def expect_bool(value: object, path: str) -> bool:
    """Kiểm giá trị là kiểu `bool` thật (không chấp nhận số hoặc chuỗi)."""
    if not isinstance(value, bool):
        fail(path, "phải là boolean")
    return value


def expect_exact_str(value: object, expected: str, path: str) -> str:
    """Kiểm giá trị là chuỗi khớp chính xác `expected`."""
    if not isinstance(value, str) or value != expected:
        fail(path, f'phải bằng "{expected}"')
    return value


def expect_nullable_str(value: object, path: str, *, allow_empty: bool = False) -> str | None:
    """Kiểm giá trị là `None` hoặc chuỗi (mặc định cấm chuỗi rỗng)."""
    if value is None:
        return None
    return expect_str(value, path, allow_empty=allow_empty)


def expect_nullable_number(
    value: object,
    path: str,
    *,
    min_value: float | None = None,
    max_value: float | None = None,
) -> float | None:
    """Kiểm giá trị là `None` hoặc số hữu hạn nằm trong biên `[min_value, max_value]` nếu chỉ định."""
    if value is None:
        return None
    number = expect_finite_number(value, path)
    if min_value is not None and number < min_value:
        fail(path, f"phải lớn hơn hoặc bằng {min_value}")
    if max_value is not None and number > max_value:
        fail(path, f"phải nhỏ hơn hoặc bằng {max_value}")
    return number


def expect_ci(
    value: object,
    path: str,
    *,
    min_value: float | None = None,
    max_value: float | None = None,
) -> dict[str, float | None]:
    """Kiểm object CI `{value, lo, hi}`; yêu cầu `lo` và `hi` cùng null hoặc `lo <= hi`."""
    obj = expect_object(value, path)
    val = expect_nullable_number(
        require_key(obj, "value", f"{path}.value"),
        f"{path}.value",
        min_value=min_value,
        max_value=max_value,
    )
    lo = expect_nullable_number(
        require_key(obj, "lo", f"{path}.lo"),
        f"{path}.lo",
        min_value=min_value,
        max_value=max_value,
    )
    hi = expect_nullable_number(
        require_key(obj, "hi", f"{path}.hi"),
        f"{path}.hi",
        min_value=min_value,
        max_value=max_value,
    )
    if (lo is None) != (hi is None):
        fail(f"{path}.lo", "lo và hi phải cùng null hoặc cùng là số")
    if lo is not None and hi is not None and lo > hi:
        fail(f"{path}.lo", "lo phải nhỏ hơn hoặc bằng hi")
    return {"value": val, "lo": lo, "hi": hi}


def expect_nullable_pair(value: object, path: str) -> list[float] | None:
    """Kiểm giá trị là `None` hoặc mảng đúng 2 số hữu hạn `[lo, hi]` với `lo <= hi`."""
    if value is None:
        return None
    items = expect_list(value, path, length=2)
    lo = expect_finite_number(items[0], f"{path}[0]")
    hi = expect_finite_number(items[1], f"{path}[1]")
    if lo > hi:
        fail(path, "phần tử đầu phải nhỏ hơn hoặc bằng phần tử sau")
    return [lo, hi]


def expect_named_values(
    value: object,
    path: str,
    names: Sequence[str],
    bounds: NumberBounds | None = None,
) -> dict[str, float | None]:
    """Kiểm object chứa đủ mọi khoá trong `names` ánh xạ sang số hữu hạn hoặc null; bỏ qua khoá thừa."""
    obj = expect_object(value, path)
    min_val, max_val = (None, None) if bounds is None else bounds
    return {
        name: expect_nullable_number(
            require_key(obj, name, f"{path}.{name}"),
            f"{path}.{name}",
            min_value=min_val,
            max_value=max_val,
        )
        for name in names
    }
