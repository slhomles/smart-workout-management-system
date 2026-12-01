"""Unit test cho scripts/agent-flow/report_view.py (tiến độ, kết thúc, câu hỏi bị chặn)."""

from __future__ import annotations

import sys
import time
from pathlib import Path

FLOW_DIR = Path(__file__).resolve().parent.parent
if str(FLOW_DIR) not in sys.path:
    sys.path.insert(0, str(FLOW_DIR))

import report_view  # noqa: E402


def _sample_quota() -> dict:
    reset = time.time() + 3600
    return {"unifiedWindows": {
        "five_hour": {"utilization": 0.64, "resetsAt": reset, "status": "allowed"},
        "seven_day": {"utilization": 0.82, "resetsAt": reset, "status": "allowed_warning"},
    }}


def _sample_question() -> dict:
    return {
        "id": "Q1",
        "task": "T02",
        "question": "Spec phụ thuộc `admin-core`, nhưng nhánh chưa có `src/app/features.ts`.",
        "options": [
            "A. Chờ `admin-core` vào main rồi chạy lại.",
            "B. Đổi spec sang `allow_core_changes: yes`.",
        ],
        "proposal": "A. Đúng với spec §6 ý 2.",
    }


def test_compact_route_and_md_to_html() -> None:
    route = "orch:claude-1 → impl:gemini-1 → orch:claude-1 → impl:gemini-3 → orch:claude-1 → impl:gemini-2"
    assert report_view.compact_route(route) == "Orch claude-1 (×3) · Impl gemini-1, gemini-3, gemini-2"
    assert report_view.md_to_html("**Test case:** kiểm tra `/audit-logs` & <tag>") == (
        "<b>Test case:</b> kiểm tra <code>/audit-logs</code> &amp; &lt;tag&gt;"
    )


def test_summarize_orchestrator_preserves_full_lines_and_renders_html() -> None:
    raw = "\n".join([
        "Đoạn dài mở đầu để vượt quá giới hạn ký tự " + ("x " * 120),
        "- **Test case:** ADAL-01..06 đã đạt (8/20).",
        "- **Review code:** không thấy lỗi, route `/audit-logs` đúng.",
        "Đã giao T03 qua `dispatch.md`.",
    ])
    lines = report_view.summarize_orchestrator(raw, limit=220)
    joined = "\n".join(lines)
    assert lines[0] == "🧠 <b>ORCHESTRATOR</b>"
    assert "x x" not in joined
    assert "• <b>Test case:</b> ADAL-01..06 đã đạt (8/20)." in joined
    assert "<code>/audit-logs</code>" in joined
    assert "<code>dispatch.md</code>" in joined


def test_render_progress_sections_commits_tokens_and_route() -> None:
    text = report_view.render_progress({
        "module": "admin-audit-log",
        "i": 1,
        "max_iterations": 40,
        "minutes": 19,
        "is_error": False,
        "timed_out": False,
        "tc_summary": "8/20 test case pass",
        "tasks": [{"status": "done"}, {"status": "done"}, {"status": "in_progress"},
                  {"status": "todo"}, {"status": "todo"}],
        "commits": "1d8b9ac · Phương · feat(admin-audit-log): add page\n54f2305 · Phương · feat(admin-audit-log): add types",
        "questions_count": 0,
        "route": "orch:claude-1 → impl:gemini-1 → orch:claude-1",
        "iter_tokens": {"total": 1_890_000, "output": 82_800, "cost_usd": 2.21},
        "total_tokens": {"total": 1_890_000, "output": 82_800, "cost_usd": 2.21},
        "rate_limit": _sample_quota(),
        "timeline_lines": [],
        "logs_dir": "/opt/agent-flow/logs",
        "result": "- **Test case:** 8/20 đạt.\n- Đã giao T03.",
    })
    assert "🔄 <b>[admin-audit-log]</b> · Iteration 1/40 · 19 phút" in text
    assert "├ Test case: 8/20 pass" in text
    assert "├ Task: 2/5 xong (1 đang làm, 2 chờ)" in text
    assert "└ AI: Orch claude-1 (×2) · Impl gemini-1" in text
    assert "• <code>1d8b9ac</code> Phương — feat(admin-audit-log): add page" in text
    assert "giá niêm yết" not in text
    assert "├ Iteration: 1.89M (ra 82.8k) · ~2.21 USD" in text
    assert "5 giờ: ▰▰▰▰▱▱▱▱▱▱ còn 36%" in text
    assert "• <b>Test case:</b> 8/20 đạt." in text


def test_render_finish_blocked_shows_options_proposal_and_answer_hint() -> None:
    text = report_view.render_finish({
        "icon": "⛔",
        "module": "admin-users",
        "message": "BỊ CHẶN: cần bạn trả lời câu hỏi bên dưới",
        "branch": "feat/add-admin-users-pages",
        "commit_count": 2,
        "iterations_done": 1,
        "tc_summary": "1/22 test case pass",
        "gate_line": "GATE FAIL @ f4e9a75c49",
        "total_tokens": {"total": 1_530_000, "output": 33_200, "cost_usd": 1.84},
        "rate_limit": _sample_quota(),
        "questions": [_sample_question()],
        "merged_url": None,
        "retry_merge": False,
        "report_path": "/opt/agent-flow/flow-root/admin-users/RUN-REPORT.md",
    })
    assert "⛔ <b>[admin-users]</b> · BỊ CHẶN" in text
    assert "<b>Q1</b> (T02):" in text
    assert "<code>src/app/features.ts</code>" in text
    assert "├ A. Chờ <code>admin-core</code>" in text
    assert "└ B. Đổi spec" in text
    assert "💡 <i>Đề xuất:</i> A. Đúng với spec" in text
    assert "<code>/answer admin-users &lt;nội dung trả lời&gt;</code>" in text


def test_render_new_questions_includes_answer_command() -> None:
    text = report_view.render_new_questions("admin-users", [_sample_question()])
    assert "❓ <b>[admin-users]</b> · Cần trả lời 1 câu hỏi mới" in text
    assert "<code>/answer admin-users &lt;nội dung trả lời&gt;</code>" in text
