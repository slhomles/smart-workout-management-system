"""Hồ sơ tái lập C8 `sw-run/v1`: thu thập git, thư viện, phần cứng và lọc đường dẫn (spec §2.10, PKEV-12)."""

import importlib
import json
import logging
import os
import platform
import subprocess
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timezone
from importlib import metadata
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any

import numpy as np
import PIL

from app.eval.pose_accuracy.predictions import MODEL_ID_PATTERN, RUN_ID_PATTERN
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.registry import (
    MANIFEST_PATH,
    FileStatus,
    load_manifest,
    sha256_file,
    verify_dataset,
)

RUN_SCHEMA = "sw-run/v1"
GIT_TIMEOUT_SECONDS = 5.0
OPTIONAL_LIB_PACKAGES: tuple[str, ...] = ("mediapipe", "ultralytics", "torch")

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class GitState:
    """Trạng thái git của kho mã tại thời điểm chạy đánh giá."""

    sha: str | None
    dirty: bool | None


@dataclass(frozen=True)
class DatasetCheck:
    """Kết quả kiểm tính toàn vẹn checksum cho một bộ dữ liệu đầu vào."""

    id: str
    sha256_ok: bool | None


@dataclass(frozen=True)
class ModelFile:
    """Thông tin định danh và checksum của một tệp trọng số model được sử dụng."""

    model_id: str
    file_name: str | None
    sha256: str | None


@dataclass(frozen=True)
class RunInputs:
    """Tham số đầu vào của phiên chạy cần ghi lại trong hồ sơ tái lập C8."""

    run_id: str
    argv: tuple[str, ...]
    seed: int
    datasets: tuple[DatasetCheck, ...]
    models: tuple[ModelFile, ...]
    job: Mapping[str, Any] | None = None


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


@dataclass(frozen=True)
class ManifestEnv:
    """Phụ thuộc môi trường được tiêm vào để kiểm thử tất định không phụ thuộc git/đồng hồ thật."""

    git_state: Callable[[], GitState]
    clock: Callable[[], datetime] = _utc_now


def _is_sensitive_path(value: str) -> bool:
    return (
        value.startswith("~")
        or PurePosixPath(value).is_absolute()
        or PureWindowsPath(value).is_absolute()
    )


def _sanitize_token(token: str) -> str:
    if token.startswith("-") and "=" in token:
        flag, _, value = token.partition("=")
        if _is_sensitive_path(value):
            return f"{flag}={PureWindowsPath(value).name}"
        return token
    if _is_sensitive_path(token):
        return PureWindowsPath(token).name
    return token


def sanitize_argv(argv: Sequence[str]) -> list[str]:
    """Loại bỏ đường dẫn tuyệt đối POSIX/Windows và tiền tố `~` khỏi `argv`, chỉ giữ tên tệp/thư mục cuối."""
    return [_sanitize_token(token) for token in argv]


def read_git_state(repo_dir: Path) -> GitState:
    """Đọc SHA commit hiện tại và cờ dirty từ `repo_dir`; trả `(None, None)` nếu không đọc được git."""
    try:
        sha_proc = subprocess.run(
            ["git", "-C", str(repo_dir), "rev-parse", "HEAD"],
            capture_output=True,
            text=True,
            check=True,
            timeout=GIT_TIMEOUT_SECONDS,
        )
        status_proc = subprocess.run(
            ["git", "-C", str(repo_dir), "status", "--porcelain"],
            capture_output=True,
            text=True,
            check=True,
            timeout=GIT_TIMEOUT_SECONDS,
        )
    except (FileNotFoundError, subprocess.CalledProcessError, subprocess.TimeoutExpired):
        return GitState(sha=None, dirty=None)

    sha = sha_proc.stdout.strip() or None
    is_dirty = bool(status_proc.stdout.strip())
    return GitState(sha=sha, dirty=is_dirty)


def model_file_from_path(model_id: str, path: Path | None) -> ModelFile:
    """Tạo `ModelFile` từ đường dẫn tệp trọng số; tính SHA-256 nếu tệp tồn tại, ngược lại `None`."""
    if path is None:
        return ModelFile(model_id=model_id, file_name=None, sha256=None)
    digest = sha256_file(path) if path.is_file() else None
    return ModelFile(model_id=model_id, file_name=path.name, sha256=digest)


def _summarize_file_statuses(statuses: Sequence[FileStatus]) -> bool | None:
    if any(item.status == "mismatch" for item in statuses):
        return False
    if statuses and all(item.status == "ok" for item in statuses):
        return True
    return None


def check_datasets(
    data_dir: Path,
    dataset_ids: Sequence[str],
    manifest_path: Path = MANIFEST_PATH,
) -> tuple[DatasetCheck, ...]:
    """Đối chiếu checksum từng dataset trong `dataset_ids` theo `manifest.json` C1."""
    entries = load_manifest(manifest_path)
    checks: list[DatasetCheck] = []
    for dataset_id in dataset_ids:
        if dataset_id not in entries:
            raise EvalConfigError(f'dataset không có trong manifest: "{dataset_id}"')
        statuses = verify_dataset(entries[dataset_id], dataset_dirs(data_dir, dataset_id).raw)
        checks.append(DatasetCheck(id=dataset_id, sha256_ok=_summarize_file_statuses(statuses)))
    return tuple(checks)


def collect_libs() -> dict[str, str]:
    """Thu thập phiên bản Python, thư viện lõi và các thư viện ML tuỳ chọn nếu đã cài."""
    libs: dict[str, str] = {
        "python": platform.python_version(),
        "numpy": np.__version__,
        "Pillow": PIL.__version__,
    }
    for package_name in OPTIONAL_LIB_PACKAGES:
        try:
            libs[package_name] = metadata.version(package_name)
        except metadata.PackageNotFoundError:
            continue
    return libs


def _detect_gpu() -> str | None:
    try:
        metadata.version("torch")
    except metadata.PackageNotFoundError:
        return None
    try:
        # Chỉ nạp `torch` khi đã cài để giữ package nhẹ ở môi trường CI không cài requirements-ml.
        torch_mod = importlib.import_module("torch")
        if torch_mod.cuda.is_available():
            return str(torch_mod.cuda.get_device_name(0))
    except Exception as exc:
        logger.warning("Không đọc được thông tin GPU từ torch: %s", exc)
        return None
    return None


def collect_hardware() -> dict[str, Any]:
    """Thu thập thông tin phần cứng phi định danh (không ghi hostname hay username)."""
    return {
        "platform": platform.platform(),
        "processor": platform.processor() or None,
        "cpu_count": os.cpu_count(),
        "gpu": _detect_gpu(),
    }


def _validate_run_inputs(inputs: RunInputs) -> None:
    if not isinstance(inputs.run_id, str) or RUN_ID_PATTERN.fullmatch(inputs.run_id) is None:
        raise EvalConfigError(f'run_id không hợp lệ: "{inputs.run_id}"')
    if isinstance(inputs.seed, bool) or not isinstance(inputs.seed, int) or inputs.seed < 0:
        raise EvalConfigError(f"seed phải là số nguyên >= 0, nhận {inputs.seed!r}")
    for model in inputs.models:
        if not isinstance(model.model_id, str) or MODEL_ID_PATTERN.fullmatch(model.model_id) is None:
            raise EvalConfigError(f'model_id không hợp lệ: "{model.model_id}"')


def _format_created_at(timestamp: datetime) -> str:
    if timestamp.tzinfo is None or timestamp.utcoffset() is None:
        raise EvalConfigError("thời gian tạo manifest phải có thông tin múi giờ (timezone-aware)")
    return timestamp.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _normalize_job(job: Mapping[str, Any] | None) -> dict[str, Any] | None:
    if job is None:
        return None
    copied = dict(job)
    try:
        json.dumps(copied, allow_nan=False)
    except (TypeError, ValueError) as exc:
        raise EvalConfigError(f"trường job không tuần tự hoá JSON được: {exc}") from exc
    return copied


def build_run_manifest(inputs: RunInputs, env: ManifestEnv) -> dict[str, Any]:
    """Dựng hồ sơ tái lập C8 `sw-run/v1` đúng thứ tự khoá spec §2.10, không lộ thông tin cá nhân/máy."""
    _validate_run_inputs(inputs)
    created_at = _format_created_at(env.clock())
    job_payload = _normalize_job(inputs.job)
    git = env.git_state()
    return {
        "schema": RUN_SCHEMA,
        "run_id": inputs.run_id,
        "created_at": created_at,
        "git_sha": git.sha,
        "git_dirty": git.dirty,
        "command": sanitize_argv(inputs.argv),
        "seed": inputs.seed,
        "datasets": [{"id": ds.id, "sha256_ok": ds.sha256_ok} for ds in inputs.datasets],
        "models": [
            {"model_id": m.model_id, "file_name": m.file_name, "sha256": m.sha256}
            for m in inputs.models
        ],
        "libs": collect_libs(),
        "hardware": collect_hardware(),
        "job": job_payload,
    }
