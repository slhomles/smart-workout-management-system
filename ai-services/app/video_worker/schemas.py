"""Hợp đồng dữ liệu worker ↔ backend (06-ai-contracts §3.2), chép đúng field và giới hạn của backend.

Nguồn: `backend/app/schemas/video_job.py` (`ClaimedVideoJobResponse`, `VideoJobWorkerResult`) và
`backend/app/schemas/workout.py` (`RepEventInput`). Đặt ở đây thay vì `app/contracts.py` vì đó là file core
(spec ai-video-worker §6 ý 9); test AVW-19 so tập field với backend bằng `ast` để hai phía không lệch nhau.
"""

import uuid
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

INT_MAX = 2147483647
SMALLINT_MAX = 32767
MAX_POSTURE_ISSUES = 500
IssueSeverity = Literal["info", "warning", "critical"]


class ClaimedJob(BaseModel):
    """Job worker vừa nhận từ `POST …/claim`: đủ ngữ cảnh để tải video gốc và chọn luật theo bài tập."""

    job_id: uuid.UUID
    set_id: int
    exercise_id: int
    exercise_slug: str
    attempt_count: int
    source_video_content_type: str


class RepEventInput(BaseModel):
    """Một rep FSM ghi nhận: số mili giây từng pha và biên độ góc khớp (khớp CHECK 06_training.sql)."""

    rep_no: int = Field(..., gt=0)
    start_offset_ms: int = Field(..., ge=0)
    eccentric_ms: int = Field(..., ge=0)
    pause_bottom_ms: int = Field(0, ge=0)
    concentric_ms: int = Field(..., ge=0)
    pause_top_ms: int = Field(0, ge=0)
    min_joint_angle_deg: float | None = Field(None, ge=0, le=180)
    max_joint_angle_deg: float | None = Field(None, ge=0, le=180)
    is_full_rom: bool = True

    @model_validator(mode="after")
    def _angles(self) -> "RepEventInput":
        if (
            self.min_joint_angle_deg is not None
            and self.max_joint_angle_deg is not None
            and self.max_joint_angle_deg < self.min_joint_angle_deg
        ):
            raise ValueError("max_joint_angle_deg phải ≥ min_joint_angle_deg")
        return self


class WorkerPostureIssue(BaseModel):
    """Một lỗi tư thế worker phát hiện theo mã lỗi bài tập (khớp backend `WorkerPostureIssue`)."""

    mistake_code: str = Field(..., min_length=1, max_length=64)
    rep_no: int | None = Field(None, ge=1, le=SMALLINT_MAX)
    offset_ms: int = Field(..., ge=0, le=INT_MAX)
    frame_index: int | None = Field(None, ge=0, le=INT_MAX)
    severity: IssueSeverity = "warning"
    measured_angle_deg: float | None = Field(None, ge=0, le=360)


class VideoJobWorkerResult(BaseModel):
    """Kết quả phân tích gửi trong part `result` của `POST …/result` (không có `result_video_media_id`)."""

    model_name: str = Field(..., min_length=1, max_length=50)
    model_version: str = Field(..., min_length=1, max_length=50)
    overall_score: float | None = Field(None, ge=0, le=100)
    correct_form_pct: float | None = Field(None, ge=0, le=100)
    feedback_summary: str | None = Field(None, max_length=2000)
    rep_events: list[RepEventInput] = Field(default_factory=list, max_length=1000)
    posture_issues: list[WorkerPostureIssue] = Field(default_factory=list, max_length=MAX_POSTURE_ISSUES)

    # field_validator (không phải model_validator) để `loc` của lỗi chỉ đúng `rep_events`, như backend.
    @field_validator("rep_events")
    @classmethod
    def _rep_no_continuous(cls, rep_events: list[RepEventInput]) -> list[RepEventInput]:
        numbers = sorted(rep.rep_no for rep in rep_events)
        if numbers != list(range(1, len(numbers) + 1)):
            raise ValueError("rep_no phải liên tục từ 1 và không trùng")
        return rep_events

    # Field `model_name`/`model_version` đặt theo cột DB; tắt cảnh báo trùng tiền tố `model_` của Pydantic.
    model_config = ConfigDict(protected_namespaces=())
