"""Unit test cho pool đa tài khoản Claude + Antigravity CLI (`agy`) OAuth, adapter và dispatch handoff."""

from __future__ import annotations

import json
import sys
import types
from pathlib import Path
from unittest.mock import MagicMock

import pytest

FLOW_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = FLOW_DIR.parent.parent
if str(FLOW_DIR) not in sys.path:
    sys.path.insert(0, str(FLOW_DIR))

import bot as flow_bot  # noqa: E402
import cli_adapters  # noqa: E402
import provider_pool  # noqa: E402
import run_flow  # noqa: E402
from cli_adapters import CallOptions  # noqa: E402
from provider_pool import Account, PoolExhaustedError, ProviderPool  # noqa: E402


def _make_five_accounts(tmp_path: Path) -> list[Account]:
    acc_root = tmp_path / "accounts"
    accounts = []
    for aid, prov in provider_pool.DEFAULT_ACCOUNT_SPEC:
        d = acc_root / aid
        d.mkdir(parents=True, exist_ok=True)
        accounts.append(Account(aid, prov, d))
    return accounts


def _ok_result(text: str = "done", total: int = 100, output: int = 20) -> dict:
    return {
        "rc": 0, "timed_out": False, "data": {"result": text, "is_error": False},
        "is_error": False, "is_limit": False, "is_auth_error": False, "reset_at": None,
        "text": text, "rate_limit": None, "tokens": {"total": total, "output": output, "cost_usd": 0.0},
    }


def _limit_result(reset_at: float | None = None) -> dict:
    return {
        "rc": 1, "timed_out": False, "data": {"result": "429 RESOURCE_EXHAUSTED", "is_error": True},
        "is_error": True, "is_limit": True, "is_auth_error": False, "reset_at": reset_at,
        "text": "429 RESOURCE_EXHAUSTED", "rate_limit": None,
        "tokens": {"total": 0, "output": 0, "cost_usd": 0.0},
    }


def _auth_result() -> dict:
    return {
        "rc": 1, "timed_out": False, "data": {"result": "invalid_grant: login required", "is_error": True},
        "is_error": True, "is_limit": False, "is_auth_error": True, "reset_at": None,
        "text": "invalid_grant: login required", "rate_limit": None,
        "tokens": {"total": 0, "output": 0, "cost_usd": 0.0},
    }


def test_discover_accounts_from_dir_config_and_legacy(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("FLOW_ACCOUNTS_DIR", raising=False)
    monkeypatch.setattr(provider_pool, "DEFAULT_ACCOUNTS_DIR", tmp_path / "nonexistent")

    legacy = provider_pool.discover_accounts(tmp_path)
    assert [(a.id, a.provider, a.home_dir) for a in legacy] == [("claude-default", "claude", None)]

    acc_root = tmp_path / "accounts"
    for aid, _ in provider_pool.DEFAULT_ACCOUNT_SPEC:
        (acc_root / aid).mkdir(parents=True)
    discovered = provider_pool.discover_accounts(tmp_path, acc_root)
    assert [a.id for a in discovered] == ["claude-1", "claude-2", "gemini-1", "gemini-2", "gemini-3"]

    cfg_path = tmp_path / "pool-config.json"
    cfg_path.write_text(json.dumps({"accounts": [
        {"id": "claude-a", "provider": "claude", "dir": str(acc_root / "claude-1"), "model": "sonnet"},
        {"id": "gemini-a", "provider": "gemini", "dir": str(acc_root / "gemini-1")},
    ]}), encoding="utf-8")
    custom = provider_pool.discover_accounts(tmp_path, acc_root)
    assert [(a.id, a.provider, a.model) for a in custom] == [
        ("claude-a", "claude", "sonnet"), ("gemini-a", "gemini", None),
    ]


def test_lru_round_robin_within_primary_group(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))

    orch_picks = [pool.acquire("orchestrator", now_ts=1000.0 + i).account.id for i in range(4)]
    assert orch_picks == ["claude-1", "claude-2", "claude-1", "claude-2"]

    impl_picks = [pool.acquire("implementer", now_ts=2000.0 + i).account.id for i in range(6)]
    assert impl_picks == ["gemini-1", "gemini-2", "gemini-3", "gemini-1", "gemini-2", "gemini-3"]


def test_orchestrator_fallback_and_primary_recovery(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    now_t = 5000.0
    pool.mark_rate_limited("claude-1", reset_at=now_t + 300, now_ts=now_t)
    pool.mark_rate_limited("claude-2", reset_at=now_t + 600, now_ts=now_t)

    sel_fb = pool.acquire("orchestrator", now_ts=now_t + 10)
    assert sel_fb.tier == "fallback"
    assert sel_fb.account and sel_fb.account.id == "gemini-1"

    sel_recovered = pool.acquire("orchestrator", now_ts=now_t + 301)
    assert sel_recovered.tier == "primary"
    assert sel_recovered.account and sel_recovered.account.id == "claude-1"


def test_implementer_fallback_and_primary_recovery(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    now_t = 6000.0
    for idx, gid in enumerate(("gemini-1", "gemini-2", "gemini-3")):
        pool.mark_rate_limited(gid, reset_at=now_t + 400 + idx * 100, now_ts=now_t)

    sel_fb = pool.acquire("implementer", now_ts=now_t + 10)
    assert sel_fb.tier == "fallback"
    assert sel_fb.account and sel_fb.account.provider == "claude"

    sel_back = pool.acquire("implementer", now_ts=now_t + 405)
    assert sel_back.tier == "primary"
    assert sel_back.account and sel_back.account.id == "gemini-1"


def test_invoke_with_pool_fails_over_in_same_call_for_orchestrator_and_implementer(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    seen: list[str] = []

    def fake_caller_orch(acc: Account, _opts: CallOptions, _repo: Path) -> dict:
        seen.append(acc.id)
        if acc.provider == "claude":
            return _limit_result()
        return _ok_result(f"ok-{acc.id}")

    opts_orch = CallOptions(role="orchestrator", prompt="hi", cwd=tmp_path)
    res_orch = cli_adapters.invoke_with_pool(pool, opts_orch, REPO_ROOT, caller=fake_caller_orch)
    assert not res_orch["is_error"]
    assert res_orch["account_id"] == "gemini-1" and res_orch["tier"] == "fallback"
    assert seen == ["claude-1", "claude-2", "gemini-1"]

    # Implementer: 3 Gemini hết quota -> tự chuyển sang claude-1 ngay (sau khi bật lại claude-1).
    pool.set_enabled("claude-1", True)
    seen_impl: list[str] = []

    def fake_caller_impl(acc: Account, _opts: CallOptions, _repo: Path) -> dict:
        seen_impl.append(acc.id)
        if acc.provider == "gemini":
            return _limit_result()
        return _ok_result(f"ok-{acc.id}")

    opts_impl = CallOptions(role="implementer", prompt="code", cwd=tmp_path)
    res_impl = cli_adapters.invoke_with_pool(pool, opts_impl, REPO_ROOT, caller=fake_caller_impl)
    assert not res_impl["is_error"]
    assert res_impl["account_id"] == "claude-1" and res_impl["tier"] == "fallback"
    assert seen_impl == ["gemini-2", "gemini-3", "gemini-1", "claude-1"]


def test_invoke_with_pool_waits_only_when_all_five_cooldown(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    import time as _time

    base = _time.time()
    resets = {
        "claude-1": base + 900,
        "claude-2": base + 700,
        "gemini-1": base + 500,
        "gemini-2": base + 240,  # hồi sớm nhất
        "gemini-3": base + 600,
    }
    tried: list[str] = []

    def all_limited(acc: Account, _opts: CallOptions, _repo: Path) -> dict:
        tried.append(acc.id)
        return _limit_result(reset_at=resets[acc.id])

    res = cli_adapters.invoke_with_pool(
        pool, CallOptions(role="orchestrator", prompt="p", cwd=tmp_path), REPO_ROOT, caller=all_limited,
    )
    assert len(tried) == 5
    assert res["is_limit"] and res["tier"] == "wait"
    assert res["next_ready_id"] == "gemini-2"
    assert 220 <= res["wait_seconds"] <= 260


def test_auth_error_quarantines_account_and_fails_over(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    seen: list[str] = []

    def auth_then_ok(acc: Account, _opts: CallOptions, _repo: Path) -> dict:
        seen.append(acc.id)
        if acc.id == "gemini-1":
            return _auth_result()
        return _ok_result("ok")

    res = cli_adapters.invoke_with_pool(
        pool, CallOptions(role="implementer", prompt="p", cwd=tmp_path), REPO_ROOT, caller=auth_then_ok,
    )
    assert not res["is_error"]
    assert res["account_id"] == "gemini-2"
    assert any(ev["kind"] == "auth_error" and ev["account_id"] == "gemini-1" for ev in res["events"])
    snap = {r["id"]: r for r in pool.snapshot()}
    assert snap["gemini-1"]["status"] == "cooldown"
    assert snap["gemini-1"]["cooldown_reason"] == "auth_error"


def test_enable_disable_and_exhausted_pool(tmp_path: Path) -> None:
    pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    assert not pool.set_enabled("unknown-id", False)
    assert pool.set_enabled("claude-1", False)
    assert pool.acquire("orchestrator", now_ts=100.0).account.id == "claude-2"

    for acc in pool.accounts:
        pool.set_enabled(acc.id, False)
    with pytest.raises(PoolExhaustedError):
        cli_adapters.invoke_with_pool(pool, CallOptions(role="orchestrator", prompt="p", cwd=tmp_path), REPO_ROOT)

    pool.set_enabled("claude-1", True)
    status_html = pool.format_status(now_ts=100.0)
    assert "claude-1" in status_html and "sẵn sàng" in status_html and "đã tắt" in status_html


def test_agy_adapter_enforces_oauth_and_parses_stream(tmp_path: Path, monkeypatch) -> None:
    home_dir = tmp_path / "accounts" / "gemini-1"
    home_dir.mkdir(parents=True)
    acc = Account("gemini-1", "gemini", home_dir)
    monkeypatch.setenv("GEMINI_API_KEY", "strip-me")
    monkeypatch.setenv("GOOGLE_API_KEY", "strip-me-too")
    monkeypatch.setattr(cli_adapters, "find_cli", lambda _p: "/usr/local/bin/agy")

    captured: dict = {}
    stream_out = "\n".join([
        json.dumps({"event": "init", "conversation_id": "agy-conv-1"}),
        json.dumps({"event": "step_update", "step_update": {"step_type": "agent_response", "text_delta": "Hello "}}),
        json.dumps({"event": "step_update", "step_update": {"step_type": "agent_response", "text_delta": "world"}}),
        json.dumps({"event": "result", "result": {
            "status": "SUCCESS", "conversation_id": "agy-conv-1", "response": "Hello world",
            "usage": {"input_tokens": 120, "output_tokens": 30, "total_tokens": 150},
        }}),
    ])

    def fake_run(cmd, _opts, env, stdin_text):
        captured.update(cmd=cmd, env=env, stdin=stdin_text)
        return 0, False, stream_out, ""

    monkeypatch.setattr(cli_adapters, "_run_cli", fake_run)
    opts = CallOptions(role="implementer", prompt="Do T01", cwd=tmp_path, add_dirs=[tmp_path / "state"])
    res = cli_adapters.call_gemini(acc, opts, REPO_ROOT)
    assert not res["is_error"]
    assert res["data"]["result"] == "Hello world"
    assert res["data"]["session_id"] == "agy-conv-1"
    assert res["tokens"] == {"total": 150, "output": 30, "cost_usd": 0.0}
    assert "GEMINI_API_KEY" not in captured["env"]
    assert "GOOGLE_API_KEY" not in captured["env"]
    assert captured["env"]["HOME"] == str(home_dir)
    assert ["--mode", "auto"] == captured["cmd"][captured["cmd"].index("--mode"):captured["cmd"].index("--mode") + 2]
    assert str(cli_adapters.gemini_cli.AGY_SETTINGS) in captured["cmd"]
    stdin_obj = json.loads(captured["stdin"].strip())
    assert stdin_obj["event"] == "user"
    assert "IMPLEMENTER" in stdin_obj["message"]["content"]
    assert "Do T01" in stdin_obj["message"]["content"]


def test_agy_adapter_syncs_home_readonly_and_auth_error(tmp_path: Path, monkeypatch) -> None:
    home_dir = tmp_path / "accounts" / "gemini-2"
    cfg_dir = home_dir / ".gemini" / "antigravity-cli"
    cfg_dir.mkdir(parents=True)
    (cfg_dir / "settings.json").write_text(json.dumps({"modelProvider": "gemini-api-key"}), encoding="utf-8")
    acc = Account("gemini-2", "gemini", home_dir)
    monkeypatch.setattr(cli_adapters, "find_cli", lambda _p: "/usr/local/bin/agy")
    captured: dict = {}
    ok_stream = json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": "ok"}})

    def run_ok(cmd, _o, _e, _s):
        captured["cmd"] = cmd
        return 0, False, ok_stream, ""

    monkeypatch.setattr(cli_adapters, "_run_cli", run_ok)
    cli_adapters.call_gemini(acc, CallOptions(role="implementer", prompt="x", cwd=tmp_path), REPO_ROOT)
    settings = json.loads((cfg_dir / "settings.json").read_text(encoding="utf-8"))
    assert settings["modelProvider"] == ""
    assert str(tmp_path) in settings["trustedWorkspaces"]
    assert "auto" in captured["cmd"]
    assert str(cli_adapters.gemini_cli.AGY_SETTINGS) in captured["cmd"]

    auth_stream = json.dumps({"event": "result", "result": {"status": "ERROR", "error": "authentication failed or timed out"}})

    def run_auth_err(cmd, _o, _e, _s):
        captured["cmd"] = cmd
        return 1, False, auth_stream, "authentication required"

    monkeypatch.setattr(cli_adapters, "_run_cli", run_auth_err)
    res_ro = cli_adapters.call_gemini(acc, CallOptions(role="spec-writer", prompt="s", cwd=tmp_path, read_only=True), REPO_ROOT)
    assert "plan" in captured["cmd"]
    assert str(cli_adapters.gemini_cli.AGY_SETTINGS_READONLY) in captured["cmd"]
    assert res_ro["is_error"]
    assert res_ro["is_auth_error"]


def test_detect_limit_and_auth_patterns() -> None:
    is_lim, is_auth, reset = cli_adapters.detect_limit_and_auth("Error 429 RESOURCE_EXHAUSTED, Retry after 120s",
                                                                now_ts=1000.0)
    assert is_lim and not is_auth and reset == 1120.0

    is_lim2, is_auth2, reset2 = cli_adapters.detect_limit_and_auth("OAuth invalid_grant: please log in")
    assert not is_lim2 and is_auth2 and reset2 is None

    is_lim3, is_auth3, reset3 = cli_adapters.detect_limit_and_auth("authentication failed or timed out")
    assert not is_lim3 and is_auth3 and reset3 is None


def _make_stub_flow(tmp_path: Path) -> tuple[run_flow.Flow, Path]:
    flow = object.__new__(run_flow.Flow)
    flow.module = "be-audit-log"
    flow.state_dir = tmp_path / "state"
    flow.shared_dir = tmp_path / "shared"
    flow.logs = tmp_path / "logs"
    flow.dispatch_file = flow.state_dir / "dispatch.md"
    flow.impl_report_file = flow.state_dir / "implementer-report.md"
    flow.warnings = []
    flow.state_dir.mkdir(parents=True)
    flow.logs.mkdir(parents=True)
    brief = flow.state_dir / "brief.md"
    brief.write_text("# brief\n", encoding="utf-8")
    return flow, brief


def test_runner_driven_dispatch_handoff(tmp_path: Path) -> None:
    flow, brief = _make_stub_flow(tmp_path)
    calls: list[str] = []

    def fake_invoke(role: str, prompt: str, log_prefix: Path, perm_config=None) -> dict:
        calls.append(role)
        if len(calls) == 1:
            flow.dispatch_file.write_text("PHIẾU GIAO VIỆC — T01\n", encoding="utf-8")
            return {**_ok_result("Dispatched T01", 50, 10), "account_id": "claude-1", "provider": "claude"}
        if len(calls) == 2:
            assert "PHIẾU GIAO VIỆC — T01" in prompt
            return {**_ok_result("STATUS: DONE\nTASK: T01", 200, 60), "account_id": "gemini-1", "provider": "gemini"}
        assert "implementer-report.md" in prompt
        return {**_ok_result("Reviewed T01", 80, 15), "account_id": "claude-2", "provider": "claude"}

    flow.invoke_role = fake_invoke  # type: ignore[method-assign]
    res = flow.run_iteration(1, brief, None)
    assert calls == ["orchestrator", "implementer", "orchestrator"]
    assert res["route"] == "orch:claude-1 → impl:gemini-1 → orch:claude-2"
    assert res["tokens"] == {"total": 330, "output": 85, "cost_usd": 0.0}
    assert not flow.dispatch_file.exists() and (flow.state_dir / "dispatch.last.md").exists()
    assert "STATUS: DONE" in flow.impl_report_file.read_text(encoding="utf-8")


def test_runner_dispatch_restores_ticket_on_pool_wait(tmp_path: Path) -> None:
    flow, brief = _make_stub_flow(tmp_path)

    def limit_on_impl(role: str, _prompt: str, _log: Path, _perm=None) -> dict:
        if role == "orchestrator":
            flow.dispatch_file.write_text("PHIẾU T02\n", encoding="utf-8")
            return {**_ok_result("Dispatched T02"), "account_id": "claude-1", "provider": "claude"}
        return {**_limit_result(), "account_id": None, "provider": None, "wait_seconds": 300, "next_ready_id": "gemini-1"}

    flow.invoke_role = limit_on_impl  # type: ignore[method-assign]
    res_lim = flow.run_iteration(2, brief, None)
    assert res_lim["is_limit"]
    assert flow.dispatch_file.read_text(encoding="utf-8") == "PHIẾU T02\n"


def test_bot_cmd_pool_enable_disable_and_status(tmp_path: Path) -> None:
    bot = object.__new__(flow_bot.Bot)
    bot.pool = ProviderPool(tmp_path, _make_five_accounts(tmp_path))
    bot.reply = MagicMock()
    bot.announce = MagicMock()
    bot.name = lambda who: f"User {who}"

    bot.cmd_pool("tok", 123, "phuc", [])
    assert "Pool tài khoản AI" in bot.reply.call_args[0][2]

    bot.cmd_pool("tok", 123, "phuc", ["disable", "gemini-2"])
    assert "đã TẮT" in bot.announce.call_args[0][1]
    assert {r["id"]: r["status"] for r in bot.pool.snapshot()}["gemini-2"] == "disabled"

    bot.cmd_pool("tok", 123, "phuc", ["enable", "gemini-2"])
    assert "đã BẬT" in bot.announce.call_args[0][1]
    assert {r["id"]: r["status"] for r in bot.pool.snapshot()}["gemini-2"] == "ready"

    bot.reply.reset_mock()
    bot.cmd_pool("tok", 123, "phuc", ["disable", "nope"])
    assert "Không thấy tài khoản" in bot.reply.call_args[0][2]
    assert isinstance(types.SimpleNamespace(), types.SimpleNamespace)


def test_agy_settings_allows_safe_shell_utils_and_keeps_dangerous_denies() -> None:
    cfg = json.loads((FLOW_DIR / "agy-settings.json").read_text(encoding="utf-8"))
    allow = set(cfg["permissions"]["allow"])
    deny = set(cfg["permissions"]["deny"])
    for rule in ("command(ls)", "command(find)", "command(cat)", "command(grep)", "command(python)", "command(npx)"):
        assert rule in allow
    for rule in ("command(git commit)", "command(git push)", "command(rm -rf)", "command(gh)", "read_url(*)"):
        assert rule in deny


@pytest.mark.parametrize(
    ("role", "expected_effort"),
    [
        ("implementer", "high"),
        ("IMPLEMENTER", "high"),
        ("orchestrator", "xhigh"),
        ("spec-writer", "xhigh"),
        ("integrator", "xhigh"),
        ("verifier", "xhigh"),
    ],
)
def test_agy_effort_high_only_for_implementer_and_xhigh_for_other_roles(
    tmp_path: Path, monkeypatch, role: str, expected_effort: str,
) -> None:
    home_dir = tmp_path / "accounts" / "gemini-1"
    home_dir.mkdir(parents=True)
    acc = Account("gemini-1", "gemini", home_dir)
    monkeypatch.setattr(cli_adapters, "find_cli", lambda _p: "/usr/local/bin/agy")
    captured: dict = {}
    ok_stream = json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": "ok"}})

    def run_ok(cmd, _o, _e, _s):
        captured["cmd"] = cmd
        return 0, False, ok_stream, ""

    monkeypatch.setattr(cli_adapters, "_run_cli", run_ok)
    cli_adapters.call_gemini(acc, CallOptions(role=role, prompt="x", cwd=tmp_path), REPO_ROOT)
    idx = captured["cmd"].index("--effort")
    assert captured["cmd"][idx:idx + 2] == ["--effort", expected_effort]


def test_agy_explicit_effort_overrides_role_default(tmp_path: Path, monkeypatch) -> None:
    home_dir = tmp_path / "accounts" / "gemini-1"
    home_dir.mkdir(parents=True)
    acc = Account("gemini-1", "gemini", home_dir)
    monkeypatch.setattr(cli_adapters, "find_cli", lambda _p: "/usr/local/bin/agy")
    captured: dict = {}
    ok_stream = json.dumps({"event": "result", "result": {"status": "SUCCESS", "response": "ok"}})

    def run_ok(cmd, _o, _e, _s):
        captured["cmd"] = cmd
        return 0, False, ok_stream, ""

    monkeypatch.setattr(cli_adapters, "_run_cli", run_ok)
    cli_adapters.call_gemini(
        acc, CallOptions(role="implementer", prompt="x", cwd=tmp_path, gemini_effort="medium"), REPO_ROOT,
    )
    idx = captured["cmd"].index("--effort")
    assert captured["cmd"][idx:idx + 2] == ["--effort", "medium"]
