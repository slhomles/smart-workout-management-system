"""Định dạng tin Telegram (HTML) cho lệnh /status và /pool: chia mục rõ ràng, dễ đọc trên điện thoại.

Chỉ dựng chuỗi, không đọc file hay gọi mạng: `bot.py` gom dữ liệu rồi truyền vào đây.
Giờ hiển thị theo `flowtime` (mặc định giờ Việt Nam).
"""

from __future__ import annotations

import flowtime
import usage
from notify import esc

PROVIDER_LABEL = {"claude": "Claude", "gemini": "Gemini"}
TARGET_LABEL = {"backend": "Backend", "ai-services": "AI", "frontend": "Frontend", "admin-web": "Admin"}
STATUS_ICON = {"ready": "🟢", "cooldown": "⏳", "disabled": "⛔"}
REASON_TEXT = {"rate_limit": "hết hạn mức", "auth_error": "lỗi đăng nhập"}
BAR_SLOTS = 10
MAX_RECENT = 10


# ------------------------------------------------------------------ dùng chung

def quota_bar(left_pct: int) -> str:
    filled = max(0, min(BAR_SLOTS, round(left_pct / 100 * BAR_SLOTS)))
    return "▰" * filled + "▱" * (BAR_SLOTS - filled)


def quota_lines(info: dict | None, indent: str = "   ") -> list[str]:
    """Mỗi cửa sổ hạn mức Claude một dòng: thanh phần còn lại, % còn, giờ reset."""
    lines = []
    wins = usage.windows(info)
    for key in ("five_hour", "seven_day"):
        win = wins.get(key)
        if not win or win.get("utilization") is None:
            continue
        used = float(win["utilization"])
        left = max(0, round((1 - used) * 100))
        icon = "⛔ " if win.get("status") == "rejected" else ("⚠️ " if used >= usage.ALERT_LEVELS[0] else "")
        lines.append(f"{indent}{icon}{usage.WINDOW_NAMES.get(key, key)}: {quota_bar(left)} còn {left}% "
                     f"· reset {flowtime.clock(win.get('resetsAt'))}")
    return lines


def pool_counts(rows: list[dict]) -> str:
    """Ví dụ: `4/5 sẵn sàng · Claude 1/2 · Gemini 3/3`."""
    ready = sum(1 for r in rows if r["status"] == "ready")
    parts = [f"{ready}/{len(rows)} sẵn sàng"]
    for prov, label in PROVIDER_LABEL.items():
        sub = [r for r in rows if r["provider"] == prov]
        if sub:
            parts.append(f"{label} {sum(1 for r in sub if r['status'] == 'ready')}/{len(sub)}")
    return " · ".join(parts)


# ------------------------------------------------------------------ /pool

def account_detail(row: dict) -> str:
    if row["status"] == "ready":
        return "sẵn sàng"
    if row["status"] == "disabled":
        return "đã tắt"
    reason = REASON_TEXT.get(row.get("cooldown_reason") or "", row.get("cooldown_reason") or "")
    suffix = f" ({esc(reason)})" if reason else ""
    return f"nghỉ đến {flowtime.clock(row.get('cooldown_until'))}{suffix}"


def _usage_suffix(row: dict) -> str:
    total = int((row.get("usage_total") or {}).get("total") or 0)
    return f" · {usage.human(total)} token" if total > 0 else ""


def account_lines(row: dict) -> list[str]:
    icon = STATUS_ICON.get(row["status"], "❔")
    head = (f"{icon} <code>{esc(row['id'])}</code> · {account_detail(row)} · "
            f"{int(row.get('calls', 0))} lượt{_usage_suffix(row)}")
    return [head, *quota_lines(row.get("rate_limit"))]


def render_pool(rows: list[dict]) -> str:
    lines = [f"🧩 <b>Pool tài khoản AI</b> · {pool_counts(rows)}",
             f"🕐 {flowtime.now_label()}"]
    for prov, label in PROVIDER_LABEL.items():
        sub = [r for r in rows if r["provider"] == prov]
        if not sub:
            continue
        lines += ["", f"<b>{label.upper()}</b>"]
        for row in sub:
            lines += account_lines(row)
    lines += ["", "Bật/tắt: <code>/pool enable &lt;id&gt;</code> · <code>/pool disable &lt;id&gt;</code>"]
    return "\n".join(lines)


# ------------------------------------------------------------------ /status

def _current_rows(cur: dict) -> list[str]:
    rows = []
    if cur["phase"] == "run":
        tc = str(cur.get("tc") or "chưa có kết quả cổng").replace(" test case", "")
        rows += [f"Iteration {cur.get('iteration', 0)} · Task {cur.get('tasks_done', 0)}/{cur.get('tasks_total', 0)}",
                 f"Test case: {esc(tc)}"]
    if cur.get("tokens"):
        rows.append(f"Token: {esc(cur['tokens'])}")
    if cur.get("pending_perms"):
        rows.append(f"🔐 Chờ duyệt {cur['pending_perms']} yêu cầu quyền")
    return rows + [line[:1].upper() + line[1:] for line in cur.get("activity") or []]


def current_section(cur: dict | None) -> list[str]:
    """Mục flow đang chạy; `cur` do bot gom (module, phase, minutes, iteration, tc, tasks, tokens...)."""
    if not cur:
        return ["▶️ <b>ĐANG CHẠY</b>", "Không có flow nào đang chạy."]
    phase = "soạn spec" if cur["phase"] == "spec" else "flow"
    lines = ["▶️ <b>ĐANG CHẠY</b>", f"<b>{esc(cur['module'])}</b> · {phase} · {cur['minutes']} phút"]
    rows = _current_rows(cur)
    lines += [("└ " if i == len(rows) - 1 else "├ ") + row for i, row in enumerate(rows)]
    return lines


def pool_section(rows: list[dict], quota: dict | None) -> list[str]:
    lines = [f"🧩 <b>POOL AI</b> · {pool_counts(rows)}", "Chi tiết từng tài khoản: /pool"]
    extra = quota_lines(quota)
    if extra:
        lines += ["Hạn mức Claude (lượt gọi gần nhất):", *extra]
    return lines


def queue_section(queue: list[dict], is_auto: bool) -> list[str]:
    auto = f"tự xếp hàng: {'bật' if is_auto else 'tắt'}"
    if not queue:
        return [f"📋 <b>HÀNG ĐỢI</b> · trống · {auto}"]
    lines = [f"📋 <b>HÀNG ĐỢI</b> ({len(queue)}) · {auto}"]
    for i, job in enumerate(queue, 1):
        tags = [tag for tag, on in (("🤖 tự động", job.get("by") == "auto"), ("🔀 merge", job.get("merge_only")))
                if on]
        lines.append(f"{i}. {esc(job['module'])}" + "".join(f" · {t}" for t in tags))
    return lines


def waiting_section(waiting: dict[str, list[str]]) -> list[str]:
    if not waiting:
        return []
    return ["🔗 <b>CHỜ PHỤ THUỘC VÀO MAIN</b>",
            *(f"• {esc(mod)} ← {esc(', '.join(deps))}" for mod, deps in waiting.items())]


def recent_section(last: dict[str, dict], exit_text: dict[int, str]) -> list[str]:
    """Kết quả gần nhất, mới nhất lên đầu: `✅ module — xong · 13:40`."""
    if not last:
        return []
    ordered = sorted(last.items(), key=lambda kv: str(kv[1].get("at", "")), reverse=True)[:MAX_RECENT]
    lines = ["🕘 <b>GẦN NHẤT</b>"]
    for mod, info in ordered:
        icon, _, label = exit_text.get(info.get("code"), f"❔ exit {info.get('code')}").partition(" ")
        lines.append(f"{icon} {esc(mod)} — {esc(label)} · {flowtime.short_stamp(info.get('at'))}")
    return lines


def render_status(view: dict) -> str:
    """`view`: current, pool_rows, quota, queue, auto, waiting, last, exit_text."""
    sections = [
        ["📊 <b>TRẠNG THÁI AGENT FLOW</b>", f"🕐 {flowtime.now_label()}"],
        current_section(view.get("current")),
        pool_section(view["pool_rows"], view.get("quota")),
        queue_section(view.get("queue") or [], bool(view.get("auto"))),
        waiting_section(view.get("waiting") or {}),
        recent_section(view.get("last") or {}, view["exit_text"]),
    ]
    return "\n\n".join("\n".join(sec) for sec in sections if sec)


# ------------------------------------------------------------------ /modules & /help

def _split_status(status: str) -> tuple[str, str]:
    icon, sep, rest = status.partition(" ")
    return (icon, rest) if sep and not icon[0].isalnum() else ("▫️", status)


def _done_groups(items: list[dict]) -> list[str]:
    grouped: dict[str, list[str]] = {}
    for item in items:
        grouped.setdefault(item.get("target") or "backend", []).append(item["key"])
    lines = [f"✅ <b>ĐÃ XONG ({len(items)})</b>"]
    for target, label in TARGET_LABEL.items():
        keys = grouped.pop(target, [])
        if keys:
            lines.append(f"• <b>{label} ({len(keys)}):</b> " + " · ".join(f"<code>{esc(k)}</code>" for k in keys))
    for target, keys in grouped.items():
        lines.append(f"• <b>{esc(target)} ({len(keys)}):</b> " + " · ".join(f"<code>{esc(k)}</code>" for k in keys))
    return lines


def render_modules(items: list[dict]) -> str:
    """Hiển thị module còn lại chi tiết ở trên, gom gọn module đã xong theo tầng ở dưới."""
    done = [it for it in items if it["status"].startswith("✅")]
    pending = [it for it in items if not it["status"].startswith("✅")]
    sections = [[f"📦 <b>DANH MỤC MODULE</b> · {len(done)}/{len(items)} xong"]]
    if pending:
        rows = [f"📌 <b>ĐANG LÀM &amp; CÒN LẠI ({len(pending)})</b>"]
        for item in pending:
            icon, label = _split_status(item["status"])
            rows.append(f"{icon} <code>{esc(item['key'])}</code> · {esc(item['owner'])} · {esc(label)}")
        sections.append(rows)
    if done:
        sections.append(_done_groups(done))
    return "\n\n".join("\n".join(sec) for sec in sections)


def render_help() -> str:
    """Hướng dẫn lệnh bot dạng mục gọn, không bị tràn ngang trên điện thoại."""
    return "\n\n".join([
        "🤖 <b>BOT AGENT FLOW</b>",
        "📊 <b>Theo dõi</b>\n"
        "• /status — tiến độ flow, pool AI, hàng đợi, lịch sử\n"
        "• /pool — chi tiết tài khoản Claude/Gemini &amp; hạn mức\n"
        "• /timeline [module] — thời gian từng iteration &amp; task\n"
        "• /modules — danh sách module &amp; trạng thái",
        "▶️ <b>Điều khiển flow</b>\n"
        "• <code>/run &lt;module&gt;</code> — đưa lên đầu hàng đợi (thêm <code>--respec</code> / <code>--force</code>)\n"
        "• <code>/merge &lt;module&gt;</code> — đưa module đã duyệt vào main\n"
        "• <code>/stop &lt;module&gt;</code> — dừng flow hoặc bỏ khỏi hàng đợi\n"
        "• <code>/answer &lt;module&gt; &lt;trả lời&gt;</code> — trả lời khi flow bị chặn",
        "⚙️ <b>Cấu hình</b>\n"
        "• <code>/auto [on|off]</code> — bật/tắt tự xếp hàng\n"
        "• <code>/pool enable|disable &lt;id&gt;</code> — bật/tắt tài khoản AI\n"
        "• <code>/owner &lt;module&gt; &lt;thành viên&gt;</code> — đổi người phụ trách",
    ])
