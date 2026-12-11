"""Ghi nhận từng đợt lỗi tư thế theo thời gian để lưu bảng `ai.posture_issues`."""

from collections.abc import Sequence
from dataclasses import dataclass
from typing import Literal

from app.video_worker.form_check import PoseViolation
from app.video_worker.rep_events import RepEvent
from app.video_worker.rules import FormCheck

IssueSeverity = Literal["info", "warning", "critical"]

MAX_POSTURE_ISSUES = 500
_ANGLE_CHECK_TYPES = frozenset({"joint_angle", "segment_tilt"})
_VALID_SEVERITIES = frozenset({"info", "warning", "critical"})


@dataclass(frozen=True)
class PostureIssueEvent:
    """Một lỗi tư thế được phát hiện tại mốc thời gian cụ thể trong video."""

    mistake_code: str
    rep_no: int | None
    offset_ms: int
    frame_index: int | None
    severity: IssueSeverity
    measured_angle_deg: float | None

    def to_dict(self) -> dict[str, object]:
        return {
            "mistake_code": self.mistake_code,
            "rep_no": self.rep_no,
            "offset_ms": self.offset_ms,
            "frame_index": self.frame_index,
            "severity": self.severity,
            "measured_angle_deg": self.measured_angle_deg,
        }


@dataclass(frozen=True)
class _RawEpisode:
    mistake_code: str
    offset_ms: int
    frame_index: int
    severity: IssueSeverity
    measured_angle_deg: float | None


def _normalize_severity(raw: str) -> IssueSeverity:
    if raw in _VALID_SEVERITIES:
        return raw  # type: ignore[return-value]
    return "warning"


def _rep_end_ms(rep: RepEvent) -> int:
    return rep.start_offset_ms + rep.eccentric_ms + rep.pause_bottom_ms + rep.concentric_ms + rep.pause_top_ms


def _find_rep_no(offset_ms: int, reps: Sequence[RepEvent]) -> int | None:
    for rep in reps:
        if rep.start_offset_ms <= offset_ms <= _rep_end_ms(rep):
            return rep.rep_no
    return None


def _partial_rom_issues(reps: Sequence[RepEvent], partial_code: str | None) -> list[PostureIssueEvent]:
    if not partial_code:
        return []
    issues: list[PostureIssueEvent] = []
    for rep in reps:
        if rep.is_full_rom:
            continue
        issues.append(
            PostureIssueEvent(
                mistake_code=partial_code,
                rep_no=rep.rep_no,
                offset_ms=rep.start_offset_ms + rep.eccentric_ms,
                frame_index=None,
                severity="warning",
                measured_angle_deg=rep.min_joint_angle_deg,
            )
        )
    return issues


class IssueTracker:
    """Gom các frame vi phạm liên tiếp cùng `mistake_code` thành một sự kiện lỗi gọn cho DB."""

    def __init__(self, checks: Sequence[FormCheck]) -> None:
        self._angle_codes = frozenset(c.mistake_code for c in checks if c.check_type in _ANGLE_CHECK_TYPES)
        self._open_codes: frozenset[str] = frozenset()
        self._episodes: list[_RawEpisode] = []

    def reset(self) -> None:
        self._open_codes = frozenset()

    def record(self, frame_index: int, offset_ms: int, violations: Sequence[PoseViolation]) -> None:
        """Ghi nhận vi phạm ở frame hiện tại; chỉ mở sự kiện mới khi mã lỗi mới xuất hiện."""
        current_codes: set[str] = set()
        for violation in violations:
            code = violation.mistake_code
            current_codes.add(code)
            if code in self._open_codes or len(self._episodes) >= MAX_POSTURE_ISSUES:
                continue
            angle = violation.measured_angle_deg if code in self._angle_codes else None
            if angle is not None and not (0.0 <= angle <= 360.0):
                angle = None
            self._episodes.append(
                _RawEpisode(
                    mistake_code=code,
                    offset_ms=max(0, offset_ms),
                    frame_index=max(0, frame_index),
                    severity=_normalize_severity(violation.severity),
                    measured_angle_deg=angle,
                )
            )
        self._open_codes = frozenset(current_codes)

    def finish(
        self, reps: Sequence[RepEvent], partial_mistake_code: str | None = None
    ) -> list[PostureIssueEvent]:
        """Gắn `rep_no` theo mốc thời gian rep cuối cùng và bổ sung lỗi thiếu biên độ ROM."""
        events = [
            PostureIssueEvent(
                mistake_code=ep.mistake_code,
                rep_no=_find_rep_no(ep.offset_ms, reps),
                offset_ms=ep.offset_ms,
                frame_index=ep.frame_index,
                severity=ep.severity,
                measured_angle_deg=ep.measured_angle_deg,
            )
            for ep in self._episodes
        ]
        events.extend(_partial_rom_issues(reps, partial_mistake_code))
        events.sort(key=lambda item: (item.offset_ms, item.frame_index or 0, item.mistake_code))
        return events[:MAX_POSTURE_ISSUES]
