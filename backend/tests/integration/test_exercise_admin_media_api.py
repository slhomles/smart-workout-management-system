"""Integration test endpoint media bài tập (ADEX-19..22) trên PostgreSQL thật, rollback sau mỗi test."""

import io
import uuid
from pathlib import Path
from typing import Any

import pytest
from httpx import AsyncClient, Response
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.services import permission_service, storage_service
from tests.conftest import persona_id

EXERCISES_URL = "/api/v1/exercises"
EDITOR_UUID = uuid.UUID(persona_id(2))


def _err(res: Response, status: int, code: str) -> dict[str, Any]:
    """Kiểm tra format lỗi chuẩn và trả về object `error`."""
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    assert set(body["error"]) == {"code", "message", "details", "request_id"}
    assert body["error"]["code"] == code
    return body["error"]


@pytest.fixture
def local_storage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    """Chuyển storage sang thư mục tạm để không chạm S3 hay dữ liệu thật."""
    monkeypatch.setattr(get_settings(), "STORAGE_BACKEND", "local")
    monkeypatch.setattr(get_settings(), "LOCAL_STORAGE_DIR", str(tmp_path))
    return tmp_path


def _make_png(width: int = 64, height: int = 48) -> bytes:
    """Tạo file PNG hợp lệ bằng Pillow."""
    buf = io.BytesIO()
    Image.new("RGB", (width, height), "red").save(buf, "PNG")
    return buf.getvalue()


def _make_gif(width: int = 32, height: int = 32) -> bytes:
    """Tạo file GIF động 2 khung bằng Pillow (mỗi khung 100 ms)."""
    buf = io.BytesIO()
    frames = [Image.new("P", (width, height), 0), Image.new("P", (width, height), 1)]
    frames[0].save(buf, "GIF", save_all=True, append_images=frames[1:], duration=100, loop=0)
    return buf.getvalue()


async def _exercise_id(db: AsyncSession, slug: str) -> int:
    """Đọc ID bài tập từ `catalog.exercises` theo `slug`."""
    value = await db.scalar(text("SELECT id FROM catalog.exercises WHERE slug = :slug"), {"slug": slug})
    assert value is not None, f"không có exercises.slug='{slug}' trong seed"
    return int(value)


async def _thumbnail_media_id(db: AsyncSession, slug: str) -> uuid.UUID:
    """Đọc `media_id` của thumbnail seed thuộc bài theo `slug`."""
    sql = """
    SELECT em.media_id
    FROM catalog.exercise_media em
    JOIN catalog.exercises e ON e.id = em.exercise_id
    WHERE e.slug = :slug AND em.media_role = 'thumbnail'
    ORDER BY em.is_primary DESC, em.display_order
    LIMIT 1
    """
    value = await db.scalar(text(sql), {"slug": slug})
    assert value is not None, f"không có thumbnail seed cho bài '{slug}'"
    return uuid.UUID(str(value))


async def _media_counts(db: AsyncSession) -> tuple[int, int, int]:
    """Đếm số dòng `(media.media_files, catalog.exercise_media, audit exercise.media_add)`."""
    files = int((await db.scalar(text("SELECT count(*) FROM media.media_files"))) or 0)
    links = int((await db.scalar(text("SELECT count(*) FROM catalog.exercise_media"))) or 0)
    audits = int(
        (
            await db.scalar(
                text(
                    "SELECT count(*) FROM auth.audit_logs "
                    "WHERE resource_type = 'exercise' AND action = 'exercise.media_add'"
                )
            )
        )
        or 0
    )
    return files, links, audits


async def _count_audit(db: AsyncSession, action: str, resource_id: str) -> int:
    """Đếm số dòng audit của bài tập theo `action` và `resource_id`."""
    sql = (
        "SELECT count(*) FROM auth.audit_logs "
        "WHERE resource_type = 'exercise' AND action = :action AND resource_id = :resource_id"
    )
    return int((await db.scalar(text(sql), {"action": action, "resource_id": resource_id})) or 0)


async def _latest_audit(db: AsyncSession, action: str, resource_id: str) -> Any:
    """Lấy dòng audit mới nhất của bài tập theo `action` và `resource_id`."""
    sql = """
    SELECT id, actor_user_id, action, resource_type, resource_id, changes, created_at
    FROM auth.audit_logs
    WHERE resource_type = 'exercise' AND action = :action AND resource_id = :resource_id
    ORDER BY id DESC
    LIMIT 1
    """
    return (await db.execute(text(sql), {"action": action, "resource_id": resource_id})).mappings().first()


async def _assert_uploaded_media_row(db: AsyncSession, media_id: str, slug_prefix: str) -> None:
    """Kiểm tra bản ghi `media.media_files` sau khi upload thành công."""
    row = (
        await db.execute(
            text(
                "SELECT status, uploaded_by_user_id, object_key, size_bytes, checksum_sha256 "
                "FROM media.media_files WHERE id = :id"
            ),
            {"id": uuid.UUID(media_id)},
        )
    ).mappings().one()
    assert (row["status"], row["uploaded_by_user_id"]) == ("available", EDITOR_UUID)
    assert row["object_key"].startswith(slug_prefix)
    assert row["size_bytes"] is not None and row["size_bytes"] > 0
    assert row["checksum_sha256"] is not None and len(row["checksum_sha256"]) == 64


def _has_stored_file(root: Path) -> bool:
    """Kiểm tra có ít nhất một file đã ghi trong thư mục storage tạm hay không."""
    return any(p.is_file() for p in root.rglob("*"))


def _primary_thumbnail_ids(detail: dict[str, Any]) -> list[str]:
    """Lọc danh sách `media_id` thumbnail có `is_primary=True` từ response chi tiết bài tập."""
    return [m["media_id"] for m in detail["media"] if m["media_role"] == "thumbnail" and m["is_primary"]]


def _assert_png_upload_response(res: Response) -> str:
    """Kiểm tra response 201 + header Location + metadata của upload PNG 64x48 thumbnail."""
    assert res.status_code == 201, res.text
    body = res.json()
    new_id = str(body["media_id"])
    assert res.headers.get("Location") == f"/api/v1/media/{new_id}"
    expected = {
        "media_role": "thumbnail",
        "is_primary": True,
        "caption": "Ảnh mới",
        "mime_type": "image/png",
        "width_px": 64,
        "height_px": 48,
        "duration_ms": None,
    }
    assert {k: body[k] for k in expected} == expected
    return new_id


@pytest.mark.tc("ADEX-19")
async def test_upload_exercise_media_png_primary_replaces_old_primary(
    client: AsyncClient, db: AsyncSession, auth_headers, local_storage: Path
):
    """ADEX-19(a): upload PNG 64x48 thumbnail primary → 201 + Location + thay cờ primary cũ + audit."""
    ex_id = await _exercise_id(db, "dumbbell-row")
    old_thumb_id = await _thumbnail_media_id(db, "dumbbell-row")
    headers = await auth_headers("editor")
    audit_before = await _count_audit(db, "exercise.media_add", str(ex_id))

    res = await client.post(
        f"{EXERCISES_URL}/{ex_id}/media",
        headers=headers,
        files={"file": ("thumb.png", _make_png(64, 48), "image/png")},
        data={"media_role": "thumbnail", "is_primary": "true", "caption": "Ảnh mới"},
    )
    new_id = _assert_png_upload_response(res)
    await _assert_uploaded_media_row(db, new_id, "catalog/exercises/dumbbell-row/")
    assert _has_stored_file(local_storage)

    old_primary = await db.scalar(
        text("SELECT is_primary FROM catalog.exercise_media WHERE exercise_id = :eid AND media_id = :mid"),
        {"eid": ex_id, "mid": old_thumb_id},
    )
    detail = (await client.get(f"{EXERCISES_URL}/dumbbell-row", headers=headers)).json()
    assert (old_primary, _primary_thumbnail_ids(detail)) == (False, [new_id])

    assert await _count_audit(db, "exercise.media_add", str(ex_id)) == audit_before + 1
    audit = await _latest_audit(db, "exercise.media_add", str(ex_id))
    assert (audit["actor_user_id"], audit["changes"]["after"]["media_id"]) == (EDITOR_UUID, new_id)


@pytest.mark.tc("ADEX-19")
async def test_upload_exercise_media_gif_two_frames_succeeds(
    client: AsyncClient, db: AsyncSession, auth_headers, local_storage: Path
):
    """ADEX-19(b): upload GIF 32x32 2 khung, is_primary=false → 201 + mime image/gif + duration_ms."""
    ex_id = await _exercise_id(db, "dumbbell-row")
    audit_before = await _count_audit(db, "exercise.media_add", str(ex_id))

    res = await client.post(
        f"{EXERCISES_URL}/{ex_id}/media",
        headers=await auth_headers("editor"),
        files={"file": ("demo.gif", _make_gif(32, 32), "image/gif")},
        data={"media_role": "gif", "is_primary": "false"},
    )
    assert res.status_code == 201, res.text
    body = res.json()
    assert res.headers.get("Location") == f"/api/v1/media/{body['media_id']}"
    expected = {
        "mime_type": "image/gif",
        "media_role": "gif",
        "is_primary": False,
        "width_px": 32,
        "height_px": 32,
        "duration_ms": 200,
    }
    assert {k: body[k] for k in expected} == expected
    assert any(p.is_file() for p in local_storage.rglob("*"))
    assert await _count_audit(db, "exercise.media_add", str(ex_id)) == audit_before + 1


@pytest.mark.tc("ADEX-20")
@pytest.mark.parametrize(
    "case",
    [
        pytest.param((("a.png", _make_png(), "image/png"), {"media_role": "video"}, "media_role"), id="video_role"),
        pytest.param((("a.png", _make_png(), "image/png"), {"media_role": "gif"}, "file"), id="gif_with_png"),
        pytest.param((("note.txt", b"hello world", "text/plain"), {"media_role": "thumbnail"}, "file"), id="text_file"),
        pytest.param(
            (("big.png", _make_png() + b"\0" * (10 * 1024 * 1024), "image/png"), {"media_role": "thumbnail"}, "file"),
            id="oversized_png",
        ),
        pytest.param((None, {"media_role": "thumbnail"}, "file"), id="missing_file"),
    ],
)
async def test_upload_exercise_media_invalid_input_returns_422(
    client: AsyncClient, db: AsyncSession, auth_headers, case: tuple[Any, dict[str, str], str]
):
    """ADEX-20: 5 ca dữ liệu upload sai đều trả 422 `validation_error` đúng `field` và không ghi DB/audit."""
    files_spec, data, expected_field = case
    ex_id = await _exercise_id(db, "dumbbell-row")
    before = await _media_counts(db)
    kwargs: dict[str, Any] = {"headers": await auth_headers("editor"), "data": data}
    if files_spec is not None:
        kwargs["files"] = {"file": files_spec}

    res = await client.post(f"{EXERCISES_URL}/{ex_id}/media", **kwargs)
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert expected_field in fields, f"mong đợi field '{expected_field}' trong {fields}"
    assert await _media_counts(db) == before


@pytest.mark.tc("ADEX-20")
async def test_upload_exercise_media_not_found_and_storage_error(
    client: AsyncClient, db: AsyncSession, auth_headers, local_storage: Path
):
    """ADEX-20: bài 999999 → 404 `exercise_not_found`; lỗi storage → 503 `service_unavailable`, DB không đổi."""
    headers = await auth_headers("editor")
    png = _make_png()
    before = await _media_counts(db)

    res_missing = await client.post(
        f"{EXERCISES_URL}/999999/media",
        headers=headers,
        files={"file": ("a.png", png, "image/png")},
        data={"media_role": "thumbnail"},
    )
    _err(res_missing, 404, "exercise_not_found")
    assert await _media_counts(db) == before

    async def _boom(*args: Any, **kwargs: Any) -> Any:
        raise RuntimeError("storage down")

    ex_id = await _exercise_id(db, "dumbbell-row")
    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(storage_service, "put_object", _boom)
        res_down = await client.post(
            f"{EXERCISES_URL}/{ex_id}/media",
            headers=headers,
            files={"file": ("a.png", png, "image/png")},
            data={"media_role": "thumbnail"},
        )
    _err(res_down, 503, "service_unavailable")
    assert [p for p in local_storage.rglob("*") if p.is_file()] == []
    assert await _media_counts(db) == before


@pytest.mark.tc("ADEX-21")
async def test_upload_exercise_media_missing_permission_returns_403(
    client: AsyncClient, db: AsyncSession, auth_headers, local_storage: Path
):
    """ADEX-21: thiếu `exercise:update` (demo) hoặc thiếu `media:upload` (editor giả quyền) → 403, không ghi file/DB."""
    ex_id = await _exercise_id(db, "dumbbell-row")
    png = _make_png()
    before = await _media_counts(db)

    res_demo = await client.post(
        f"{EXERCISES_URL}/{ex_id}/media",
        headers=await auth_headers("demo"),
        files={"file": ("a.png", png, "image/png")},
        data={"media_role": "thumbnail"},
    )
    _err(res_demo, 403, "permission_denied")

    async def _only_exercise_update(_db: AsyncSession, _user_id: uuid.UUID) -> set[str]:
        return {"exercise:read", "exercise:update"}

    with pytest.MonkeyPatch.context() as mp:
        mp.setattr(permission_service, "get_permissions", _only_exercise_update)
        res_editor = await client.post(
            f"{EXERCISES_URL}/{ex_id}/media",
            headers=await auth_headers("editor"),
            files={"file": ("a.png", png, "image/png")},
            data={"media_role": "thumbnail"},
        )
    _err(res_editor, 403, "permission_denied")
    assert [p for p in local_storage.rglob("*") if p.is_file()] == []
    assert await _media_counts(db) == before


@pytest.mark.tc("ADEX-22")
async def test_delete_exercise_media_removes_link_soft_deletes_orphan_and_audits(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    """ADEX-22: gỡ thumbnail của `dumbbell-row` → 204 rỗng, xoá link, xoá mềm media mồ côi, ghi audit."""
    dumbbell_id = await _exercise_id(db, "dumbbell-row")
    thumb_id = await _thumbnail_media_id(db, "dumbbell-row")
    headers = await auth_headers("editor")
    audit_before = await _count_audit(db, "exercise.media_remove", str(dumbbell_id))

    res = await client.delete(f"{EXERCISES_URL}/{dumbbell_id}/media/{thumb_id}", headers=headers)
    assert (res.status_code, res.content) == (204, b"")

    link = await db.scalar(
        text("SELECT 1 FROM catalog.exercise_media WHERE exercise_id = :eid AND media_id = :mid"),
        {"eid": dumbbell_id, "mid": thumb_id},
    )
    deleted_at = await db.scalar(text("SELECT deleted_at FROM media.media_files WHERE id = :mid"), {"mid": thumb_id})
    assert link is None and deleted_at is not None

    detail = (await client.get(f"{EXERCISES_URL}/dumbbell-row", headers=headers)).json()
    assert all(item["media_role"] != "thumbnail" for item in detail["media"])

    assert await _count_audit(db, "exercise.media_remove", str(dumbbell_id)) == audit_before + 1
    audit = await _latest_audit(db, "exercise.media_remove", str(dumbbell_id))
    assert (audit["actor_user_id"], audit["changes"]["before"]["media_id"]) == (EDITOR_UUID, str(thumb_id))


@pytest.mark.tc("ADEX-22")
async def test_delete_exercise_media_missing_or_wrong_exercise_returns_404(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    """ADEX-22: xoá lại lần 2, uuid4 ngẫu nhiên, media bài khác → 404 `not_found`; media bài khác vẫn còn."""
    dumbbell_id = await _exercise_id(db, "dumbbell-row")
    barbell_id = await _exercise_id(db, "barbell-row")
    dumbbell_thumb = await _thumbnail_media_id(db, "dumbbell-row")
    barbell_thumb = await _thumbnail_media_id(db, "barbell-row")
    headers = await auth_headers("editor")

    first = await client.delete(f"{EXERCISES_URL}/{dumbbell_id}/media/{dumbbell_thumb}", headers=headers)
    assert first.status_code == 204, first.text
    audit_after_first = await _count_audit(db, "exercise.media_remove", str(dumbbell_id))

    for target in (dumbbell_thumb, uuid.uuid4(), barbell_thumb):
        _err(await client.delete(f"{EXERCISES_URL}/{dumbbell_id}/media/{target}", headers=headers), 404, "not_found")

    barbell_alive = await db.scalar(
        text(
            "SELECT f.deleted_at IS NULL "
            "FROM catalog.exercise_media em JOIN media.media_files f ON f.id = em.media_id "
            "WHERE em.exercise_id = :eid AND em.media_id = :mid"
        ),
        {"eid": barbell_id, "mid": barbell_thumb},
    )
    assert barbell_alive is True
    assert await _count_audit(db, "exercise.media_remove", str(dumbbell_id)) == audit_after_first


@pytest.mark.tc("ADEX-22")
async def test_delete_exercise_media_invalid_uuid_returns_422(
    client: AsyncClient, db: AsyncSession, auth_headers
):
    """ADEX-22: `media_id=abc` → 422 `validation_error` có `field` chứa `media_id`."""
    dumbbell_id = await _exercise_id(db, "dumbbell-row")
    res = await client.delete(f"{EXERCISES_URL}/{dumbbell_id}/media/abc", headers=await auth_headers("editor"))
    err = _err(res, 422, "validation_error")
    fields = [detail["field"] for detail in err["details"]]
    assert "media_id" in fields, f"mong đợi field 'media_id' trong {fields}"
