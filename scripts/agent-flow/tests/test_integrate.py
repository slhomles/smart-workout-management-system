"""Unit và integration test cho scripts/agent-flow/integrate.py (sync_main + git identity)."""

from __future__ import annotations

import json
import subprocess
import sys
import types
from pathlib import Path

FLOW_DIR = Path(__file__).resolve().parent.parent
if str(FLOW_DIR) not in sys.path:
    sys.path.insert(0, str(FLOW_DIR))

import integrate  # noqa: E402


def _git(cwd: Path, *args: str, env: dict[str, str] | None = None) -> str:
    proc = subprocess.run(
        ["git", *args],
        cwd=cwd,
        env=env,
        capture_output=True,
        text=True,
        encoding="utf-8",
        check=True,
    )
    return proc.stdout.strip()


def _make_flow(
    tmp_path: Path,
    rotation: str = "owner",
    owner: str = "owner1",
    team_cfg: dict | None = None,
) -> types.SimpleNamespace:
    state_dir = tmp_path / "state"
    state_dir.mkdir(parents=True, exist_ok=True)
    return types.SimpleNamespace(
        wt=tmp_path / "wt",
        state_dir=state_dir,
        run_file=state_dir / "run.json",
        run_info={},
        base_sha="",
        python=Path(sys.executable),
        module="demo-mod",
        spec={"branch": "feat/demo", "meta": {"commit_scope": "demo"}},
        target=types.SimpleNamespace(root="backend"),
        rotation=rotation,
        owner=owner,
        team_cfg=team_cfg or {},
    )


def _setup_diverged_repos(tmp_path: Path) -> tuple[Path, Path]:
    """Tạo origin.git + worktree nhánh feat/demo đã rẽ nhánh khỏi origin/main (không sửa git config)."""
    ident = ["-c", "user.name=Init User", "-c", "user.email=init@example.com"]
    origin = tmp_path / "origin.git"
    _git(tmp_path, "init", "--bare", "-b", "main", str(origin))

    seed = tmp_path / "seed"
    _git(tmp_path, "clone", str(origin), str(seed))
    (seed / "base.txt").write_text("v1\n", encoding="utf-8")
    _git(seed, "add", "base.txt")
    _git(seed, *ident, "commit", "-m", "chore: init")
    _git(seed, "push", "-u", "origin", "main")

    wt = tmp_path / "wt"
    _git(tmp_path, "clone", str(origin), str(wt))
    _git(wt, "checkout", "-b", "feat/demo")
    (wt / "feature.txt").write_text("feature\n", encoding="utf-8")
    _git(wt, "add", "feature.txt")
    _git(wt, *ident, "commit", "-m", "feat(demo): add feature")

    (seed / "main_update.txt").write_text("from main\n", encoding="utf-8")
    _git(seed, "add", "main_update.txt")
    _git(seed, *ident, "commit", "-m", "chore: advance main")
    _git(seed, "push", "origin", "main")
    return origin, wt


def test_merge_identity_args_uses_saved_identity_and_team_fallbacks(tmp_path: Path) -> None:
    team_cfg = {
        "git": {"rotation": "owner"},
        "members": {
            "owner1": {"name": "Owner One", "git_email": "owner1@example.com"},
            "owner2": {"name": "Owner Two", "git_email": "owner2@example.com"},
        },
    }
    flow = _make_flow(tmp_path, rotation="owner", owner="owner2", team_cfg=team_cfg)
    assert integrate.merge_identity_args(flow) == [
        "-c",
        "user.name=Owner Two",
        "-c",
        "user.email=owner2@example.com",
    ]

    saved = {"key": "owner1", "name": "Saved Name", "email": "saved@example.com"}
    (flow.state_dir / "git-identity.json").write_text(json.dumps(saved), encoding="utf-8")
    assert integrate.merge_identity_args(flow) == [
        "-c",
        "user.name=Saved Name",
        "-c",
        "user.email=saved@example.com",
    ]

    commit_flow = _make_flow(
        tmp_path / "commit-mode",
        rotation="commit",
        owner="",
        team_cfg={"git": {"rotation": "commit"}, "members": team_cfg["members"]},
    )
    assert integrate.merge_identity_args(commit_flow) == [
        "-c",
        "user.name=Owner One",
        "-c",
        "user.email=owner1@example.com",
    ]

    off_flow = _make_flow(tmp_path / "off-mode", rotation="off", owner="owner1", team_cfg=team_cfg)
    assert integrate.merge_identity_args(off_flow) == []


def test_sync_main_succeeds_without_global_git_identity(tmp_path: Path, monkeypatch) -> None:
    """Tái hiện lỗi trên VM sạch (không có ~/.gitconfig user.name/email): sync_main vẫn gộp được main."""
    _, wt = _setup_diverged_repos(tmp_path)
    team_cfg = {
        "git": {"rotation": "owner"},
        "members": {
            "owner1": {"name": "Test Owner", "git_email": "test.owner@example.com"},
        },
    }
    team_file = tmp_path / "team.json"
    team_file.write_text(json.dumps(team_cfg), encoding="utf-8")

    flow = _make_flow(tmp_path / "flow-mod", rotation="owner", owner="owner1", team_cfg=team_cfg)
    flow.wt = wt
    (flow.state_dir / "git-identity.json").write_text(
        json.dumps({"key": "owner1", "name": "Test Owner", "email": "test.owner@example.com"}),
        encoding="utf-8",
    )

    empty_home = tmp_path / "empty-home"
    empty_home.mkdir()
    empty_gitconfig = empty_home / ".gitconfig"
    empty_gitconfig.write_text("", encoding="utf-8")

    monkeypatch.setenv("HOME", str(empty_home))
    monkeypatch.setenv("GIT_CONFIG_GLOBAL", str(empty_gitconfig))
    monkeypatch.setenv("GIT_CONFIG_NOSYSTEM", "1")
    monkeypatch.setenv("FLOW_TEAM_CONFIG", str(team_file))
    for var in ("GIT_AUTHOR_NAME", "GIT_AUTHOR_EMAIL", "GIT_COMMITTER_NAME", "GIT_COMMITTER_EMAIL"):
        monkeypatch.delenv(var, raising=False)

    logs: list[str] = []
    merged = integrate.sync_main(flow, logs.append)

    assert merged is True
    assert _git(wt, "log", "-1", "--format=%an|%ae|%s") == (
        "Test Owner|test.owner@example.com|chore(demo): merge main into feat/demo"
    )
    assert _git(wt, "rev-parse", "HEAD^2") == _git(wt, "rev-parse", "origin/main")
    assert (wt / "main_update.txt").read_text(encoding="utf-8") == "from main\n"
