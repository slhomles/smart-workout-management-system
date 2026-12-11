"""Hỗ trợ chạy Antigravity CLI (`agy`) bằng Google OAuth cho các slot `gemini-*`.

`@google/gemini-cli` đã ngừng hỗ trợ OAuth cá nhân từ 18/06/2026 và chuyển sang
Antigravity CLI (`agy`). Module này chuẩn hoá env cô lập theo `HOME`, truyền
prompt dạng NDJSON qua `--input-format stream-json`, nạp luật chặn lệnh qua
`--settings agy-settings.json` và parse `--output-format stream-json`.
"""

from __future__ import annotations

from dataclasses import dataclass
import json
import os
from pathlib import Path

HERE = Path(__file__).resolve().parent
AGY_SETTINGS = HERE / "agy-settings.json"
AGY_SETTINGS_READONLY = HERE / "agy-settings-readonly.json"
IMPLEMENTER_ROLE = "implementer"
IMPLEMENTER_EFFORT = "high"
NON_IMPLEMENTER_EFFORT = "xhigh"


@dataclass(frozen=True)
class AgyCmdConfig:
    """Tham số dựng lệnh `agy` (gom thành object để giữ hàm <= 4 tham số)."""

    binary: str
    model: str | None = None
    effort: str | None = None
    add_dirs: tuple[Path, ...] = ()
    read_only: bool = False


def effort_for_role(role: str, override: str | None = None) -> str:
    """Chỉ vai `implementer` dùng `high`; mọi vai trò khác (orchestrator, spec-writer, integrator...) dùng `xhigh`."""
    if override:
        return override
    return IMPLEMENTER_EFFORT if role.strip().lower() == IMPLEMENTER_ROLE else NON_IMPLEMENTER_EFFORT


def load_role_prompt(repo: Path, role: str) -> str:
    """Đọc hướng dẫn vai trò từ `.claude/agents/<role>.md`, bỏ YAML frontmatter."""
    path = repo / ".claude" / "agents" / f"{role}.md"
    if not path.exists():
        return ""
    text = path.read_text(encoding="utf-8").strip()
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) == 3:
            return parts[2].strip()
    return text


def sync_agy_home(account_home: Path, cwd: Path | None = None) -> None:
    """Đảm bảo `<home>/.gemini/antigravity-cli/settings.json` tin cậy `cwd` và không bật API key."""
    cfg_dir = account_home / ".gemini" / "antigravity-cli"
    cfg_dir.mkdir(parents=True, exist_ok=True)
    settings_path = cfg_dir / "settings.json"
    try:
        cfg = json.loads(settings_path.read_text(encoding="utf-8")) if settings_path.exists() else {}
    except (OSError, ValueError):
        cfg = {}
    if cfg.get("modelProvider"):
        cfg["modelProvider"] = ""
    if cwd is not None:
        trusted = list(cfg.get("trustedWorkspaces") or [])
        cwd_str = str(cwd)
        if cwd_str not in trusted:
            trusted.append(cwd_str)
        cfg["trustedWorkspaces"] = trusted
    settings_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")


def _extract_agy_tokens(usage_obj: dict) -> dict:
    if not isinstance(usage_obj, dict):
        return {"total": 0, "output": 0, "cost_usd": 0.0}
    inp = int(usage_obj.get("input_tokens") or 0)
    out = int(usage_obj.get("output_tokens") or 0)
    total = int(usage_obj.get("total_tokens") or (inp + out))
    return {"total": total, "output": out, "cost_usd": 0.0}


def _iter_json_lines(text: str) -> list[dict]:
    events: list[dict] = []
    for raw in (text or "").splitlines():
        line = raw.strip()
        if not line.startswith("{"):
            continue
        try:
            item = json.loads(line)
        except ValueError:
            continue
        if isinstance(item, dict):
            events.append(item)
    return events


def _extract_step_delta(ev: dict) -> str:
    step = ev.get("step_update")
    if not isinstance(step, dict) or step.get("step_type") != "agent_response":
        return ""
    return str(step.get("text_delta") or "")


def _apply_agy_event(ev: dict, acc: dict) -> None:
    ev_name = ev.get("event")
    if ev_name == "init":
        acc["session_id"] = ev.get("conversation_id")
    elif ev_name == "step_update":
        delta = _extract_step_delta(ev)
        if delta:
            acc["chunks"].append(delta)
    elif ev_name == "result" and isinstance(ev.get("result"), dict):
        acc["result"] = ev["result"]
    elif not acc["result"] and "status" in ev:
        # Fallback cho `--output-format json` (1 object duy nhất, không bọc trong `event`).
        acc["result"] = ev


def _is_agy_error(res: dict) -> bool:
    if res.get("error"):
        return True
    status = str(res.get("status") or "").upper()
    return bool(status) and status != "SUCCESS"


def _resolve_agy_text(res: dict, chunks: list[str], is_err: bool) -> str:
    text = str(res.get("response") or "".join(chunks)).strip()
    if text:
        return text
    return str(res.get("error") or "") if is_err else ""


def parse_agy_stream(out: str) -> tuple[dict, dict]:
    """Đọc `stream-json` (hoặc `json`) của `agy` → (data chuẩn hoá, tokens)."""
    acc: dict = {"chunks": [], "session_id": None, "result": {}}
    for ev in _iter_json_lines(out):
        _apply_agy_event(ev, acc)
    res = acc["result"]
    is_err = _is_agy_error(res)
    err_val = res.get("error")
    data = {
        "result": _resolve_agy_text(res, acc["chunks"], is_err),
        "is_error": is_err,
        "session_id": res.get("conversation_id") or acc["session_id"],
        "errors": [str(err_val)] if err_val else [],
        "num_turns": res.get("num_turns"),
    }
    return data, _extract_agy_tokens(res.get("usage") or {})


def build_agy_env(account_home: Path | None, cwd: Path | None = None) -> dict[str, str]:
    """Chuẩn bị env cô lập `HOME` và xoá tuyệt đối API key để ép chỉ dùng Google OAuth."""
    env = dict(os.environ)
    env.pop("GEMINI_API_KEY", None)
    env.pop("GOOGLE_API_KEY", None)
    if account_home is not None:
        sync_agy_home(account_home, cwd=cwd)
        env["HOME"] = str(account_home)
        if os.name == "nt":
            env["USERPROFILE"] = str(account_home)
    return env


def build_agy_cmd(cfg: AgyCmdConfig) -> list[str]:
    """Tạo lệnh gọi Antigravity CLI (`agy`) chế độ headless `stream-json`."""
    settings_file = AGY_SETTINGS_READONLY if cfg.read_only else AGY_SETTINGS
    cmd = [
        cfg.binary,
        "--input-format", "stream-json",
        "--output-format", "stream-json",
        "--mode", "plan" if cfg.read_only else "auto",
        "--disable-slash-commands",
        "--settings", str(settings_file),
    ]
    if cfg.model:
        cmd += ["--model", cfg.model]
    if cfg.effort:
        cmd += ["--effort", cfg.effort]
    for d in cfg.add_dirs:
        cmd += ["--add-dir", str(d)]
    return cmd


def encode_agy_stdin(prompt: str) -> str:
    """Đóng gói prompt thành 1 dòng NDJSON `user` cho `agy --input-format stream-json`."""
    return json.dumps({"event": "user", "message": {"content": prompt}}, ensure_ascii=False) + "\n"
