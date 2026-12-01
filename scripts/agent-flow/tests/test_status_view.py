"""Unit test cho múi giờ hiển thị (flowtime.py) và định dạng tin /status, /pool (status_view.py)."""

from __future__ import annotations

import datetime as dt
import sys
import time
from pathlib import Path

import pytest

FLOW_DIR = Path(__file__).resolve().parent.parent
if str(FLOW_DIR) not in sys.path:
    sys.path.insert(0, str(FLOW_DIR))

import flowtime  # noqa: E402
import status_view  # noqa: E402

EXIT_TEXT = {0: "✅ xong", 1: "❌ lỗi", 2: "⛔ bị chặn, chờ trả lời", 6: "⚠️ xong, chưa vào main"}
EPOCH_0700_UTC = 1796108400  # 2026-12-01 07:00:00 UTC = 14:00 giờ Việt Nam


@pytest.fixture
def restore_tz(monkeypatch):
    yield monkeypatch
    monkeypatch.undo()
    if hasattr(time, "tzset"):
        time.tzset()


@pytest.mark.skipif(not hasattr(time, "tzset"), reason="time.tzset chỉ có trên Unix")
def test_apply_timezone_defaults_to_vietnam_and_respects_override(restore_tz) -> None:
    restore_tz.setenv("TZ", "UTC")
    restore_tz.delenv("FLOW_TZ", raising=False)
    assert flowtime.apply_timezone() == "Asia/Ho_Chi_Minh"
    assert dt.datetime.fromtimestamp(EPOCH_0700_UTC).strftime("%H:%M") == "14:00"
    assert flowtime.now_label().endswith("(giờ VN)")

    restore_tz.setenv("FLOW_TZ", "UTC")
    assert flowtime.apply_timezone() == "UTC"
    assert dt.datetime.fromtimestamp(EPOCH_0700_UTC).strftime("%H:%M") == "07:00"
    assert not flowtime.now_label().endswith("(giờ VN)")

    restore_tz.setenv("FLOW_TZ", "")
    assert flowtime.apply_timezone() is None


def test_clock_and_short_stamp_formats() -> None:
    now = dt.datetime.now().replace(hour=9, minute=5, second=0, microsecond=0)
    assert flowtime.clock(now.timestamp()) == "09:05"
    older = now - dt.timedelta(days=3)
    assert flowtime.clock(older.timestamp()) == older.strftime("09:05 %d/%m")
    assert flowtime.clock(None) == "?"
    assert flowtime.short_stamp(now.strftime(flowtime.STAMP_FORMAT)) == "09:05"
    assert flowtime.short_stamp("không phải giờ") == "không phải giờ"


def _rows() -> list[dict]:
    reset = time.time() + 3600
    claude_quota = {"unifiedWindows": {
        "five_hour": {"utilization": 0.12, "resetsAt": reset, "status": "allowed"},
        "seven_day": {"utilization": 0.99, "resetsAt": reset, "status": "allowed_warning"},
    }}
    return [
        {"id": "claude-1", "provider": "claude", "status": "ready", "calls": 41,
         "usage_total": {"total": 25_870_000, "output": 418_000, "cost_usd": 32.4}, "rate_limit": claude_quota},
        {"id": "claude-2", "provider": "claude", "status": "cooldown", "calls": 2,
         "usage_total": {"total": 2_690_000, "output": 32_000, "cost_usd": 2.4},
         "cooldown_until": reset, "cooldown_reason": "rate_limit", "rate_limit": None},
        {"id": "gemini-1", "provider": "gemini", "status": "ready", "calls": 12,
         "usage_total": {"total": 1_890_000, "output": 325_000, "cost_usd": 0.0}},
        {"id": "gemini-3", "provider": "gemini", "status": "disabled", "calls": 0,
         "usage_total": {"total": 0, "output": 0, "cost_usd": 0.0}},
    ]


def test_render_pool_groups_providers_and_translates_reasons() -> None:
    text = status_view.render_pool(_rows())
    assert text.startswith("🧩 <b>Pool tài khoản AI</b> · 2/4 sẵn sàng · Claude 1/2 · Gemini 1/2")
    assert text.index("<b>CLAUDE</b>") < text.index("claude-1") < text.index("<b>GEMINI</b>") < text.index("gemini-1")
    assert "nghỉ đến" in text and "(hết hạn mức)" in text and "rate_limit" not in text
    assert "đã tắt" in text
    assert "5 giờ: ▰▰▰▰▰▰▰▰▰▱ còn 88%" in text
    assert "⚠️ 7 ngày: ▱▱▱▱▱▱▱▱▱▱ còn 1%" in text


def test_render_pool_shows_cumulative_tokens() -> None:
    text = status_view.render_pool(_rows())
    assert "41 lượt · 25.87M token" in text
    assert "12 lượt · 1.89M token" in text
    assert "0 lượt · 0" not in text


def _busy_view() -> dict:
    return {
        "current": {"module": "be-admin-catalog-refs", "phase": "run", "minutes": 12, "iteration": 3,
                    "tc": "0/22 test case pass", "tasks_done": 0, "tasks_total": 6,
                    "tokens": "645.1k token (đầu ra 11.9k) · ~0.89 USD", "pending_perms": 0,
                    "activity": ["đang làm: implementer 2,0 phút"]},
        "pool_rows": _rows(), "quota": None,
        "queue": [{"module": "admin-users", "by": "phuc"}, {"module": "admin-audit-log", "by": "auto"}],
        "auto": True,
        "waiting": {"admin-catalog-refs": ["admin-exercises", "be-admin-catalog-refs"]},
        "last": {"be-audit-log": {"code": 0, "at": "2026-11-30 17:51:44"},
                 "admin-dashboard": {"code": 0, "at": "2026-12-01 13:40:01"},
                 "admin-users": {"code": 2, "at": "2026-11-30 18:01:24"}},
        "exit_text": EXIT_TEXT,
    }


def test_render_status_current_and_pool_sections() -> None:
    sections = status_view.render_status(_busy_view()).split("\n\n")
    assert sections[0].startswith("📊 <b>TRẠNG THÁI AGENT FLOW</b>")
    assert "<b>be-admin-catalog-refs</b> · flow · 12 phút" in sections[1]
    assert "├ Iteration 3 · Task 0/6" in sections[1]
    assert "├ Test case: 0/22 pass" in sections[1]
    assert sections[1].splitlines()[-1] == "└ Đang làm: implementer 2,0 phút"
    assert "2/4 sẵn sàng" in sections[2]
    assert "/pool" in sections[2]


def test_render_status_queue_waiting_and_recent_sections() -> None:
    sections = status_view.render_status(_busy_view()).split("\n\n")
    assert "📋 <b>HÀNG ĐỢI</b> (2) · tự xếp hàng: bật" in sections[3]
    assert "1. admin-users" in sections[3]
    assert "2. admin-audit-log · 🤖 tự động" in sections[3]
    assert "admin-catalog-refs ← admin-exercises, be-admin-catalog-refs" in sections[4]
    recent = sections[5].splitlines()
    assert recent[1].startswith("✅ admin-dashboard — xong")
    assert recent[2].startswith("⛔ admin-users — bị chặn, chờ trả lời")
    assert recent[3].startswith("✅ be-audit-log — xong")


def test_render_status_idle_and_empty_queue() -> None:
    text = status_view.render_status({"current": None, "pool_rows": _rows(), "queue": [], "auto": False,
                                      "last": {}, "exit_text": EXIT_TEXT})
    assert "Không có flow nào đang chạy." in text
    assert "📋 <b>HÀNG ĐỢI</b> · trống · tự xếp hàng: tắt" in text
    assert "GẦN NHẤT" not in text and "CHỜ PHỤ THUỘC" not in text


def test_render_modules_splits_pending_and_groups_done() -> None:
    items = [
        {"key": "core", "title": "Core", "target": "backend", "owner": "Phúc", "status": "✅ đã xong"},
        {"key": "admin-core", "title": "Admin Core", "target": "admin-web", "owner": "Phúc", "status": "✅ xong"},
        {"key": "be-admin-catalog-refs", "title": "Catalog", "target": "backend", "owner": "Thành",
         "status": "🔄 đang chạy"},
        {"key": "admin-ai-monitor", "title": "AI Monitor", "target": "admin-web", "owner": "Phúc",
         "status": "chưa chạy"},
    ]
    text = status_view.render_modules(items)
    assert "2/4 xong" in text
    assert "ĐANG LÀM &amp; CÒN LẠI (2)" in text
    assert "🔄 <code>be-admin-catalog-refs</code> · Thành · đang chạy" in text
    assert "▫️ <code>admin-ai-monitor</code> · Phúc · chưa chạy" in text
    assert "<b>Backend (1):</b> <code>core</code>" in text
    assert "<b>Admin (1):</b> <code>admin-core</code>" in text


def test_render_help_has_grouped_mobile_friendly_sections() -> None:
    text = status_view.render_help()
    assert "<pre>" not in text
    for header in ("Theo dõi", "Điều khiển flow", "Cấu hình"):
        assert header in text
    for cmd in ("/status", "/pool", "/timeline", "/modules", "/run", "/merge"):
        assert cmd in text
