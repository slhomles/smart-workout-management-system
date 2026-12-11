"""Hàm kiểm nguyên tố dùng chung cho các validator contract trong `app.eval.pose_data`."""

import math

from app.eval.pose_data.errors import fail


def require_key(obj: dict[str, object], key: str, path: str | None = None) -> object:
    """Lấy giá trị của `key` bắt buộc trong object; thiếu key thì ném `EvalContractError`."""
    field_path = key if path is None else path
    if key not in obj:
        fail(field_path, "thiếu trường bắt buộc")
    return obj[key]


def as_number(value: object) -> float | None:
    """Chuyển `int`/`float` sang `float`; trả `None` cho `bool` và mọi kiểu khác."""
    # `bool` là lớp con của `int` trong Python nhưng là boolean trong JSON, nên không tính là số.
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def expect_object(value: object, path: str) -> dict[str, object]:
    """Kiểm giá trị là JSON object (`dict`)."""
    if not isinstance(value, dict):
        fail(path, "phải là object")
    return value


def expect_str(value: object, path: str, *, allow_empty: bool = False) -> str:
    """Kiểm giá trị là chuỗi; mặc định cấm chuỗi rỗng hoặc chỉ khoảng trắng."""
    if not isinstance(value, str):
        fail(path, "phải là chuỗi")
    if not allow_empty and not value.strip():
        fail(path, "không được rỗng")
    return value


def expect_int(value: object, path: str, *, min_value: int | None = None) -> int:
    """Kiểm giá trị là số nguyên (loại `bool`) và không nhỏ hơn `min_value` nếu có."""
    if isinstance(value, bool) or not isinstance(value, int):
        fail(path, "phải là số nguyên")
    if min_value is not None and value < min_value:
        fail(path, f"phải lớn hơn hoặc bằng {min_value}")
    return value


def expect_finite_number(value: object, path: str) -> float:
    """Kiểm giá trị là số hữu hạn (loại `bool`, `NaN`, `±inf`)."""
    number = as_number(value)
    if number is None or not math.isfinite(number):
        fail(path, "phải là số hữu hạn")
    return number


def expect_enum(value: object, options: tuple[str, ...], path: str) -> str:
    """Kiểm giá trị là chuỗi thuộc tập `options`."""
    if not isinstance(value, str) or value not in options:
        fail(path, f"phải là một trong {', '.join(options)}")
    return value


def expect_list(value: object, path: str, *, length: int | None = None) -> list[object]:
    """Kiểm giá trị là mảng (`list`) và khớp độ dài `length` nếu chỉ định."""
    if not isinstance(value, list):
        fail(path, "phải là mảng")
    if length is not None and len(value) != length:
        fail(path, f"phải có đúng {length} phần tử")
    return value


def expect_number_in_range(
    value: object, path: str, *, min_value: float, max_value: float
) -> float:
    """Kiểm giá trị là số hữu hạn nằm trong đoạn `[min_value, max_value]`."""
    number = expect_finite_number(value, path)
    if number < min_value or number > max_value:
        fail(path, f"phải nằm trong khoảng [{min_value}, {max_value}]")
    return number


def expect_optional_int(
    value: object, path: str, *, min_value: int | None = None
) -> int | None:
    """Kiểm giá trị là `None` hoặc số nguyên (loại `bool`) không nhỏ hơn `min_value`."""
    return None if value is None else expect_int(value, path, min_value=min_value)


def expect_optional_finite_number(value: object, path: str) -> float | None:
    """Kiểm giá trị là `None` hoặc số hữu hạn (loại `bool`, `NaN`, `±inf`)."""
    return None if value is None else expect_finite_number(value, path)
