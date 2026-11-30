"""Hỗ trợ riêng cho Gemini CLI OAuth: đồng bộ policy/settings và parse stream-json."""

from __future__ import annotations

import json
import os
import shutil
from pathlib import Path

HERE = Path(__file__).resolve().parent
GEMINI_POLICY = HERE / "gemini-policy.toml"

GEMINI_READONLY_POLICY = """# Chính sách chỉ đọc cho vai spec-writer trên Gemini CLI.
[[rule]]
toolName = "write_file"
decision = "deny"
priority = 999
modes = ["yolo", "auto_edit", "default", "plan"]

[[rule]]
toolName = "replace"
decision = "deny"
priority = 999
modes = ["yolo", "auto_edit", "default", "plan"]

[[rule]]
toolName = "run_shell_command"
decision = "deny"
priority = 999
modes = ["yolo", "auto_edit", "default", "plan"]
"""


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


def sync_gemini_home(account_home: Path, read_only: bool = False) -> None:
    """Đồng bộ settings headless và Policy Engine chống lệnh nguy hiểm vào `<home>/.gemini/`."""
    gemini_dir = account_home / ".gemini"
    policies_dir = gemini_dir / "policies"
    policies_dir.mkdir(parents=True, exist_ok=True)
    if GEMINI_POLICY.exists():
        shutil.copy2(GEMINI_POLICY, policies_dir / "agent-flow.toml")
    ro_file = policies_dir / "agent-flow-readonly.toml"
    if read_only:
        ro_file.write_text(GEMINI_READONLY_POLICY, encoding="utf-8")
    elif ro_file.exists():
        ro_file.unlink()
    settings_path = gemini_dir / "settings.json"
    try:
        cfg = json.loads(settings_path.read_text(encoding="utf-8")) if settings_path.exists() else {}
    except (OSError, ValueError):
        cfg = {}
    cfg.setdefault("tools", {}).setdefault("shell", {})["enableInteractiveShell"] = False
    cfg.setdefault("security", {}).setdefault("folderTrust", {})["enabled"] = False
    settings_path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2), encoding="utf-8")


def _int_from(mapping: dict, *keys: str) -> int:
    for key in keys:
        val = mapping.get(key)
        if val is not None:
            return int(val)
    return 0


def _tokens_from_models(models: dict) -> tuple[int, int]:
    inp = out = 0
    for item in models.values():
        tok = (item or {}).get("tokens")
        if isinstance(tok, dict):
            inp += _int_from(tok, "prompt", "input")
            out += _int_from(tok, "candidates", "output")
    return inp, out


def extract_gemini_tokens(stats: dict) -> dict:
    """Rút tổng token từ nhiều dạng trường `stats` của Gemini CLI."""
    if not isinstance(stats, dict):
        return {"total": 0, "output": 0, "cost_usd": 0.0}
    inp = _int_from(stats, "input_tokens")
    out = _int_from(stats, "output_tokens")
    total = _int_from(stats, "total_tokens")
    if not total and isinstance(stats.get("tokens"), dict):
        tok = stats["tokens"]
        inp = _int_from(tok, "prompt", "input")
        out = _int_from(tok, "candidates", "output")
        total = _int_from(tok, "total") or (inp + out)
    if not total and isinstance(stats.get("models"), dict):
        inp, out = _tokens_from_models(stats["models"])
        total = inp + out
    return {"total": total or (inp + out), "output": out, "cost_usd": 0.0}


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


def _first_str(mapping: dict, *keys: str) -> str:
    for key in keys:
        val = mapping.get(key)
        if val:
            return str(val)
    return ""


def _apply_stream_event(ev: dict, acc: dict) -> None:
    ev_type = ev.get("type")
    if ev_type == "init":
        acc["session_id"] = _first_str(ev, "session_id", "sessionId") or None
    elif ev_type == "message" and ev.get("role") in ("assistant", "model"):
        acc["chunks"].append(str(ev.get("content") or ""))
    elif ev_type == "error":
        acc["errors"].append(_first_str(ev, "message", "error"))
    elif ev_type == "result" or ("response" in ev and not acc["result"]):
        acc["result"] = ev


def parse_gemini_stream(out: str) -> tuple[dict, dict]:
    """Đọc `stream-json` (hoặc `json`) của Gemini CLI → (data chuẩn hoá, tokens)."""
    acc: dict = {"chunks": [], "errors": [], "session_id": None, "result": {}}
    for ev in _iter_json_lines(out):
        _apply_stream_event(ev, acc)
    res = acc["result"]
    text = str(res.get("response") or res.get("result") or "".join(acc["chunks"])).strip()
    is_err = res.get("status") == "error" or bool(res.get("error"))
    if is_err and not text:
        text = str(res.get("error") or "; ".join(acc["errors"]))
    data = {"result": text, "is_error": is_err, "session_id": acc["session_id"], "errors": acc["errors"]}
    return data, extract_gemini_tokens(res.get("stats") or {})


def build_gemini_env(account_home: Path | None, read_only: bool) -> dict[str, str]:
    """Chuẩn bị env cô lập `HOME` và xoá tuyệt đối API key để ép chỉ dùng OAuth."""
    env = dict(os.environ)
    env.pop("GEMINI_API_KEY", None)
    env.pop("GOOGLE_API_KEY", None)
    if account_home is not None:
        sync_gemini_home(account_home, read_only=read_only)
        env["HOME"] = str(account_home)
        if os.name == "nt":
            env["USERPROFILE"] = str(account_home)
    return env


def build_gemini_cmd(binary: str, model: str | None, add_dirs: list[Path], read_only: bool) -> list[str]:
    """Tạo lệnh gọi Gemini CLI chế độ headless `stream-json`."""
    cmd = [binary, "-p", "", "--output-format", "stream-json",
           "--approval-mode", "plan" if read_only else "yolo"]
    if model:
        cmd += ["--model", model]
    if add_dirs:
        cmd += ["--include-directories", ",".join(str(d) for d in add_dirs)]
    return cmd
