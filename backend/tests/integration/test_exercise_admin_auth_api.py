"""Integration test ma trận xác thực/phân quyền cho 7 endpoint ghi bài tập (ADEX-23, ADEX-24)."""

import io
import uuid
from pathlib import Path
from typing import Any, NamedTuple

import pytest
from httpx import AsyncClient, Response
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from tests.conftest import persona_id

EXERCISES_URL = "/api/v1/exercises"
ADMIN_UUID = uuid.UUID(persona_id(1))


class WriteCall(NamedTuple):
    """Mô tả một lệnh gọi endpoint ghi bài tập để chạy ma trận xác thực/phân quyền."""

    id: str
    method: str
    path_suffix: str
    body_kind: str


_WRITE_CALLS: list[WriteCall] = [
    WriteCall("create", "POST", "", "create"),
    WriteCall("update", "PATCH", "/{draft}", "update"),
    WriteCall("delete", "DELETE", "/{draft}", "none"),
    WriteCall("publish", "POST", "/{draft}/publish", "none"),
    WriteCall("archive", "POST", "/{draft}/archive", "none"),
    WriteCall("media_upload", "POST", "/{draft}/media", "media"),
    WriteCall("media_delete", "DELETE", "/{draft}/media/{media_id}", "none"),
]


def _err(res: Response, status: int, code: str) -> dict[str, Any]:
    """Kiểm tra format lỗi chuẩn và trả về object `error`."""
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "details", "request_id"}
    assert body["error"]["code"] == code
    return body["error"]


class AuthTestEnv(NamedTuple):
    """Nhóm fixture dùng chung (`client`, `db`, `local_storage`) cho ma trận kiểm tra quyền."""

    client: AsyncClient
    db: AsyncSession
    storage_dir: Path


@pytest.fixture
def local_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Chuyển storage sang thư mục tạm để không chạm S3 hay dữ liệu thật."""
    monkeypatch.setattr(get_settings(), "STORAGE_BACKEND", "local")
    monkeypatch.setattr(get_settings(), "LOCAL_STORAGE_DIR", str(tmp_path))
    return tmp_path


@pytest.fixture
def auth_env(client: AsyncClient, db: AsyncSession, local_storage: Path) -> AuthTestEnv:
    """Gom `client`, `db` và `local_storage` cho các test ma trận xác thực/phân quyền."""
    return AuthTestEnv(client=client, db=db, storage_dir=local_storage)


def _make_png(width: int = 64, height: int = 48) -> bytes:
    """Tạo file PNG hợp lệ bằng Pillow."""
    buf = io.BytesIO()
    Image.new("RGB", (width, height), "red").save(buf, "PNG")
    return buf.getvalue()


async def _difficulty_id(db: AsyncSession, code: str) -> int:
    """Đọc ID mức độ khó từ `catalog.difficulty_levels` theo `code`."""
    value = await db.scalar(text("SELECT id FROM catalog.difficulty_levels WHERE code = :code"), {"code": code})
    assert value is not None, f"không có difficulty_levels.code='{code}' trong seed"
    return int(value)


async def _exercise_id(db: AsyncSession, slug: str) -> int:
    """Đọc ID bài tập từ `catalog.exercises` theo `slug`."""
    value = await db.scalar(text("SELECT id FROM catalog.exercises WHERE slug = :slug"), {"slug": slug})
    assert value is not None, f"không có exercises.slug='{slug}' trong seed"
    return int(value)


async def _count_audit_logs(db: AsyncSession) -> int:
    """Đếm tổng số dòng hiện có trong `auth.audit_logs`."""
    value = await db.scalar(text("SELECT count(*) FROM auth.audit_logs"))
    return int(value or 0)


async def _db_snapshot(db: AsyncSession, draft_id: int) -> dict[str, Any]:
    """Chụp trạng thái DB liên quan (bài tập, dòng draft, media, audit) để kiểm chứng không đổi."""
    exercises_count = int((await db.scalar(text("SELECT count(*) FROM catalog.exercises"))) or 0)
    media_files_count = int((await db.scalar(text("SELECT count(*) FROM media.media_files"))) or 0)
    exercise_media_count = int((await db.scalar(text("SELECT count(*) FROM catalog.exercise_media"))) or 0)
    audit_logs_count = await _count_audit_logs(db)
    draft_row = (
        await db.execute(
            text("SELECT name, status, deleted_at, updated_at FROM catalog.exercises WHERE id = :id"),
            {"id": draft_id},
        )
    ).mappings().first()
    assert draft_row is not None, f"không tìm thấy bài draft id={draft_id}"
    return {
        "exercises_count": exercises_count,
        "draft_row": dict(draft_row),
        "media_files_count": media_files_count,
        "exercise_media_count": exercise_media_count,
        "audit_logs_count": audit_logs_count,
    }


async def _latest_exercise_audit(db: AsyncSession, resource_id: str) -> Any:
    """Lấy dòng `auth.audit_logs` mới nhất của bài tập theo `resource_id`."""
    sql = """
    SELECT id, actor_user_id, action, resource_type, resource_id, changes
    FROM auth.audit_logs
    WHERE resource_type = 'exercise' AND resource_id = :resource_id
    ORDER BY id DESC
    LIMIT 1
    """
    return (await db.execute(text(sql), {"resource_id": resource_id})).mappings().first()


async def _call(
    client: AsyncClient, db: AsyncSession, call: WriteCall, headers: dict[str, str] | None = None
) -> Response:
    """Dựng và gửi request hợp lệ tới một trong 7 endpoint ghi bài tập."""
    draft_id = await _exercise_id(db, "test-draft-exercise")
    path = f"{EXERCISES_URL}{call.path_suffix.format(draft=draft_id, media_id=uuid.uuid4())}"
    kwargs: dict[str, Any] = {}
    if headers is not None:
        kwargs["headers"] = headers
    if call.body_kind == "create":
        beginner_id = await _difficulty_id(db, "beginner")
        kwargs["json"] = {
            "slug": "test-auth-matrix-exercise",
            "name": "[TEST] Ma trận quyền",
            "difficulty_level_id": beginner_id,
        }
    elif call.body_kind == "update":
        kwargs["json"] = {"name": "[TEST] Đổi tên"}
    elif call.body_kind == "media":
        kwargs["files"] = {"file": ("a.png", _make_png(), "image/png")}
        kwargs["data"] = {"media_role": "thumbnail"}
    return await client.request(call.method, path, **kwargs)


@pytest.mark.tc("ADEX-23")
@pytest.mark.parametrize("call", _WRITE_CALLS, ids=[c.id for c in _WRITE_CALLS])
async def test_write_endpoints_unauthenticated_returns_401_and_keeps_db(auth_env: AuthTestEnv, call: WriteCall):
    """ADEX-23: 7 endpoint ghi không gửi `Authorization` đều trả 401 `token_invalid`, header Bearer, DB không đổi."""
    draft_id = await _exercise_id(auth_env.db, "test-draft-exercise")
    before = await _db_snapshot(auth_env.db, draft_id)

    res = await _call(auth_env.client, auth_env.db, call)

    _err(res, 401, "token_invalid")
    assert res.headers.get("WWW-Authenticate") == "Bearer"
    assert await _db_snapshot(auth_env.db, draft_id) == before
    assert [p for p in auth_env.storage_dir.rglob("*") if p.is_file()] == []


@pytest.mark.tc("ADEX-24")
@pytest.mark.parametrize("call", _WRITE_CALLS, ids=[c.id for c in _WRITE_CALLS])
async def test_write_endpoints_demo_missing_permission_returns_403_and_keeps_db(
    auth_env: AuthTestEnv, auth_headers, call: WriteCall
):
    """ADEX-24: persona `demo` (role `user`) gọi 7 endpoint ghi trả 403 `permission_denied`, DB và audit không đổi."""
    draft_id = await _exercise_id(auth_env.db, "test-draft-exercise")
    before = await _db_snapshot(auth_env.db, draft_id)

    res = await _call(auth_env.client, auth_env.db, call, headers=await auth_headers("demo"))

    _err(res, 403, "permission_denied")
    assert await _db_snapshot(auth_env.db, draft_id) == before
    assert [p for p in auth_env.storage_dir.rglob("*") if p.is_file()] == []


@pytest.mark.tc("ADEX-24")
async def test_create_exercise_admin_control_returns_201_and_writes_audit(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    """ADEX-24 (đối chứng): persona `admin` tạo bài tập hợp lệ → 201 và ghi đúng 1 audit `actor_user_id=…01`."""
    beginner_id = await _difficulty_id(db, "beginner")
    audit_before = await _count_audit_logs(db)
    payload = {
        "slug": "test-auth-admin-exercise",
        "name": "[TEST] Admin tạo bài",
        "difficulty_level_id": beginner_id,
    }

    res = await client.post(EXERCISES_URL, json=payload, headers=await auth_headers("admin"))

    assert res.status_code == 201, res.text
    body = res.json()
    exercise_id = body["id"]
    assert type(exercise_id) is int
    assert body["slug"] == "test-auth-admin-exercise"
    assert body["status"] == "draft"
    assert res.headers["Location"] == f"/api/v1/exercises/{exercise_id}"

    assert await _count_audit_logs(db) == audit_before + 1
    audit = await _latest_exercise_audit(db, str(exercise_id))
    assert audit is not None
    assert (audit["action"], audit["resource_type"], audit["resource_id"], audit["actor_user_id"]) == (
        "exercise.create",
        "exercise",
        str(exercise_id),
        ADMIN_UUID,
    )
