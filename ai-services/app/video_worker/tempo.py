"""Tempo của một hiệp và % khung hình đúng form (fe-pose-logic §2.7).

Cài lại đúng `frontend/src/utils/pose/tempo.ts`; công thức khớp view `training.v_set_tempo` và cột
`ai.pose_analyses.correct_form_pct numeric(5,2)`, để số của worker trùng số backend tính lại.
"""

from collections.abc import Callable
from dataclasses import dataclass

from app.video_worker.geometry import round_half_up
from app.video_worker.rep_events import RepEvent


@dataclass(frozen=True)
class TempoSummary:
    """Tempo trung bình mỗi pha (ms), thời gian chịu tải và % rep đủ biên độ; khớp `SetTempoSchema` của backend."""

    rep_count: int
    avg_eccentric_ms: int
    avg_pause_bottom_ms: int
    avg_concentric_ms: int
    avg_pause_top_ms: int
    time_under_tension_ms: int
    full_rom_pct: float


def _rep_duration_ms(rep: RepEvent) -> int:
    return rep.eccentric_ms + rep.pause_bottom_ms + rep.concentric_ms + rep.pause_top_ms


def _rounded_average(reps: list[RepEvent], pick: Callable[[RepEvent], int]) -> int:
    # Giá trị không âm nên làm tròn nửa lên cho cùng kết quả với round(avg(...)) của PostgreSQL.
    return int(round_half_up(sum(pick(rep) for rep in reps) / len(reps)))


def summarize_tempo(reps: list[RepEvent]) -> TempoSummary | None:
    """Tóm tắt tempo các rep của một hiệp; `[]` trả `None` (view không có dòng nào)."""
    count = len(reps)
    if count == 0:
        return None
    full_rom_count = sum(1 for rep in reps if rep.is_full_rom)
    return TempoSummary(
        rep_count=count,
        avg_eccentric_ms=_rounded_average(reps, lambda rep: rep.eccentric_ms),
        avg_pause_bottom_ms=_rounded_average(reps, lambda rep: rep.pause_bottom_ms),
        avg_concentric_ms=_rounded_average(reps, lambda rep: rep.concentric_ms),
        avg_pause_top_ms=_rounded_average(reps, lambda rep: rep.pause_top_ms),
        time_under_tension_ms=sum(_rep_duration_ms(rep) for rep in reps),
        # Nhân trước rồi mới chia để tránh sai số dấu phẩy động khi làm tròn 1 chữ số.
        full_rom_pct=round_half_up(1000 * full_rom_count / count) / 10,
    )


def _is_non_negative_integer(value: object) -> bool:
    # `bool` là lớp con của `int` trong Python nhưng không phải số đếm khung hình.
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return value >= 0
    # Như `Number.isInteger` của JS: `3.0` hợp lệ, `2.5`/NaN/vô hạn thì không.
    return isinstance(value, float) and value.is_integer() and value >= 0


def correct_form_pct(evaluated: int, violating: int) -> float | None:
    """% khung hình đúng form, làm tròn 2 chữ số; `evaluated = 0` trả `None`.

    Ném `ValueError` (tương ứng `RangeError` của JS) khi tham số không phải số nguyên ≥ 0 hoặc
    `violating > evaluated`.
    """
    if not _is_non_negative_integer(evaluated) or not _is_non_negative_integer(violating):
        raise ValueError(f"evaluated ({evaluated}) và violating ({violating}) phải là số nguyên >= 0")
    if violating > evaluated:
        raise ValueError(f"violating ({violating}) lớn hơn evaluated ({evaluated})")
    if evaluated == 0:
        return None
    # Nhân trước rồi mới chia để tránh sai số dấu phẩy động khi làm tròn 2 chữ số.
    return round_half_up(10000 * (evaluated - violating) / evaluated) / 100
