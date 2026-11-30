"""Truy vấn bảng `auth.audit_logs` (không chứa nghiệp vụ)."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.models.auth import AuditLog


async def add_audit_log(db: AsyncSession, log: AuditLog) -> AuditLog:
    """Thêm một dòng nhật ký audit vào session và flush (không commit)."""
    db.add(log)
    await db.flush()
    return log
