"""Dựng `RepEvent` (khớp `RepEventInput` của backend) từ các mốc thời gian của FSM (fe-pose-logic §2.5).

Cài lại đúng `frontend/src/utils/pose/rep-events.ts`: gán pha theo `first_phase`, mọi field `*_ms` làm tròn nửa lên
thành `int` như `Math.round`.
"""

from dataclasses import asdict, dataclass, replace

from app.video_worker.geometry import round_half_up
from app.video_worker.rules import RepRule


@dataclass(frozen=True)
class RepEvent:
    """Một rep; field trùng `RepEventInput` của backend (`backend/app/schemas/workout.py`)."""

    rep_no: int
    start_offset_ms: int
    eccentric_ms: int
    pause_bottom_ms: int
    concentric_ms: int
    pause_top_ms: int
    min_joint_angle_deg: float | None
    max_joint_angle_deg: float | None
    is_full_rom: bool

    def to_dict(self) -> dict[str, object]:
        """Dict 9 key, dùng làm phần tử `rep_events` gửi backend."""
        return asdict(self)


@dataclass(frozen=True)
class RepTiming:
    """Thời lượng ba đoạn của một rep (ms): ra khỏi S, nghỉ ở O, quay về S."""

    phase1: float
    pause_o: float
    phase2: float


@dataclass(frozen=True)
class RepEventParts:
    """Dữ liệu FSM thu được khi một rep hoàn tất, trước khi gán pha."""

    rep_no: int
    start_offset_ms: float
    timing: RepTiming
    min_joint_angle_deg: float
    max_joint_angle_deg: float
    is_full_rom: bool


def to_ms(value: float) -> int:
    """Làm tròn nửa lên thành mili giây nguyên, như `Math.round` của bản TypeScript."""
    return int(round_half_up(value))


def build_rep_event(rule: RepRule, parts: RepEventParts) -> RepEvent:
    """Rep mới hoàn tất có `pauseS = 0`; giá trị thật được gán khi rep sau rời S (`with_pause_s`)."""
    phase1 = to_ms(parts.timing.phase1)
    pause_o = to_ms(parts.timing.pause_o)
    phase2 = to_ms(parts.timing.phase2)
    is_eccentric_first = rule.first_phase == "eccentric"
    return RepEvent(
        rep_no=parts.rep_no,
        start_offset_ms=to_ms(parts.start_offset_ms),
        eccentric_ms=phase1 if is_eccentric_first else phase2,
        pause_bottom_ms=pause_o if is_eccentric_first else 0,
        concentric_ms=phase2 if is_eccentric_first else phase1,
        pause_top_ms=0 if is_eccentric_first else pause_o,
        min_joint_angle_deg=parts.min_joint_angle_deg,
        max_joint_angle_deg=parts.max_joint_angle_deg,
        is_full_rom=parts.is_full_rom,
    )


def with_pause_s(rule: RepRule, event: RepEvent, pause_s: float) -> RepEvent:
    """Bản sao của `event` với pha nghỉ ở vị trí bắt đầu gán vào đúng field theo `first_phase`."""
    pause = to_ms(pause_s)
    if rule.first_phase == "eccentric":
        return replace(event, pause_top_ms=pause)
    return replace(event, pause_bottom_ms=pause)
