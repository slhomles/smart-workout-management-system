"""Quản lý pool đa tài khoản Claude + Gemini CLI OAuth cho agent flow.

Chỉ dùng thư viện chuẩn. Trạng thái lưu bền vững tại `<flow_root>/pool-state.json`
có khoá file (`team._locked`) để bot Telegram và runner cùng đọc/ghi an toàn.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import time
from dataclasses import dataclass
from pathlib import Path

import team
import usage
from notify import esc

DEFAULT_ACCOUNTS_DIR = Path("/opt/agent-flow/accounts")
DEFAULT_ACCOUNT_SPEC = (
    ("claude-1", "claude"),
    ("claude-2", "claude"),
    ("gemini-1", "gemini"),
    ("gemini-2", "gemini"),
    ("gemini-3", "gemini"),
)
ROLE_PROVIDERS: dict[str, tuple[str, ...]] = {
    "spec-writer": ("claude", "gemini"),
    "orchestrator": ("claude", "gemini"),
    "integrator": ("claude", "gemini"),
    "implementer": ("gemini", "claude"),
}
DEFAULT_COOLDOWN_SECONDS = {"claude": 1800, "gemini": 900}
AUTH_ERROR_COOLDOWN_SECONDS = 3600
MAX_WAIT_SECONDS = 6 * 3600


class PoolExhaustedError(RuntimeError):
    """Không còn tài khoản nào được bật trong pool để chạy vai trò yêu cầu."""


@dataclass(frozen=True)
class Account:
    id: str
    provider: str
    home_dir: Path | None = None
    model: str | None = None


@dataclass(frozen=True)
class Selection:
    account: Account | None
    tier: str  # "primary" | "fallback" | "wait" | "empty"
    wait_seconds: int = 0
    next_ready_id: str | None = None
    next_ready_at: float | None = None


def _default_entry() -> dict:
    return {
        "enabled": True, "cooldown_until": None, "cooldown_reason": None,
        "last_used_at": None, "calls": 0, "consecutive_errors": 0,
        "last_error": None, "usage_total": {"total": 0, "output": 0, "cost_usd": 0.0},
        "rate_limit": None,
    }


def _load_config_accounts(config_path: Path) -> list[Account]:
    raw = json.loads(config_path.read_text(encoding="utf-8"))
    accounts: list[Account] = []
    for item in raw.get("accounts") or []:
        provider = str(item.get("provider", "")).strip().lower()
        acc_id = str(item.get("id", "")).strip()
        if provider in ("claude", "gemini") and acc_id:
            raw_dir = item.get("dir")
            accounts.append(Account(acc_id, provider, Path(raw_dir) if raw_dir else None, item.get("model")))
    return accounts


def _accounts_from_dir(accounts_dir: Path) -> list[Account]:
    found: list[Account] = []
    if accounts_dir.is_dir():
        for child in sorted(accounts_dir.iterdir()):
            if not child.is_dir():
                continue
            prefix = child.name.lower().split("-", 1)[0]
            if prefix in ("claude", "gemini"):
                found.append(Account(child.name, prefix, child))
    return found or [Account(aid, prov, accounts_dir / aid) for aid, prov in DEFAULT_ACCOUNT_SPEC]


def discover_accounts(flow_root: Path, accounts_dir: Path | None = None) -> list[Account]:
    """Tự phát hiện tài khoản từ pool-config.json, accounts_dir, hoặc chế độ legacy."""
    config_path = flow_root / "pool-config.json"
    if config_path.exists():
        loaded = _load_config_accounts(config_path)
        if loaded:
            return loaded
    env_dir = os.environ.get("FLOW_ACCOUNTS_DIR", "").strip()
    target_dir = accounts_dir or (Path(env_dir) if env_dir else None)
    if target_dir is None and DEFAULT_ACCOUNTS_DIR.is_dir():
        target_dir = DEFAULT_ACCOUNTS_DIR
    if target_dir is not None:
        return _accounts_from_dir(target_dir)
    # Tương thích ngược: máy dev cá nhân chưa có đa tài khoản vẫn chạy 1 Claude mặc định.
    return [Account("claude-default", "claude", None)]


def _format_clock(epoch: float | None) -> str:
    if not epoch:
        return "?"
    when = dt.datetime.fromtimestamp(epoch)
    return when.strftime("%H:%M") if when.date() == dt.date.today() else when.strftime("%H:%M %d/%m")


def _row_detail(row: dict) -> str:
    if row["status"] == "ready":
        return "sẵn sàng"
    if row["status"] == "disabled":
        return "đã tắt"
    reason = f" ({row['cooldown_reason']})" if row.get("cooldown_reason") else ""
    return f"cooldown đến {_format_clock(row.get('cooldown_until'))}{reason}"


class ProviderPool:
    """Bộ điều phối chọn tài khoản, xoay vòng LRU và fallback chéo giữa Claude/Gemini."""

    def __init__(self, flow_root: Path, accounts: list[Account], state_path: Path | None = None) -> None:
        self.flow_root = flow_root
        self.accounts = list(accounts)
        self._by_id = {acc.id: acc for acc in self.accounts}
        self.state_path = state_path or (flow_root / "pool-state.json")

    @classmethod
    def load(cls, flow_root: Path, accounts_dir: Path | None = None) -> "ProviderPool":
        return cls(flow_root, discover_accounts(flow_root, accounts_dir))

    def get(self, account_id: str) -> Account | None:
        return self._by_id.get(account_id)

    def _read_state(self) -> dict:
        try:
            data = json.loads(self.state_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
        entries = data.setdefault("accounts", {})
        defaults = _default_entry()
        for acc in self.accounts:
            entry = entries.setdefault(acc.id, dict(defaults))
            for k, v in defaults.items():
                entry.setdefault(k, v)
        return data

    def _write_state(self, data: dict) -> None:
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        self.state_path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")

    def _clear_expired(self, entries: dict, now_ts: float) -> bool:
        changed = False
        for entry in entries.values():
            until = entry.get("cooldown_until")
            if until is not None and float(until) <= now_ts:
                entry.update({"cooldown_until": None, "cooldown_reason": None})
                changed = True
        return changed

    def _pick_ready(self, provider: str, entries: dict, exclude: set[str]) -> Account | None:
        candidates: list[tuple[float, int, Account]] = []
        for idx, acc in enumerate(self.accounts):
            if acc.provider != provider or acc.id in exclude:
                continue
            st = entries[acc.id]
            if st.get("enabled", True) and st.get("cooldown_until") is None:
                candidates.append((float(st.get("last_used_at") or 0.0), idx, acc))
        candidates.sort(key=lambda item: (item[0], item[1]))
        return candidates[0][2] if candidates else None

    def _compute_wait(self, order: tuple[str, ...], entries: dict, now_ts: float) -> Selection:
        waiting = [
            (float(entries[a.id]["cooldown_until"]), a.id)
            for a in self.accounts
            if a.provider in order and entries[a.id].get("enabled", True)
            and entries[a.id].get("cooldown_until") is not None
        ]
        if not waiting:
            return Selection(None, "empty")
        earliest, next_id = min(waiting)
        secs = int(min(max(1, earliest - now_ts + 5), MAX_WAIT_SECONDS))
        return Selection(None, "wait", secs, next_id, earliest)

    def acquire(self, role: str, now_ts: float | None = None, exclude: set[str] | None = None) -> Selection:
        """Chọn tài khoản tốt nhất cho `role`: primary trước, fallback sau, chờ khi cả pool cooldown."""
        now_val = time.time() if now_ts is None else now_ts
        skip = exclude or set()
        order = ROLE_PROVIDERS.get(role, ("claude", "gemini"))
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with team._locked(self.state_path):
            data = self._read_state()
            entries = data["accounts"]
            dirty = self._clear_expired(entries, now_val)
            for idx, prov in enumerate(order):
                chosen = self._pick_ready(prov, entries, skip)
                if chosen is not None:
                    entries[chosen.id]["last_used_at"] = now_val
                    self._write_state(data)
                    return Selection(chosen, "primary" if idx == 0 else "fallback")
            if dirty:
                self._write_state(data)
            return self._compute_wait(order, entries, now_val)

    def mark_success(self, account_id: str, tokens: dict | None = None, rate_limit: dict | None = None) -> None:
        if account_id not in self._by_id:
            return
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with team._locked(self.state_path):
            data = self._read_state()
            st = data["accounts"][account_id]
            st.update({"calls": int(st.get("calls", 0)) + 1, "consecutive_errors": 0,
                       "last_error": None, "cooldown_until": None, "cooldown_reason": None})
            if tokens:
                st["usage_total"] = usage.add(st.get("usage_total"), tokens)
            if rate_limit is not None:
                st["rate_limit"] = rate_limit
            self._write_state(data)

    def mark_rate_limited(
        self, account_id: str, reset_at: float | None = None,
        reason: str = "rate_limit", now_ts: float | None = None,
    ) -> float:
        acc = self._by_id.get(account_id)
        now_val = time.time() if now_ts is None else now_ts
        default_wait = DEFAULT_COOLDOWN_SECONDS.get(acc.provider if acc else "claude", 1800)
        until = min(float(reset_at), now_val + MAX_WAIT_SECONDS) if (reset_at and reset_at > now_val) else now_val + default_wait
        if acc is None:
            return until
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with team._locked(self.state_path):
            data = self._read_state()
            data["accounts"][account_id].update({"cooldown_until": until, "cooldown_reason": reason})
            self._write_state(data)
        return until

    def mark_error(self, account_id: str, error: str, auth_error: bool = False, now_ts: float | None = None) -> None:
        if account_id not in self._by_id:
            return
        now_val = time.time() if now_ts is None else now_ts
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with team._locked(self.state_path):
            data = self._read_state()
            st = data["accounts"][account_id]
            st["consecutive_errors"] = int(st.get("consecutive_errors", 0)) + 1
            st["last_error"] = str(error)[:300]
            if auth_error:
                st.update({"cooldown_until": now_val + AUTH_ERROR_COOLDOWN_SECONDS, "cooldown_reason": "auth_error"})
            self._write_state(data)

    def set_enabled(self, account_id: str, enabled: bool) -> bool:
        if account_id not in self._by_id:
            return False
        self.state_path.parent.mkdir(parents=True, exist_ok=True)
        with team._locked(self.state_path):
            data = self._read_state()
            st = data["accounts"][account_id]
            st["enabled"] = bool(enabled)
            if enabled:
                st.update({"cooldown_until": None, "cooldown_reason": None, "consecutive_errors": 0})
            self._write_state(data)
        return True

    def snapshot(self, now_ts: float | None = None) -> list[dict]:
        now_val = time.time() if now_ts is None else now_ts
        data = self._read_state()
        rows: list[dict] = []
        for acc in self.accounts:
            st = dict(data["accounts"][acc.id])
            until = st.get("cooldown_until")
            in_cd = until is not None and float(until) > now_val
            status = "disabled" if not st.get("enabled", True) else ("cooldown" if in_cd else "ready")
            st.update({"id": acc.id, "provider": acc.provider,
                       "home_dir": str(acc.home_dir) if acc.home_dir else None,
                       "in_cooldown": in_cd, "status": status})
            rows.append(st)
        return rows

    def format_status(self, now_ts: float | None = None) -> str:
        """Tóm tắt trạng thái pool định dạng HTML cho Telegram (/pool)."""
        icons = {"ready": "🟢", "cooldown": "⏳", "disabled": "⛔"}
        lines = ["🧩 <b>Pool tài khoản AI</b>"]
        for r in self.snapshot(now_ts):
            icon = icons.get(r["status"], "❔")
            line = f"• {icon} <code>{esc(r['id'])}</code> ({esc(r['provider'])}): {esc(_row_detail(r))} · {int(r.get('calls', 0))} lượt"
            if r.get("rate_limit"):
                line += f"\n   {usage.format_quota(r['rate_limit'])}"
            lines.append(line)
        lines.append("Quản lý: <code>/pool enable &lt;id&gt;</code> · <code>/pool disable &lt;id&gt;</code>")
        return "\n".join(lines)
