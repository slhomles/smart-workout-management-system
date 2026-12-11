"""Cổng biên dung sai (`margin_deg`) dạng hàm thuần có trễ (hysteresis) cho luật tư thế (spec §2.4).

Quy tắc bắt buộc (khớp bản TypeScript của app):
- Khi check đang không vi phạm (`was_active=False`), chỉ vào vi phạm nếu vượt ngưỡng quá `margin_deg`
  (`value < min_deg - m` hoặc `value > max_deg + m`).
- Khi đang vi phạm (`was_active=True`), chỉ thoát khi giá trị quay về trong ngưỡng gốc
  (`min_deg <= value <= max_deg`).
- `margin_deg` là `None` hoặc `0` cho kết quả giống hệt phép so sánh nghiêm ngặt không biên.
- `x_alignment` và `knee_valgus` không áp dụng `margin_deg`, giữ đúng phép so tỷ lệ nghiêm ngặt.
"""

from app.video_worker.rules_schema import FormCheck


def _is_angle_violation(check: FormCheck, value: float, was_active: bool) -> bool:
    offset = 0.0 if was_active or check.margin_deg is None else check.margin_deg
    is_below_min = check.min_deg is not None and value < check.min_deg - offset
    is_above_max = check.max_deg is not None and value > check.max_deg + offset
    return is_below_min or is_above_max


def is_violation(check: FormCheck, value: float, was_active: bool) -> bool:
    """Kiểm tra `value` có vi phạm `check` ở khung hiện tại hay không dựa trên trạng thái `was_active`."""
    if check.check_type in ("joint_angle", "segment_tilt"):
        return _is_angle_violation(check, value, was_active)
    if check.check_type == "x_alignment":
        return check.max_ratio is not None and value > check.max_ratio
    if check.check_type == "knee_valgus":
        return check.min_ratio is not None and value < check.min_ratio
    raise ValueError(f"check_type không hỗ trợ: {check.check_type!r}")
