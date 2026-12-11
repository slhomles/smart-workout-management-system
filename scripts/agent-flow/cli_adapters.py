"""Adapter gọi `claude` CLI và Antigravity CLI (`agy`, Google OAuth) qua ProviderPool.

Chỉ dùng thư viện chuẩn. Chuẩn hoá kết quả của hai CLI về cùng một dict để
`run_flow.py` và `bot.py` không phải rẽ nhánh theo nhà cung cấp.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import time
from dataclasses import dataclass, field
from pathlib import Path

import gemini_cli
import usage
from provider_pool import Account, PoolExhaustedError, ProviderPool

HERE = Path(__file__).resolve().parent
SETTINGS = HERE / "flow-settings.json"
PERM_TOOL = "mcp__flowperm__approve"
sync_agy_home = gemini_cli.sync_agy_home
parse_agy_stream = gemini_cli.parse_agy_stream
load_role_prompt = gemini_cli.load_role_prompt

LIMIT_RE = re.compile(
    r"usage limit|rate.?limit|hit your limit|limit reached|overloaded|\b529\b|"
    r"quota|resource_exhausted|\b429\b|too many requests|capacity",
    re.I,
)
AUTH_RE = re.compile(
    r"invalid_grant|not authenticated|login required|oauth.*expired|"
    r"unauthenticated|please log in|authentication required|authentication failed|re-authenticate",
    re.I,
)
RESET_EPOCH_RE = re.compile(r"limit reached\|(\d{10})")
RETRY_AFTER_RE = re.compile(r"retry\s+after\s+(\d+)\s*s", re.I)


@dataclass
class CallOptions:
    """Tham số gọi một lượt agent, tách thành object để hàm giữ <= 4 tham số."""

    role: str
    prompt: str
    cwd: Path
    add_dirs: list[Path] = field(default_factory=list)
    log_prefix: Path | None = None
    timeout: int = 2700
    claude_model: str | None = None
    gemini_model: str | None = None
    gemini_effort: str | None = None
    permission_mode: str = "auto"
    perm_config: Path | None = None
    perm_timeout: int = 1800
    read_only: bool = False
    on_proc: object | None = None


def find_cli(provider: str) -> str:
    """Tìm binary `claude` hoặc `agy` (Antigravity CLI cho slot Google/Gemini) trong PATH."""
    binary = "agy" if provider == "gemini" else "claude"
    found = shutil.which(binary)
    if not found:
        raise FileNotFoundError(f"không tìm thấy lệnh `{binary}` trong PATH")
    return found


def _kill_tree(proc: subprocess.Popen) -> None:
    if os.name == "nt":
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        return
    try:
        os.killpg(os.getpgid(proc.pid), 9)
    except OSError:
        proc.kill()


def _run_cli(cmd: list[str], opts: CallOptions, env: dict[str, str], stdin_text: str) -> tuple[int, bool, str, str]:
    kwargs: dict = {"start_new_session": True} if os.name != "nt" else {}
    proc = subprocess.Popen(
        cmd, cwd=opts.cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, encoding="utf-8", errors="replace", env=env, **kwargs,
    )
    if callable(opts.on_proc):
        opts.on_proc(proc)
    timed_out = False
    try:
        out, err = proc.communicate(stdin_text, timeout=opts.timeout)
    except subprocess.TimeoutExpired:
        timed_out = True
        _kill_tree(proc)
        out, err = proc.communicate()
    if opts.log_prefix:
        opts.log_prefix.parent.mkdir(parents=True, exist_ok=True)
        opts.log_prefix.with_suffix(".out.json").write_text(out or "", encoding="utf-8")
        opts.log_prefix.with_suffix(".err.txt").write_text(err or "", encoding="utf-8")
    return int(proc.returncode or 0), timed_out, out or "", err or ""


def _parse_reset_epoch(limit_text: str, now_val: float) -> float | None:
    m_epoch = RESET_EPOCH_RE.search(limit_text)
    if m_epoch:
        return float(int(m_epoch.group(1)))
    m_retry = RETRY_AFTER_RE.search(limit_text)
    return now_val + int(m_retry.group(1)) if m_retry else None


def detect_limit_and_auth(
    limit_text: str, rate_limit: dict | None = None, now_ts: float | None = None,
) -> tuple[bool, bool, float | None]:
    """Phát hiện (is_limit, is_auth_error, reset_epoch) từ output lỗi + rate_limit_event."""
    now_val = time.time() if now_ts is None else now_ts
    resets = [
        int(w["resetsAt"]) for w in usage.windows(rate_limit).values()
        if w.get("status") == "rejected" and w.get("resetsAt")
    ]
    if resets:
        return True, False, float(max(resets))
    if LIMIT_RE.search(limit_text):
        return True, False, _parse_reset_epoch(limit_text, now_val)
    return False, bool(AUTH_RE.search(limit_text)), None


def _build_claude_cmd(account: Account, opts: CallOptions, env: dict[str, str]) -> list[str]:
    cmd = [find_cli("claude"), "-p", "--agent", opts.role, "--settings", str(SETTINGS),
           "--output-format", "stream-json", "--verbose"]
    if opts.read_only:
        cmd += ["--tools", "Read,Grep,Glob", "--permission-mode", "dontAsk", "--permission-prompts", "none"]
    elif opts.perm_config:
        cmd += ["--permission-mode", opts.permission_mode, "--mcp-config", str(opts.perm_config),
                "--permission-prompts", "host", "--permission-prompt-tool", PERM_TOOL]
        env["MCP_TOOL_TIMEOUT"] = str((opts.perm_timeout + 600) * 1000)
    else:
        cmd += ["--permission-mode", opts.permission_mode, "--permission-prompts", "none"]
    model = account.model or opts.claude_model
    if model:
        cmd += ["--model", model]
    for d in opts.add_dirs:
        cmd += ["--add-dir", str(d)]
    return cmd


def call_claude(account: Account, opts: CallOptions) -> dict:
    """Gọi `claude -p` với tài khoản cô lập qua `CLAUDE_CONFIG_DIR`."""
    env = dict(os.environ)
    if account.home_dir is not None:
        env["CLAUDE_CONFIG_DIR"] = str(account.home_dir)
    cmd = _build_claude_cmd(account, opts, env)
    rc, timed_out, out, err = _run_cli(cmd, opts, env, opts.prompt)
    data, rate_limit = usage.parse_stream(out)
    is_error = timed_out or rc != 0 or not data or bool(data.get("is_error"))
    is_limit, is_auth, reset_at = (
        detect_limit_and_auth(err + "\n" + str(data.get("result", "")), rate_limit)
        if (is_error and not timed_out) else (False, False, None)
    )
    return {
        "rc": rc, "timed_out": timed_out, "data": data, "is_error": is_error,
        "is_limit": is_limit, "is_auth_error": is_auth, "reset_at": reset_at,
        "text": out + "\n" + err, "rate_limit": rate_limit, "tokens": usage.tokens_of(data),
    }


def call_gemini(account: Account, opts: CallOptions, repo: Path) -> dict:
    """Gọi Antigravity CLI (`agy`) bằng Google OAuth cô lập qua `HOME` (tuyệt đối không dùng API key)."""
    env = gemini_cli.build_agy_env(account.home_dir, cwd=opts.cwd)
    cmd = gemini_cli.build_agy_cmd(
        gemini_cli.AgyCmdConfig(
            binary=find_cli("gemini"),
            model=account.model or opts.gemini_model,
            effort=gemini_cli.effort_for_role(opts.role, opts.gemini_effort),
            add_dirs=tuple(opts.add_dirs),
            read_only=opts.read_only,
        )
    )
    role_md = gemini_cli.load_role_prompt(repo, opts.role)
    full_prompt = (f"=== HƯỚNG DẪN VAI TRÒ ({opts.role}) ===\n{role_md}\n\n"
                   f"=== YÊU CẦU LƯỢT NÀY ===\n{opts.prompt}\n" if role_md else opts.prompt)
    stdin_payload = gemini_cli.encode_agy_stdin(full_prompt)
    rc, timed_out, out, err = _run_cli(cmd, opts, env, stdin_payload)
    data, tokens = gemini_cli.parse_agy_stream(out)
    has_err = timed_out or rc != 0 or bool(data.get("is_error"))
    is_error = has_err or (not data.get("result") and bool(err.strip()))
    limit_text = "\n".join([err, str(data.get("result", "")), " ".join(data.get("errors") or [])])
    is_limit, is_auth, reset_at = (
        detect_limit_and_auth(limit_text) if (is_error and not timed_out) else (False, False, None)
    )
    return {
        "rc": rc, "timed_out": timed_out, "data": data, "is_error": is_error,
        "is_limit": is_limit, "is_auth_error": is_auth, "reset_at": reset_at,
        "text": out + "\n" + err, "rate_limit": None, "tokens": tokens,
    }


def call_account(account: Account, opts: CallOptions, repo: Path) -> dict:
    return call_gemini(account, opts, repo) if account.provider == "gemini" else call_claude(account, opts)


def _wait_result(sel, events: list[dict]) -> dict:
    return {
        "rc": 1, "timed_out": False, "data": {}, "is_error": True,
        "is_limit": True, "is_auth_error": False, "reset_at": sel.next_ready_at,
        "wait_seconds": sel.wait_seconds, "next_ready_id": sel.next_ready_id,
        "text": "", "rate_limit": None, "tokens": {"total": 0, "output": 0, "cost_usd": 0.0},
        "account_id": None, "provider": None, "tier": "wait", "events": events,
    }


def invoke_with_pool(pool: ProviderPool, opts: CallOptions, repo: Path, caller=None) -> dict:
    """Thử tài khoản theo pool; tự xoay sang primary khác rồi fallback trong cùng 1 lượt gọi."""
    fn = caller or call_account
    tried: set[str] = set()
    events: list[dict] = []
    while True:
        sel = pool.acquire(opts.role, exclude=tried)
        if sel.tier == "empty":
            raise PoolExhaustedError(f"không còn tài khoản nào đang bật cho vai `{opts.role}`")
        if sel.tier == "wait" or sel.account is None:
            return _wait_result(sel, events)
        acc = sel.account
        res = dict(fn(acc, opts, repo))
        res.update({"account_id": acc.id, "provider": acc.provider, "tier": sel.tier, "events": events})
        if res.get("is_limit"):
            until = pool.mark_rate_limited(acc.id, res.get("reset_at"), "rate_limit")
            events.append({"kind": "rate_limit", "account_id": acc.id, "provider": acc.provider, "until": until})
            tried.add(acc.id)
            continue
        if res.get("is_auth_error"):
            pool.mark_error(acc.id, res.get("text", "")[-300:], auth_error=True)
            events.append({"kind": "auth_error", "account_id": acc.id, "provider": acc.provider})
            tried.add(acc.id)
            continue
        if res.get("is_error"):
            pool.mark_error(acc.id, res.get("text", "")[-300:], auth_error=False)
        else:
            pool.mark_success(acc.id, res.get("tokens"), res.get("rate_limit"))
        return res
