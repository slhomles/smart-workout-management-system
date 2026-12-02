"""Nhận xét tiếng Việt tất định cho kết quả phân tích video (spec ai-video-worker §6 ý 5).

Dùng `mistake_code` thay cho tên lỗi tiếng Việt vì tên nằm ở `catalog.exercise_mistakes`, ai-services không vào DB.
"""

from app.video_worker.rep_events import RepEvent
from app.video_worker.tempo import summarize_tempo

# Giới hạn `feedback_summary` của `VideoJobWorkerResult` phía backend (spec §6 ý 9).
MAX_FEEDBACK_LENGTH = 2000
MAX_ISOMETRIC_FEEDBACK_LENGTH = 500
NO_REP_MESSAGE = "Không đếm được rep nào. Hãy quay ngang người và giữ toàn thân trong khung hình."
NO_HOLD_MESSAGE = "Không nhận diện được tư thế giữ. Hãy giữ toàn thân trong khung hình."
NO_MISTAKE_MESSAGE = " Không phát hiện lỗi tư thế."
STABLE_FORM_MESSAGE = " Tư thế ổn định."


def _format_seconds(ms: int) -> str:
    """Mili giây thành giây 1 chữ số thập phân, dấu phẩy kiểu Việt; làm tròn nửa lên bằng số nguyên."""
    tenths = (ms + 50) // 100
    return f"{tenths // 10},{tenths % 10}"


def _mistakes_sentence(violation_frames: dict[str, int]) -> str:
    if not violation_frames:
        return NO_MISTAKE_MESSAGE
    # Lỗi xuất hiện nhiều khung hình nhất lên trước; bằng nhau thì theo mã để kết quả tất định.
    ordered = sorted(violation_frames.items(), key=lambda item: (-item[1], item[0]))
    parts = ", ".join(f"{code} ({count} khung hình)" for code, count in ordered)
    return f" Lỗi tư thế: {parts}."


def build_feedback(reps: list[RepEvent], violation_frames: dict[str, int]) -> str:
    """Nhận xét gồm số rep, tempo trung bình và lỗi tư thế theo số khung hình; dài tối đa 2000 ký tự."""
    tempo = summarize_tempo(reps)
    if tempo is None:
        return NO_REP_MESSAGE
    full_rom_count = sum(1 for rep in reps if rep.is_full_rom)
    summary = (
        f"Đếm được {tempo.rep_count} rep ({full_rom_count} rep đủ biên độ). "
        f"Tempo trung bình: hạ {_format_seconds(tempo.avg_eccentric_ms)} giây, "
        f"lên {_format_seconds(tempo.avg_concentric_ms)} giây."
    )
    return (summary + _mistakes_sentence(violation_frames))[:MAX_FEEDBACK_LENGTH]


def build_isometric_feedback(hold_ms: int, mistake_frames: dict[str, int]) -> str:
    """Nhận xét cho bài giữ tĩnh gồm thời gian giữ và lỗi tư thế theo số khung hình; dài tối đa 500 ký tự."""
    if hold_ms <= 0:
        return NO_HOLD_MESSAGE
    summary = f"Giữ tư thế trong {_format_seconds(hold_ms)} giây."
    tail = _mistakes_sentence(mistake_frames) if mistake_frames else STABLE_FORM_MESSAGE
    return (summary + tail)[:MAX_ISOMETRIC_FEEDBACK_LENGTH]
