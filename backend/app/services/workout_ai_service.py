"""
Service Training dành cho module AI (chức năng 6, luồng video 1B).

Module AI không import crud/model của Training (doc 05 §6.3); mọi đọc/ghi hiệp tập đi qua đây.
"""

import uuid
from dataclasses import dataclass

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import DataValidationError, NotFoundError
from app.crud import body as body_crud
from app.crud import workout as crud
from app.models.enums import AddedVia, LogSource, SessionStatus, SetType
from app.models.training import ExerciseSet, SessionExercise, SetRepEvent, WorkoutSession
from app.schemas.base import ErrorDetail
from app.schemas.workout import RepEventInput, RepEventResponse, SetTempoSchema

# Một message cho mọi lý do (không tồn tại / của user khác / buổi xoá mềm) để không lộ dữ liệu (doc 04 §2.4).
_SET_NOT_FOUND = ("exercise_set_not_found", "Không tìm thấy hiệp tập")
_EXERCISE_NOT_FOUND = ("exercise_not_found", "Bài tập không tồn tại")
_STANDALONE_NAME_PREFIX = "Phân tích video — "


@dataclass(frozen=True)
class OwnedSetContext:
    """Ngữ cảnh một hiệp thuộc user: buổi, bài trong buổi và bài tập."""

    set_id: int
    session_exercise_id: uuid.UUID
    session_id: uuid.UUID
    exercise_id: int
    exercise_name: str
    supports_ai_tracking: bool


async def get_owned_set_context(db: AsyncSession, user_id: uuid.UUID, set_id: int) -> OwnedSetContext:
    """Lấy ngữ cảnh hiệp của user; không có/của user khác/buổi xoá mềm → 404 exercise_set_not_found."""
    row = await crud.owned_set_context(db, user_id, set_id)
    if row is None:
        raise NotFoundError(*_SET_NOT_FOUND)
    return OwnedSetContext(**row)


async def create_standalone_ai_set(db: AsyncSession, user_id: uuid.UUID, exercise_id: int) -> OwnedSetContext:
    """Tạo nhanh buổi tập `completed` + bài + hiệp AI cho video upload độc lập từ AI Chỉnh tư thế."""
    exercise = await crud.get_published_exercise(db, exercise_id)
    if exercise is None:
        raise NotFoundError(*_EXERCISE_NOT_FOUND)
    if not exercise["supports_ai_tracking"]:
        raise DataValidationError(
            [ErrorDetail(field="exercise_id", message="Bài tập này chưa hỗ trợ AI phân tích video", code="ai_tracking_not_supported")]
        )
    now = await body_crud.db_now(db)
    session = WorkoutSession(
        user_id=user_id,
        name=f"{_STANDALONE_NAME_PREFIX}{exercise['name']}"[:150],
        status=SessionStatus.COMPLETED,
        started_at=now,
        ended_at=now,
    )
    db.add(session)
    await db.flush()
    se = SessionExercise(session_id=session.id, exercise_id=exercise_id, order_no=1, added_via=AddedVia.MANUAL)
    db.add(se)
    await db.flush()
    exercise_set = ExerciseSet(
        session_exercise_id=se.id,
        set_no=1,
        set_type=SetType.WORKING,
        reps=0,
        source=LogSource.AI_VIDEO,
        completed_at=now,
    )
    db.add(exercise_set)
    await db.flush()
    return OwnedSetContext(
        set_id=exercise_set.id,
        session_exercise_id=se.id,
        session_id=session.id,
        exercise_id=exercise["id"],
        exercise_name=exercise["name"],
        supports_ai_tracking=True,
    )


async def get_set_tempo_and_reps(
    db: AsyncSession, set_id: int
) -> tuple[SetTempoSchema | None, list[RepEventResponse]]:
    """Lấy tempo trung bình (`v_set_tempo`) và danh sách rep chi tiết của một hiệp."""
    row = await crud.set_row(db, set_id)
    tempo = None
    if row is not None and row["rep_count"] is not None:
        tempo = SetTempoSchema(
            rep_count=row["rep_count"],
            avg_eccentric_ms=row["avg_eccentric_ms"],
            avg_pause_bottom_ms=row["avg_pause_bottom_ms"],
            avg_concentric_ms=row["avg_concentric_ms"],
            avg_pause_top_ms=row["avg_pause_top_ms"],
            time_under_tension_ms=row["time_under_tension_ms"],
            full_rom_pct=float(row["full_rom_pct"]),
        )
    events = [RepEventResponse.model_validate(e, from_attributes=True) for e in await crud.rep_events(db, set_id)]
    return tempo, events


async def apply_ai_rep_events(
    db: AsyncSession, set_id: int, rep_events: list[RepEventInput], source: LogSource
) -> None:
    """Thay toàn bộ rep của hiệp bằng rep AI, đặt `reps = len(rep_events)` và `source`; KHÔNG commit.

    `rep_events` rỗng thì không đổi gì. Hiệp không có → 404 exercise_set_not_found.
    `weight_kg` giữ nguyên vì AI không biết mức tạ. Ghi được cả khi buổi đã kết thúc (gửi video từ lịch sử).
    """
    if not rep_events:
        return
    exercise_set = await crud.lock_set(db, set_id)
    if exercise_set is None:
        raise NotFoundError(*_SET_NOT_FOUND)
    # Xoá trước rồi chèn lại, để rep mới không trùng pk_set_rep_events (set_id, rep_no).
    await crud.delete_rep_events(db, set_id)
    db.add_all([SetRepEvent(set_id=set_id, **event.model_dump()) for event in rep_events])
    exercise_set.reps = len(rep_events)
    exercise_set.source = source
    await db.flush()
