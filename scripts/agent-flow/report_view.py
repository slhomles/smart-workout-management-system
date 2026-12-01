"""Định dạng tin Telegram (HTML) cho báo cáo tiến độ, kết thúc và câu hỏi từ run_flow.py.

Chỉ dựng chuỗi, không đọc file hay gọi mạng; dùng chung thanh hạn mức và giờ VN với status_view.py.
"""

from __future__ import annotations

import re

import flowtime
import status_view
import usage
from notify import esc

ROLE_LABEL = {"orch": "Orch", "impl": "Impl", "integ": "Integ"}
TASK_LABEL = (("in_progress", "đang làm"), ("todo", "chờ"), ("blocked", "bị chặn"))
CODE_RE = re.compile(r"`([^`\n]+)`")
BOLD_RE = re.compile(r"\*\*([^*\n]+)\*\*")
TELEGRAM_MAX = 3950


# ------------------------------------------------------------------ tiện ích chuỗi

def md_to_html(text: str) -> str:
    """Chuyển markdown cơ bản (`code`, **bold**) sang HTML an toàn cho Telegram."""
    safe = esc(text)
    safe = CODE_RE.sub(r"<code>\1</code>", safe)
    return BOLD_RE.sub(r"<b>\1</b>", safe)


def trim_words(text: str, limit: int) -> str:
    clean = str(text or "").strip()
    if len(clean) <= limit:
        return clean
    cut = clean[:limit].rsplit(" ", 1)[0]
    return (cut or clean[:limit]).rstrip(" ,;:-") + "…"


def tree_lines(rows: list[str], indent: str = "") -> list[str]:
    return [f"{indent}{'└ ' if i == len(rows) - 1 else '├ '}{row}" for i, row in enumerate(rows)]


def compact_tokens(tok: dict | None) -> str:
    if not tok:
        return "chưa có số liệu"
    base = f"{usage.human(tok['total'])} (ra {usage.human(tok['output'])})"
    cost = float(tok.get("cost_usd") or 0.0)
    return f"{base} · ~{cost:.2f} USD" if cost > 0 else base


def compact_route(route: str | None) -> str:
    """Rút gọn `orch:claude-1 → impl:gemini-1 → orch:claude-1` thành `Orch claude-1 (×2) · Impl gemini-1`."""
    if not route:
        return ""
    grouped: dict[str, dict[str, int]] = {}
    for hop in route.split("→"):
        role, sep, acc = hop.strip().partition(":")
        if not sep:
            continue
        bucket = grouped.setdefault(ROLE_LABEL.get(role, role), {})
        bucket[acc] = bucket.get(acc, 0) + 1
    parts = [f"{role} " + ", ".join(f"{acc} (×{n})" if n > 1 else acc for acc, n in accs.items())
             for role, accs in grouped.items()]
    return " · ".join(parts) if parts else route


def format_tasks(tasks: list[dict]) -> str:
    if not tasks:
        return ""
    counts: dict[str, int] = {}
    for task in tasks:
        st = str(task.get("status") or "?")
        counts[st] = counts.get(st, 0) + 1
    done = counts.get("done", 0)
    extras = [f"{counts[k]} {label}" for k, label in TASK_LABEL if counts.get(k)]
    tail = f" ({', '.join(extras)})" if extras else ""
    return f"{done}/{len(tasks)} xong{tail}"


def format_commits(commits: str) -> list[str]:
    rows = [line for line in (commits or "").splitlines() if line.strip()][:10]
    if not rows:
        return []
    out = [f"📝 <b>COMMIT MỚI ({len(rows)})</b>"]
    for row in rows:
        parts = [p.strip() for p in row.split(" · ", 2)]
        if len(parts) == 3:
            out.append(f"• <code>{esc(parts[0])}</code> {esc(parts[1])} — {esc(parts[2])}")
        else:
            out.append(f"• <code>{esc(row)}</code>")
    return out


def summarize_orchestrator(text: str, limit: int = 500) -> list[str]:
    """Lấy các dòng cuối trọn vẹn (không cắt ngang giữa từ), chuyển markdown cơ bản sang HTML."""
    lines = [line.strip() for line in (text or "").splitlines() if line.strip()]
    if not lines:
        return []
    picked: list[str] = []
    total = 0
    for line in reversed(lines):
        if picked and total + len(line) + 1 > limit:
            break
        picked.append(line)
        total += len(line) + 1
    picked.reverse()
    formatted = []
    for line in picked:
        bullet = "• " + line[2:] if line.startswith("- ") else line
        formatted.append(md_to_html(trim_words(bullet, limit)))
    return ["🧠 <b>ORCHESTRATOR</b>", *formatted]


# ------------------------------------------------------------------ câu hỏi & hạn mức

def _token_section(iter_tok: dict | None, total_tok: dict | None, rate_limit: dict | None) -> list[str]:
    rows = []
    if iter_tok is not None:
        rows.append(f"Iteration: {esc(compact_tokens(iter_tok))}")
    if total_tok is not None:
        rows.append(f"Cả flow: {esc(compact_tokens(total_tok))}")
    rows += [line.strip() for line in status_view.quota_lines(rate_limit, indent="")]
    return ["💰 <b>TOKEN &amp; HẠN MỨC</b>", *tree_lines(rows)] if rows else []


def _format_question(q: object, max_q: int = 850) -> list[str]:
    if not isinstance(q, dict):
        return [f"• {md_to_html(trim_words(str(q), max_q))}"]
    qid = f"<b>{esc(q['id'])}</b>" if q.get("id") else ""
    task = f" ({esc(q['task'])})" if q.get("task") else ""
    prefix = f"{qid}{task}: " if (qid or task) else ""
    lines = [f"• {prefix}{md_to_html(trim_words(str(q.get('question', '')), max_q))}"]
    opts = [md_to_html(trim_words(str(opt), 260)) for opt in (q.get("options") or [])[:5]]
    lines += tree_lines(opts, indent="   ")
    if q.get("proposal"):
        lines.append(f"   💡 <i>Đề xuất:</i> {md_to_html(trim_words(str(q['proposal']), 300))}")
    return lines


def question_sections(questions: list, module: str, header: str) -> list[list[str]]:
    if not questions:
        return []
    body = [header]
    for q in questions[:5]:
        body += _format_question(q)
    reply = [
        "💬 <b>Trả lời ngay trên Telegram:</b>",
        f"<code>/answer {esc(module)} &lt;nội dung trả lời&gt;</code>",
    ]
    return [body, reply]


def _cap_telegram(text: str) -> str:
    return text if len(text) <= TELEGRAM_MAX else text[: TELEGRAM_MAX - 1] + "…"


# ------------------------------------------------------------------ 3 thông báo chính

def _progress_section(view: dict) -> list[str]:
    tc = str(view.get("tc_summary") or "?").replace(" test case", "")
    rows = [f"Test case: {esc(tc)}"]
    task_text = format_tasks(view.get("tasks") or [])
    if task_text:
        rows.append(f"Task: {esc(task_text)}")
    route = compact_route(view.get("route"))
    if route:
        rows.append(f"AI: {esc(route)}")
    if view.get("questions_count"):
        rows.append(f"❓ Chờ trả lời {view['questions_count']} câu hỏi (/answer {esc(view['module'])} ...)")
    return ["📈 <b>TIẾN ĐỘ</b>", *tree_lines(rows)]


def _outcome_section(view: dict) -> list[str]:
    if view.get("is_error"):
        reason = " (quá thời gian)" if view.get("timed_out") else ""
        return [f"⚠️ <b>Iteration lỗi{reason}</b> · xem <code>{esc(str(view.get('logs_dir', '')))}</code>"]
    return summarize_orchestrator(str(view["result"])) if view.get("result") else []


def render_progress(view: dict) -> str:
    """Tin tiến độ cuối mỗi iteration của run_flow.py."""
    icon = "⚠️" if view.get("is_error") else "🔄"
    header = [
        f"{icon} <b>[{esc(view['module'])}]</b> · Iteration {view['i']}/{view['max_iterations']} · {view['minutes']} phút",
        f"🕐 {flowtime.now_label()}",
    ]
    sections = [
        header,
        _progress_section(view),
        format_commits(view.get("commits") or ""),
        _token_section(view.get("iter_tokens"), view.get("total_tokens"), view.get("rate_limit")),
        list(view.get("timeline_lines") or []),
        _outcome_section(view),
    ]
    return _cap_telegram("\n\n".join("\n".join(sec) for sec in sections if sec))


def render_new_questions(module: str, questions: list) -> str:
    """Tin báo ngay khi orchestrator ghi câu hỏi mới (flow vẫn tiếp tục task khác)."""
    header = [f"❓ <b>[{esc(module)}]</b> · Cần trả lời {len(questions)} câu hỏi mới",
              "Flow vẫn tiếp tục các task không phụ thuộc trong lúc chờ bạn."]
    sections = [header, *question_sections(questions, module, "📋 <b>CHI TIẾT CÂU HỎI</b>")]
    return _cap_telegram("\n\n".join("\n".join(sec) for sec in sections if sec))


def render_finish(view: dict) -> str:
    """Tin báo kết thúc flow (xong / bị chặn / kẹt / lỗi / chưa merge)."""
    header = [
        f"{view['icon']} <b>[{esc(view['module'])}]</b> · {esc(view['message'])}",
        f"🕐 {flowtime.now_label()}",
    ]
    tc = str(view.get("tc_summary") or "?").replace(" test case", "")
    summary_rows = [
        f"Nhánh: <code>{esc(view['branch'])}</code> · {view['commit_count']} commit · {view['iterations_done']} iteration",
        f"Test case: {esc(tc)}",
    ]
    if view.get("gate_line"):
        summary_rows.append(f"Cổng: {esc(view['gate_line'])}")
    sections = [header, ["📋 <b>KẾT QUẢ</b>", *tree_lines(summary_rows)]]
    sections.append(_token_section(None, view.get("total_tokens"), view.get("rate_limit")))
    sections += question_sections(view.get("questions") or [], view["module"], "❓ <b>CÂU HỎI CẦN TRẢ LỜI</b>")
    if view.get("merged_url"):
        sections.append([f"🔀 <b>Đã merge vào main:</b> {esc(view['merged_url'])}"])
    elif view.get("retry_merge"):
        sections.append([f"🔁 <b>Thử lại sau khi xử lý:</b> <code>/merge {esc(view['module'])}</code>"])
    sections.append([f"📄 Báo cáo: <code>{esc(str(view['report_path']))}</code>"])
    return _cap_telegram("\n\n".join("\n".join(sec) for sec in sections if sec))
