"""Múi giờ hiển thị của agent flow: mặc định giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7).

VM chạy bot để múi giờ hệ thống là UTC, nên mọi giờ trong log, tin Telegram và state
sẽ lệch 7 tiếng nếu dùng giờ máy. Import module này sẽ đặt `TZ` cho cả tiến trình
(và các tiến trình con kế thừa env, như `run_flow.py`, `perm_mcp.py`).

Đổi múi giờ: đặt biến môi trường `FLOW_TZ` (vd `FLOW_TZ=UTC`); để trống thì dùng giờ máy.
Windows không hỗ trợ `time.tzset`, nên giữ nguyên giờ máy (máy cá nhân đã ở giờ VN).
"""

from __future__ import annotations

import datetime as dt
import os
import time

DEFAULT_TZ = "Asia/Ho_Chi_Minh"
STAMP_FORMAT = "%Y-%m-%d %H:%M:%S"


def apply_timezone() -> str | None:
    """Đặt `TZ` cho tiến trình; trả về tên múi giờ đã áp dụng hoặc None nếu giữ giờ máy."""
    tz_name = os.environ.get("FLOW_TZ", DEFAULT_TZ).strip()
    if not tz_name or not hasattr(time, "tzset"):
        return None
    os.environ["TZ"] = tz_name
    time.tzset()
    return tz_name


def clock(epoch: float | int | None) -> str:
    """`HH:MM` nếu là hôm nay, ngược lại `HH:MM dd/mm`; `?` khi không đọc được."""
    try:
        when = dt.datetime.fromtimestamp(float(epoch))  # type: ignore[arg-type]
    except (TypeError, ValueError, OSError, OverflowError):
        return "?"
    return when.strftime("%H:%M") if when.date() == dt.date.today() else when.strftime("%H:%M %d/%m")


def short_stamp(stamp: str | None) -> str:
    """Rút gọn chuỗi `YYYY-mm-dd HH:MM:SS` (cách runner ghi giờ) theo quy tắc của `clock`."""
    try:
        return clock(dt.datetime.strptime(str(stamp), STAMP_FORMAT).timestamp())
    except ValueError:
        return str(stamp or "?")


def now_label() -> str:
    """Giờ hiện tại để in ở đầu tin Telegram, vd `14:05 · 01/12/2026 (giờ VN)`."""
    text = dt.datetime.now().strftime("%H:%M · %d/%m/%Y")
    return f"{text} (giờ VN)" if os.environ.get("TZ") == DEFAULT_TZ else text


apply_timezone()
