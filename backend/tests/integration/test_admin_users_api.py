"""Integration test /users mở rộng (spec docs/features/be-admin-users.md) trên PostgreSQL thật."""

import pytest
from httpx import AsyncClient

from tests.conftest import persona_id

USERS = "/api/v1/users"
ADMIN_OUT_KEYS = {
    "id",
    "email",
    "status",
    "email_verified_at",
    "locked_until",
    "display_name",
    "full_name",
    "locale",
    "timezone",
    "unit_system",
    "roles",
    "created_at",
}
MAX_PAGES = 100  # chặn vòng lặp vô hạn nếu cursor hỏng


def _assert_error(res, status: int, code: str) -> dict:
    assert res.status_code == status, res.text
    body = res.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert error["code"] == code
    assert isinstance(error["message"], str)
    assert isinstance(error["details"], list)
    assert error["request_id"] == res.headers["X-Request-ID"]
    return error


def _assert_page_admin_out(body: dict) -> list[dict]:
    assert set(body) == {"data", "pagination"}
    assert set(body["pagination"]) == {"next_cursor", "has_more"}
    data = body["data"]
    assert all(set(item) == ADMIN_OUT_KEYS for item in data)
    return data


async def _fetch_all_pages(
    client: AsyncClient, headers: dict[str, str], base_params: dict[str, str | int]
) -> list[dict]:
    pages: list[dict] = []
    params = dict(base_params)
    for _ in range(MAX_PAGES):
        res = await client.get(USERS, params=params, headers=headers)
        assert res.status_code == 200, res.text
        body = res.json()
        _assert_page_admin_out(body)
        pages.append(body)
        pagination = body["pagination"]
        if not pagination["has_more"]:
            return pages
        params = {**base_params, "cursor": pagination["next_cursor"]}
    raise AssertionError(f"Phân trang không kết thúc sau {MAX_PAGES} trang")


# --- GET /users (AUSR-01, AUSR-02, AUSR-03) ---
@pytest.mark.tc("AUSR-01")
@pytest.mark.parametrize(
    ("query", "expected_nn"),
    [("binh", 4), ("xuan", 16), ("DEMO@smart", 3)],
    ids=["accented_binh", "accented_xuan", "case_insensitive_email"],
)
async def test_list_users_search_q_matches_name_or_email(
    client: AsyncClient, auth_headers, query: str, expected_nn: int
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"q": query, "limit": 100}
    )
    ids = {item["id"] for page in pages for item in page["data"]}
    assert persona_id(expected_nn) in ids
    assert persona_id(1) not in ids
    assert persona_id(14) not in ids


@pytest.mark.tc("AUSR-01")
async def test_list_users_search_q_excludes_soft_deleted_user(
    client: AsyncClient, auth_headers
):
    res = await client.get(
        USERS, params={"q": "uyen", "limit": 100}, headers=await auth_headers("admin")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert _assert_page_admin_out(body) == []
    assert body["pagination"] == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-01")
@pytest.mark.parametrize("wildcard", ["%", "_", "\\"], ids=["percent", "underscore", "backslash"])
async def test_list_users_search_q_escapes_like_wildcards(
    client: AsyncClient, auth_headers, wildcard: str
):
    res = await client.get(
        USERS, params={"q": wildcard, "limit": 100}, headers=await auth_headers("admin")
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert _assert_page_admin_out(body) == []
    assert body["pagination"] == {"next_cursor": None, "has_more": False}


@pytest.mark.tc("AUSR-01")
async def test_list_users_search_q_blank_returns_unfiltered_users(
    client: AsyncClient, auth_headers
):
    headers = await auth_headers("admin")
    res_blank = await client.get(USERS, params={"q": "   ", "limit": 100}, headers=headers)
    res_plain = await client.get(USERS, params={"limit": 100}, headers=headers)
    assert res_blank.status_code == 200, res_blank.text
    assert res_plain.status_code == 200, res_plain.text
    blank_body = res_blank.json()
    plain_body = res_plain.json()
    data = _assert_page_admin_out(blank_body)
    assert [item["id"] for item in data] == [item["id"] for item in plain_body["data"]]
    assert blank_body["pagination"] == plain_body["pagination"]
    assert persona_id(14) not in {item["id"] for item in data}


@pytest.mark.tc("AUSR-02")
async def test_list_users_filter_role_content_editor_excludes_expired(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"role": "content_editor", "limit": 100}
    )
    items = [item for page in pages for item in page["data"]]
    ids = {item["id"] for item in items}
    assert persona_id(2) in ids
    assert persona_id(16) not in ids
    assert all("content_editor" in item["roles"] for item in items)


@pytest.mark.tc("AUSR-02")
async def test_list_users_filter_role_admin_returns_only_admins(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client, await auth_headers("admin"), {"role": "admin", "limit": 100}
    )
    items = [item for page in pages for item in page["data"]]
    ids = {item["id"] for item in items}
    assert persona_id(1) in ids
    assert all("admin" in item["roles"] for item in items)


def _flatten_unique_pages(pages: list[dict], max_size: int) -> list[dict]:
    assert all(len(page["data"]) <= max_size for page in pages)
    assert pages[-1]["pagination"] == {"next_cursor": None, "has_more": False}
    items = [item for page in pages for item in page["data"]]
    ids = [item["id"] for item in items]
    assert len(ids) == len(set(ids))
    return items


@pytest.mark.tc("AUSR-02")
async def test_list_users_combined_role_status_q_paginates_without_duplicates(
    client: AsyncClient, auth_headers
):
    pages = await _fetch_all_pages(
        client,
        await auth_headers("admin"),
        {"role": "user", "status": "active", "q": "an", "limit": 2},
    )
    items = _flatten_unique_pages(pages, max_size=2)
    ids = {item["id"] for item in items}
    assert persona_id(3) in ids
    # Chỉ tìm email/display_name (không tìm full_name của power@) và loại trừ user đã xoá mềm.
    assert {persona_id(1), persona_id(4), persona_id(14)}.isdisjoint(ids)
    assert all(item["status"] == "active" for item in items)
    assert all("user" in item["roles"] for item in items)


@pytest.mark.tc("AUSR-03")
@pytest.mark.parametrize(
    ("params", "field"),
    [({"role": "premium"}, "role"), ({"q": "a" * 101}, "q")],
    ids=["invalid_role", "q_too_long"],
)
async def test_list_users_invalid_q_or_role_returns_validation_error(
    client: AsyncClient, auth_headers, params: dict, field: str
):
    res = await client.get(USERS, params=params, headers=await auth_headers("admin"))
    error = _assert_error(res, 422, "validation_error")
    assert field in {detail["field"] for detail in error["details"]}
