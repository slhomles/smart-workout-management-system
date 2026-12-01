"""Schema form và enum vai trò cho upload media bài tập (`POST /exercises/{exercise_id}/media`)."""

from fastapi import Form

from app.models.enums import StrEnum

CAPTION_MAX_LENGTH = 200  # khớp catalog.exercise_media.caption varchar(200)


class ExerciseMediaRole(StrEnum):
    """Vai trò media được phép tải lên ở vòng này (không nhận `video`, xem spec §6 mục 10)."""

    THUMBNAIL = "thumbnail"
    GIF = "gif"
    IMAGE = "image"


class ExerciseMediaUploadForm:
    """Các field form của `POST /exercises/{exercise_id}/media` (gom lại để handler ≤ 4 tham số).

    Dùng làm dependency (`Depends()`): FastAPI đọc từng tham số `Form(...)` của `__init__`,
    lỗi validation báo đúng tên field (`media_role`, `is_primary`, `caption`).
    """

    def __init__(
        self,
        media_role: ExerciseMediaRole = Form(..., description="Vai trò media: thumbnail / gif / image"),
        is_primary: bool = Form(False, description="Đặt làm media chính của vai trò này"),
        caption: str | None = Form(
            None, max_length=CAPTION_MAX_LENGTH, description="Chú thích hiển thị, tối đa 200 ký tự"
        ),
    ) -> None:
        self.media_role = media_role
        self.is_primary = is_primary
        # Chuỗi chỉ toàn khoảng trắng không mang thông tin → lưu null thay vì chuỗi rỗng.
        self.caption = (caption.strip() or None) if caption is not None else None
