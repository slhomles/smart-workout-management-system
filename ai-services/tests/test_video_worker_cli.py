"""Test điểm vào tiến trình worker video `app.video_worker.cli` (AVW-16).

Quy ước theo spec docs/features/ai-video-worker.md §5: `get_settings()` là đối tượng thật, chỉ `setattr` từng field;
`load_pose_rules`, `load_pose_estimator`, `create_backend_client`, `run_forever` thay bằng spy ghi lại tham số, nên
không gọi mạng, không nạp YOLO hay OpenCV. Token là dữ liệu giả lập.
"""

import logging
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import pytest

from app.core.config import Settings, get_settings
from app.video_worker import cli
from app.video_worker.backend_client import WorkerAuthError
from app.video_worker.rules import PoseRulesError
from app.video_worker.video_io import OpenCvCodec
from app.video_worker.worker import WorkerDeps

WT = "wt-test-" + "a" * 40
SHORT_TOKEN = "k" * 31
BASE = "http://backend.test"


@dataclass
class Spy:
    """Hàm giả ghi lại mọi lần gọi; `error` khác `None` thì ném lỗi đó thay vì trả `result`."""

    result: Any = None
    error: BaseException | None = None
    calls: list[tuple[tuple[Any, ...], dict[str, Any]]] = field(default_factory=list)

    def __call__(self, *args: Any, **kwargs: Any) -> Any:
        self.calls.append((args, kwargs))
        if self.error is not None:
            raise self.error
        return self.result


@dataclass
class CliSpies:
    """Bộ spy thay cho các phụ thuộc của `cli.main`."""

    load_pose_rules: Spy
    load_pose_estimator: Spy
    create_backend_client: Spy
    run_forever: Spy


@pytest.fixture
def settings(monkeypatch: pytest.MonkeyPatch) -> Settings:
    current = get_settings()
    monkeypatch.setattr(current, "ENVIRONMENT", "development")
    monkeypatch.setattr(current, "BACKEND_URL", BASE)
    monkeypatch.setattr(current, "AI_WORKER_TOKEN", WT)
    monkeypatch.setattr(current, "AI_WORKER_POLL_SECONDS", 7.5)
    return current


@pytest.fixture
def spies(monkeypatch: pytest.MonkeyPatch) -> CliSpies:
    created = CliSpies(
        load_pose_rules=Spy(result=object()),
        load_pose_estimator=Spy(result=object()),
        create_backend_client=Spy(result=object()),
        run_forever=Spy(),
    )
    for name in ("load_pose_rules", "load_pose_estimator", "create_backend_client", "run_forever"):
        monkeypatch.setattr(cli, name, getattr(created, name))
    return created


@pytest.fixture
def run_main(caplog: pytest.LogCaptureFixture) -> Callable[[list[str]], int]:
    """Chạy `cli.main` với log ở mức DEBUG, rồi kiểm log không lộ token (spec §6 ý 11)."""
    caplog.set_level(logging.DEBUG)

    def _run(argv: list[str]) -> int:
        exit_code = cli.main(argv)
        assert WT not in caplog.text
        assert SHORT_TOKEN not in caplog.text
        return exit_code

    return _run


def _assert_nothing_loaded(spies: CliSpies) -> None:
    assert spies.load_pose_rules.calls == []
    assert spies.load_pose_estimator.calls == []
    assert spies.create_backend_client.calls == []
    assert spies.run_forever.calls == []


@pytest.mark.tc("AVW-16")
def test_main_empty_token_returns_2_without_loading(
    monkeypatch: pytest.MonkeyPatch, settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    monkeypatch.setattr(settings, "AI_WORKER_TOKEN", "")

    assert run_main([]) == 2
    _assert_nothing_loaded(spies)


@pytest.mark.tc("AVW-16")
def test_main_short_token_in_production_returns_2_without_loading(
    monkeypatch: pytest.MonkeyPatch, settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    monkeypatch.setattr(settings, "AI_WORKER_TOKEN", SHORT_TOKEN)

    assert run_main([]) == 2
    _assert_nothing_loaded(spies)


@pytest.mark.tc("AVW-16")
def test_main_short_token_in_development_runs_worker(
    monkeypatch: pytest.MonkeyPatch, settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    monkeypatch.setattr(settings, "AI_WORKER_TOKEN", SHORT_TOKEN)

    assert run_main([]) == 0
    assert len(spies.run_forever.calls) == 1


@pytest.mark.tc("AVW-16")
def test_main_invalid_pose_rules_returns_2_without_loading_model(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    spies.load_pose_rules.error = PoseRulesError("x", path="version")

    assert run_main([]) == 2
    assert len(spies.load_pose_rules.calls) == 1
    assert spies.load_pose_estimator.calls == []
    assert spies.create_backend_client.calls == []
    assert spies.run_forever.calls == []


@pytest.mark.tc("AVW-16")
def test_main_missing_pose_rules_file_returns_2_without_loading_model(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    spies.load_pose_rules.error = FileNotFoundError("pose-rules.json")

    assert run_main([]) == 2
    assert spies.load_pose_estimator.calls == []
    assert spies.run_forever.calls == []


@pytest.mark.tc("AVW-16")
def test_main_model_load_failure_returns_1_without_running_worker(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    spies.load_pose_estimator.error = ImportError("No module named 'ultralytics'")

    assert run_main([]) == 1
    assert len(spies.load_pose_estimator.calls) == 1
    assert spies.run_forever.calls == []


@pytest.mark.tc("AVW-16")
def test_main_valid_setup_creates_backend_client_from_settings_and_returns_0(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    assert run_main(["--worker-id", "worker-07"]) == 0

    assert len(spies.create_backend_client.calls) == 1
    client_args, _ = spies.create_backend_client.calls[0]
    assert client_args[:2] == (get_settings().BACKEND_URL, WT)
    (deps, stop, poll_seconds), _ = spies.run_forever.calls[0]
    assert deps.backend is spies.create_backend_client.result
    assert isinstance(stop, threading.Event)
    assert poll_seconds == get_settings().AI_WORKER_POLL_SECONDS


@pytest.mark.tc("AVW-16")
def test_main_valid_setup_runs_worker_with_wired_deps_and_returns_0(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    assert run_main(["--worker-id", "worker-07"]) == 0

    assert len(spies.run_forever.calls) == 1
    (deps, _, _), _ = spies.run_forever.calls[0]
    assert isinstance(deps, WorkerDeps)
    assert deps.worker_id == "worker-07"
    assert deps.rules is spies.load_pose_rules.result
    assert deps.estimator is spies.load_pose_estimator.result
    assert isinstance(deps.codec, OpenCvCodec)


@pytest.mark.tc("AVW-16")
def test_main_without_worker_id_uses_default_worker_id(
    monkeypatch: pytest.MonkeyPatch, settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    monkeypatch.setattr(cli, "default_worker_id", lambda: "host-42")

    assert run_main([]) == 0
    (deps, _, _), _ = spies.run_forever.calls[0]
    assert deps.worker_id == "host-42"


@pytest.mark.tc("AVW-16")
def test_main_worker_auth_error_returns_2(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    spies.run_forever.error = WorkerAuthError()

    assert run_main(["--worker-id", "worker-07"]) == 2
    assert len(spies.run_forever.calls) == 1


@pytest.mark.tc("AVW-16")
def test_main_keyboard_interrupt_returns_0(
    settings: Settings, spies: CliSpies, run_main: Callable[[list[str]], int]
) -> None:
    spies.run_forever.error = KeyboardInterrupt()

    assert run_main(["--worker-id", "worker-07"]) == 0


@pytest.mark.tc("AVW-16")
def test_default_worker_id_returns_1_to_100_chars(caplog: pytest.LogCaptureFixture) -> None:
    worker_id = cli.default_worker_id()

    assert isinstance(worker_id, str)
    assert 1 <= len(worker_id) <= 100
    assert WT not in caplog.text
    assert SHORT_TOKEN not in caplog.text


@pytest.mark.tc("AVW-16")
def test_default_worker_id_long_hostname_truncates_to_100_chars(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(cli.socket, "gethostname", lambda: "h" * 150)

    worker_id = cli.default_worker_id()

    assert worker_id == "h" * 100
