"""Unit test cho hồ sơ tái lập C8 `sw-run/v1` (PKEV-12)."""

import getpass
import hashlib
import json
import os
import socket
import subprocess
import sys
from datetime import datetime, timedelta, timezone
from importlib import metadata
from pathlib import Path, PurePosixPath, PureWindowsPath
from types import SimpleNamespace
from typing import Any

import numpy as np
import PIL
import pytest

from app.eval.pose_accuracy import manifest
from app.eval.pose_accuracy.manifest import (
    RUN_SCHEMA,
    DatasetCheck,
    GitState,
    ManifestEnv,
    ModelFile,
    RunInputs,
    build_run_manifest,
    check_datasets,
    collect_hardware,
    model_file_from_path,
    read_git_state,
    sanitize_argv,
)
from app.eval.pose_data.errors import EvalConfigError

EXPECTED_RUN_KEYS = [
    "schema",
    "run_id",
    "created_at",
    "git_sha",
    "git_dirty",
    "command",
    "seed",
    "datasets",
    "models",
    "libs",
    "hardware",
    "job",
]


def _fake_metadata_version(versions: dict[str, str]) -> Any:
    def _lookup(package_name: str) -> str:
        if package_name in versions:
            return versions[package_name]
        raise metadata.PackageNotFoundError(package_name)

    return _lookup


def _make_manifest_json(tmp_path: Path, dataset_id: str, file_name: str, expected_sha: str) -> Path:
    payload: dict[str, Any] = {
        "version": 1,
        "datasets": [
            {
                "id": dataset_id,
                "title": "Dataset Test",
                "homepage": "https://example.org/ds",
                "license": "Research only",
                "citation": "Author 2026",
                "access": "direct",
                "accessed": "2026-12-11",
                "files": [
                    {
                        "name": file_name,
                        "url": None,
                        "sha256": expected_sha,
                        "bytes": 12,
                    }
                ],
            }
        ],
    }
    manifest_file = tmp_path / "manifest.json"
    manifest_file.write_text(json.dumps(payload), encoding="utf-8")
    return manifest_file


# --- PKEV-12: hồ sơ tái lập không lộ đường dẫn tuyệt đối, hostname, username -------------------------------------


def _assert_manifest_core_fields(
    result: dict[str, Any],
    model_id: str,
    task_bytes: bytes,
    tmp_path: Path,
) -> None:
    assert list(result) == EXPECTED_RUN_KEYS
    assert (result["schema"], result["git_sha"], result["git_dirty"], result["job"]) == (
        RUN_SCHEMA,
        "a" * 40,
        False,
        None,
    )
    assert result["created_at"] == "2026-12-13T01:02:03Z"
    assert result["command"] == [
        "predict",
        "--task",
        "pose_landmarker_full.task",
        f"--data-dir={tmp_path.name}",
        "--run-id",
        "20261213-e1-base",
    ]
    assert result["models"] == [
        {
            "model_id": model_id,
            "file_name": "pose_landmarker_full.task",
            "sha256": hashlib.sha256(task_bytes).hexdigest(),
        }
    ]


def _assert_manifest_libs_and_hardware(result: dict[str, Any]) -> None:
    libs = result["libs"]
    assert (libs["numpy"], libs["Pillow"], libs["mediapipe"]) == (
        np.__version__,
        PIL.__version__,
        "0.10.30",
    )
    assert bool(libs["python"])
    assert "ultralytics" not in libs
    assert "torch" not in libs
    assert (result["hardware"]["gpu"], result["hardware"]["cpu_count"]) == (None, os.cpu_count())


def _assert_manifest_redacted(result: dict[str, Any], tmp_path: Path) -> None:
    serialized = json.dumps(result)
    forbidden = [str(tmp_path), str(Path.home())]
    for sensitive in (socket.gethostname(), getpass.getuser()):
        if len(sensitive) >= 3:
            forbidden.append(sensitive)
    assert all(item not in serialized for item in forbidden)
    for token in result["command"]:
        assert not PurePosixPath(token).is_absolute()
        assert not PureWindowsPath(token).is_absolute()


@pytest.mark.tc("PKEV-12")
def test_build_run_manifest_sanitizes_paths_and_records_reproducibility_fields(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    task_bytes = b"fake-pose-landmarker-full-task-payload"
    task_file = tmp_path / "pose_landmarker_full.task"
    task_file.write_bytes(task_bytes)
    model_id = f"blazepose-full@0.10.30+{hashlib.sha256(task_bytes).hexdigest()[:12]}"

    monkeypatch.setattr(manifest.metadata, "version", _fake_metadata_version({"mediapipe": "0.10.30"}))

    inputs = RunInputs(
        run_id="20261213-e1-base",
        argv=(
            "predict",
            "--task",
            str(task_file),
            f"--data-dir={tmp_path}",
            "--run-id",
            "20261213-e1-base",
        ),
        seed=0,
        datasets=(DatasetCheck("penn_action", True),),
        models=(model_file_from_path(model_id, task_file),),
    )
    env = ManifestEnv(
        git_state=lambda: GitState("a" * 40, False),
        clock=lambda: datetime(2026, 12, 13, 8, 2, 3, tzinfo=timezone(timedelta(hours=7))),
    )

    result = build_run_manifest(inputs, env)

    _assert_manifest_core_fields(result, model_id, task_bytes, tmp_path)
    _assert_manifest_libs_and_hardware(result)
    _assert_manifest_redacted(result, tmp_path)


# --- Test phụ: sanitize_argv, kiểm cấu hình, git, datasets, hardware ---------------------------------------------


def test_sanitize_argv_strips_absolute_and_home_paths_preserves_relative_and_flags() -> None:
    raw = [
        "/abs/a/b.pt",
        "--out=/x/y",
        "~/data",
        "C:\\data\\w.pt",
        "../docs/research/x",
        "--seed",
        "42",
    ]
    assert sanitize_argv(raw) == [
        "b.pt",
        "--out=y",
        "data",
        "w.pt",
        "../docs/research/x",
        "--seed",
        "42",
    ]


def test_build_run_manifest_rejects_invalid_clock_inputs_and_unserializable_job() -> None:
    valid_model = ModelFile("blazepose-full@0.10.30+nohash", None, None)
    valid_inputs = RunInputs("20261213-run", ("score",), 0, (), (valid_model,))
    utc_env = ManifestEnv(
        git_state=lambda: GitState(None, None),
        clock=lambda: datetime(2026, 12, 13, 1, 0, 0, tzinfo=timezone.utc),
    )

    naive_env = ManifestEnv(
        git_state=lambda: GitState(None, None),
        clock=lambda: datetime(2026, 12, 13, 1, 0, 0),
    )
    with pytest.raises(EvalConfigError):
        build_run_manifest(valid_inputs, naive_env)

    bad_cases = [
        RunInputs("BAD RUN", ("score",), 0, (), ()),
        RunInputs("20261213-run", ("score",), -1, (), ()),
        RunInputs("20261213-run", ("score",), 0, (), (ModelFile("invalid-id", None, None),)),
        RunInputs("20261213-run", ("score",), 0, (), (), job={"bad": object()}),
    ]
    for case in bad_cases:
        with pytest.raises(EvalConfigError):
            build_run_manifest(case, utc_env)

    with_job = RunInputs("20261213-run", ("score",), 0, (), (), job={"base": "x"})
    assert build_run_manifest(with_job, utc_env)["job"] == {"base": "x"}


def test_model_file_from_path_none_and_missing_returns_null_sha256(tmp_path: Path) -> None:
    model_id = "yolov8n-pose@8.0.0+nohash"
    assert model_file_from_path(model_id, None) == ModelFile(model_id, None, None)

    missing = tmp_path / "missing.pt"
    assert model_file_from_path(model_id, missing) == ModelFile(model_id, "missing.pt", None)


def test_read_git_state_handles_non_repo_dirty_mock_and_missing_binary(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert read_git_state(tmp_path) == GitState(None, None)

    sha = "b" * 40
    responses = iter([
        subprocess.CompletedProcess(["git"], 0, stdout=f"{sha}\n", stderr=""),
        subprocess.CompletedProcess(["git"], 0, stdout=" M a.py\n", stderr=""),
    ])
    monkeypatch.setattr(manifest.subprocess, "run", lambda *_a, **_kw: next(responses))
    assert read_git_state(tmp_path) == GitState(sha, True)

    def _missing_git(*_args: Any, **_kwargs: Any) -> Any:
        raise FileNotFoundError("git")

    monkeypatch.setattr(manifest.subprocess, "run", _missing_git)
    assert read_git_state(tmp_path) == GitState(None, None)


def test_check_datasets_reports_true_false_none_and_rejects_unknown_id(tmp_path: Path) -> None:
    content = b"exact-bytes!"
    expected_sha = hashlib.sha256(content).hexdigest()
    manifest_file = _make_manifest_json(tmp_path, "demo_ds", "archive.bin", expected_sha)
    data_dir = tmp_path / "data"
    raw_dir = data_dir / "raw" / "demo_ds"
    raw_dir.mkdir(parents=True)

    assert check_datasets(data_dir, ["demo_ds"], manifest_file) == (DatasetCheck("demo_ds", None),)

    target = raw_dir / "archive.bin"
    target.write_bytes(content)
    assert check_datasets(data_dir, ["demo_ds"], manifest_file) == (DatasetCheck("demo_ds", True),)

    target.write_bytes(b"corrupted-bytes")
    assert check_datasets(data_dir, ["demo_ds"], manifest_file) == (DatasetCheck("demo_ds", False),)

    with pytest.raises(EvalConfigError):
        check_datasets(data_dir, ["unknown_ds"], manifest_file)


def test_collect_hardware_reads_gpu_name_from_fake_torch(monkeypatch: pytest.MonkeyPatch) -> None:
    fake_torch = SimpleNamespace(
        cuda=SimpleNamespace(is_available=lambda: True, get_device_name=lambda idx: "Fake GPU" if idx == 0 else "")
    )
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setattr(manifest.metadata, "version", _fake_metadata_version({"torch": "2.4.0"}))

    hardware = collect_hardware()

    assert hardware["gpu"] == "Fake GPU"
    assert hardware["cpu_count"] == os.cpu_count()


def test_collect_hardware_returns_null_gpu_when_torch_cuda_fails(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def _boom() -> bool:
        raise RuntimeError("cuda driver broken")

    fake_torch = SimpleNamespace(cuda=SimpleNamespace(is_available=_boom))
    monkeypatch.setitem(sys.modules, "torch", fake_torch)
    monkeypatch.setattr(manifest.metadata, "version", _fake_metadata_version({"torch": "2.4.0"}))

    assert collect_hardware()["gpu"] is None
