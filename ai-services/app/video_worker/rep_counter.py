"""Máy trạng thái đếm rep (fe-pose-logic §2.5; spec ai-video-worker §6 ý 3).

Cài lại đúng `frontend/src/utils/pose/rep-counter.ts`: mỗi mốc thời gian lấy đúng `t_ms` của mẫu gây chuyển trạng
thái, không nội suy, để số của worker trùng số của app.
"""

from collections.abc import Callable
from dataclasses import dataclass, field

from app.video_worker.rep_events import RepEvent, RepEventParts, RepTiming, build_rep_event, with_pause_s
from app.video_worker.rep_zones import (
    ValidSample,
    Zone,
    assert_valid_thresholds,
    is_more_extreme,
    is_past_partial,
    to_valid_sample,
    zone_of,
)
from app.video_worker.rules import RepRule

__all__ = ["RepCounter", "RepEvent", "RepUpdate", "phase_of"]


@dataclass(frozen=True)
class RepUpdate:
    """Kết quả một lần `update`; `partial_mistake_code` chỉ khác `None` ở lần hoàn tất rep thiếu biên độ."""

    state: str
    phase: str | None
    rep_count: int
    completed_rep: RepEvent | None
    partial_mistake_code: str | None


@dataclass
class _Context:
    """Trạng thái nội bộ của một counter; `reset()` thay bằng context mới."""

    state: str = "idle"
    t0: float | None = None
    last_t: float | None = None
    leave_s: float = 0
    enter_o: float = 0
    leave_o: float = 0
    min_angle: float = 0
    max_angle: float = 0
    turn_t: float = 0
    turn_angle: float = 0
    has_passed_partial: bool = False
    last_enter_s: float | None = None
    reps: list[RepEvent] = field(default_factory=list)


@dataclass(frozen=True)
class _Completion:
    enter_s: float
    timing: RepTiming
    is_full_rom: bool


_Transition = Callable[[_Context, RepRule, Zone, ValidSample], RepEvent | None]


def phase_of(state: str, rule: RepRule) -> str | None:
    """Pha của trạng thái FSM theo `first_phase` của bài; `idle` là `None`."""
    is_eccentric_first = rule.first_phase == "eccentric"
    phases: dict[str, str | None] = {
        "idle": None,
        "at_start": "top" if is_eccentric_first else "bottom",
        "moving_out": rule.first_phase,
        "at_end": "bottom" if is_eccentric_first else "top",
        "moving_back": "concentric" if is_eccentric_first else "eccentric",
    }
    return phases[state]


def _track_range(ctx: _Context, angle: float) -> None:
    ctx.min_angle = min(ctx.min_angle, angle)
    ctx.max_angle = max(ctx.max_angle, angle)


def _track_outward(ctx: _Context, rule: RepRule, sample: ValidSample) -> None:
    """Giữ mẫu cực trị ĐẦU TIÊN của lần ra (tTurn) và đánh dấu đã vượt partial, cho rep thiếu biên độ."""
    if is_more_extreme(sample.angle_deg, ctx.turn_angle, rule):
        ctx.turn_t = sample.t_ms
        ctx.turn_angle = sample.angle_deg
    if is_past_partial(sample.angle_deg, rule):
        ctx.has_passed_partial = True


def _set_last_pause(ctx: _Context, rule: RepRule, pause_s: float) -> None:
    if ctx.reps:
        ctx.reps[-1] = with_pause_s(rule, ctx.reps[-1], pause_s)


def _update_previous_pause(ctx: _Context, rule: RepRule, leave_s: float) -> None:
    """Nghỉ ở S của rep trước = leaveS(n+1) − enterS(n); lần rời S sau (kể cả sau nhiễu) ghi đè."""
    if ctx.last_enter_s is not None:
        _set_last_pause(ctx, rule, leave_s - ctx.last_enter_s)


def _leave_start(ctx: _Context, rule: RepRule, zone: Zone, sample: ValidSample) -> None:
    t_ms, angle = sample.t_ms, sample.angle_deg
    ctx.leave_s = t_ms
    ctx.min_angle = angle
    ctx.max_angle = angle
    ctx.turn_t = t_ms
    ctx.turn_angle = angle
    ctx.has_passed_partial = is_past_partial(angle, rule)
    _update_previous_pause(ctx, rule, t_ms)
    if zone == "opposite":
        ctx.enter_o = t_ms
        ctx.state = "at_end"
        return
    ctx.state = "moving_out"


def _record_rep(ctx: _Context, rule: RepRule, completion: _Completion) -> RepEvent:
    parts = RepEventParts(
        rep_no=len(ctx.reps) + 1,
        start_offset_ms=ctx.leave_s - (ctx.leave_s if ctx.t0 is None else ctx.t0),
        timing=completion.timing,
        min_joint_angle_deg=ctx.min_angle,
        max_joint_angle_deg=ctx.max_angle,
        is_full_rom=completion.is_full_rom,
    )
    event = build_rep_event(rule, parts)
    ctx.reps.append(event)
    ctx.last_enter_s = completion.enter_s
    ctx.state = "at_start"
    return event


def _complete_full_rep(ctx: _Context, rule: RepRule, enter_s: float) -> RepEvent:
    timing = RepTiming(ctx.enter_o - ctx.leave_s, ctx.leave_o - ctx.enter_o, enter_s - ctx.leave_o)
    return _record_rep(ctx, rule, _Completion(enter_s, timing, is_full_rom=True))


def _complete_partial_rep(ctx: _Context, rule: RepRule, enter_s: float) -> RepEvent:
    timing = RepTiming(ctx.turn_t - ctx.leave_s, 0, enter_s - ctx.turn_t)
    return _record_rep(ctx, rule, _Completion(enter_s, timing, is_full_rom=False))


def _from_idle(ctx: _Context, _rule: RepRule, zone: Zone, _sample: ValidSample) -> RepEvent | None:
    if zone == "start":
        ctx.state = "at_start"
    return None


def _from_at_start(ctx: _Context, rule: RepRule, zone: Zone, sample: ValidSample) -> RepEvent | None:
    if zone != "start":
        _leave_start(ctx, rule, zone, sample)
    return None


def _from_moving_out(ctx: _Context, rule: RepRule, zone: Zone, sample: ValidSample) -> RepEvent | None:
    _track_range(ctx, sample.angle_deg)
    if zone == "opposite":
        ctx.enter_o = sample.t_ms
        ctx.state = "at_end"
        return None
    if zone == "start":
        if ctx.has_passed_partial:
            return _complete_partial_rep(ctx, rule, sample.t_ms)
        # Chưa vượt partial: nhiễu, không đếm; lần rời S sau ghi đè leaveS. Nhiễu không phải rep sau nên rep cuối
        # vẫn là rep cuối: pauseS về 0 cho tới lần rời S thật (fe-pose-logic §2.5, §6 ý 7).
        _set_last_pause(ctx, rule, 0)
        ctx.state = "at_start"
        return None
    _track_outward(ctx, rule, sample)
    return None


def _from_at_end(ctx: _Context, rule: RepRule, zone: Zone, sample: ValidSample) -> RepEvent | None:
    _track_range(ctx, sample.angle_deg)
    if zone == "opposite":
        return None
    ctx.leave_o = sample.t_ms
    if zone == "start":
        return _complete_full_rep(ctx, rule, sample.t_ms)
    ctx.state = "moving_back"
    return None


def _from_moving_back(ctx: _Context, rule: RepRule, zone: Zone, sample: ValidSample) -> RepEvent | None:
    _track_range(ctx, sample.angle_deg)
    # Quay lại O: enterO giữ nguyên, leaveO sẽ ghi lại ở lần rời O sau cùng.
    if zone == "opposite":
        ctx.state = "at_end"
    if zone == "start":
        return _complete_full_rep(ctx, rule, sample.t_ms)
    return None


_TRANSITIONS: dict[str, _Transition] = {
    "idle": _from_idle,
    "at_start": _from_at_start,
    "moving_out": _from_moving_out,
    "at_end": _from_at_end,
    "moving_back": _from_moving_back,
}


class RepCounter:
    """Bộ đếm rep của một set; ném `ValueError` khi ngưỡng của `rule` sai (fe-pose-logic §2.5)."""

    def __init__(self, rule: RepRule) -> None:
        assert_valid_thresholds(rule)
        self._rule = rule
        self._ctx = _Context()

    def update(self, t_ms: float, angle_deg: float | None) -> RepUpdate:
        """Đưa một mẫu vào FSM; mẫu không hợp lệ hoặc lùi thời gian bị bỏ qua (trả trạng thái hiện tại)."""
        ctx = self._ctx
        sample = to_valid_sample(t_ms, angle_deg, ctx.last_t)
        if sample is None:
            return self._to_update(None)
        ctx.last_t = sample.t_ms
        if ctx.t0 is None:
            ctx.t0 = sample.t_ms
        completed = _TRANSITIONS[ctx.state](ctx, self._rule, zone_of(sample.angle_deg, self._rule), sample)
        return self._to_update(completed)

    def reps(self) -> list[RepEvent]:
        """Bản sao danh sách rep hiện tại (`RepEvent` bất biến nên chỉ cần chép list)."""
        return list(self._ctx.reps)

    def reset(self) -> None:
        """Về `idle`, xoá `t0` và danh sách rep."""
        self._ctx = _Context()

    def _to_update(self, completed: RepEvent | None) -> RepUpdate:
        is_partial_rep = completed is not None and not completed.is_full_rom
        return RepUpdate(
            state=self._ctx.state,
            phase=phase_of(self._ctx.state, self._rule),
            rep_count=len(self._ctx.reps),
            completed_rep=completed,
            partial_mistake_code=self._rule.partial_mistake_code if is_partial_rep else None,
        )
