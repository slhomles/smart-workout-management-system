"""Registry dữ liệu công khai: đọc `manifest.json`, tính SHA-256 và kiểm tệp tải về (spec §2.7)."""

import datetime
import hashlib
import json
import re
from dataclasses import dataclass
from pathlib import Path

from app.eval.pose_data.checks import (
    expect_enum,
    expect_int,
    expect_list,
    expect_object,
    expect_str,
    require_key,
)
from app.eval.pose_data.errors import EvalConfigError, EvalContractError, fail
from app.eval.pose_data.paths import REPO_ROOT

MANIFEST_PATH = REPO_ROOT / "datasets" / "public" / "manifest.json"
MANIFEST_VERSION = 1
DATASET_ACCESS: tuple[str, ...] = ("direct", "form", "drive")
FILE_STATUSES: tuple[str, ...] = ("ok", "mismatch", "missing", "unknown")
SHA256_CHUNK_BYTES = 1024 * 1024

_SHA256_PATTERN = re.compile(r"^[0-9a-f]{64}$")
_ISO_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class DatasetFile:
    """Mô tả một tệp tải về trong mục `files[]` của `manifest.json`."""

    name: str
    url: str | None
    sha256: str | None
    size_bytes: int | None


@dataclass(frozen=True)
class DatasetEntry:
    """Mô tả một bộ dữ liệu công khai trong `manifest.json`."""

    id: str
    title: str
    homepage: str
    license: str
    citation: str
    access: str
    accessed: str
    files: tuple[DatasetFile, ...]


@dataclass(frozen=True)
class FileStatus:
    """Kết quả đối chiếu checksum của một tệp dữ liệu trong thư mục `raw/<dataset>/`."""

    name: str
    status: str
    expected_sha256: str | None
    actual_sha256: str | None


def _parse_iso_date(value: object, path: str) -> str:
    text = expect_str(value, path)
    if _ISO_DATE_PATTERN.fullmatch(text) is None:
        fail(path, "phải theo định dạng ngày ISO YYYY-MM-DD")
    try:
        datetime.date.fromisoformat(text)
    except ValueError as exc:
        raise EvalContractError("không phải ngày lịch hợp lệ", path=path) from exc
    return text


def _parse_sha256(value: object, path: str) -> str:
    text = expect_str(value, path)
    if _SHA256_PATTERN.fullmatch(text) is None:
        fail(path, "phải gồm đúng 64 ký tự hex thường")
    return text


def _parse_file_name(value: object, path: str) -> str:
    text = expect_str(value, path)
    # Tên tệp sẽ được ghép vào `raw_dir / name`, nên cấm đường dẫn lồng hoặc ký tự điều hướng.
    if "/" in text or "\\" in text or text in (".", ".."):
        fail(path, "phải là tên file thuần, không chứa đường dẫn")
    return text


def _parse_file(item: object, path: str) -> DatasetFile:
    obj = expect_object(item, path)
    name = _parse_file_name(require_key(obj, "name", f"{path}.name"), f"{path}.name")
    raw_url = require_key(obj, "url", f"{path}.url")
    url = None if raw_url is None else expect_str(raw_url, f"{path}.url")
    raw_sha = require_key(obj, "sha256", f"{path}.sha256")
    sha256 = None if raw_sha is None else _parse_sha256(raw_sha, f"{path}.sha256")
    raw_bytes = require_key(obj, "bytes", f"{path}.bytes")
    size_bytes = (
        None if raw_bytes is None else expect_int(raw_bytes, f"{path}.bytes", min_value=0)
    )
    return DatasetFile(name=name, url=url, sha256=sha256, size_bytes=size_bytes)


def _parse_dataset(item: object, path: str) -> DatasetEntry:
    obj = expect_object(item, path)
    dataset_id = expect_str(require_key(obj, "id", f"{path}.id"), f"{path}.id")
    title = expect_str(require_key(obj, "title", f"{path}.title"), f"{path}.title")
    homepage = expect_str(require_key(obj, "homepage", f"{path}.homepage"), f"{path}.homepage")
    license_text = expect_str(require_key(obj, "license", f"{path}.license"), f"{path}.license")
    citation = expect_str(require_key(obj, "citation", f"{path}.citation"), f"{path}.citation")
    access = expect_enum(
        require_key(obj, "access", f"{path}.access"), DATASET_ACCESS, f"{path}.access"
    )
    accessed = _parse_iso_date(require_key(obj, "accessed", f"{path}.accessed"), f"{path}.accessed")
    raw_files = expect_list(require_key(obj, "files", f"{path}.files"), f"{path}.files")
    files = tuple(_parse_file(f_item, f"{path}.files[{idx}]") for idx, f_item in enumerate(raw_files))
    return DatasetEntry(
        id=dataset_id,
        title=title,
        homepage=homepage,
        license=license_text,
        citation=citation,
        access=access,
        accessed=accessed,
        files=files,
    )


def _read_manifest_json(path: Path) -> dict[str, object]:
    if not path.is_file():
        raise EvalConfigError(f'không tìm thấy file manifest: "{path}"')
    try:
        payload: object = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise EvalContractError(f"JSON không hợp lệ: {exc.msg}", path="") from exc
    return expect_object(payload, "")


def load_manifest(path: Path = MANIFEST_PATH) -> dict[str, DatasetEntry]:
    """Đọc và kiểm `manifest.json`; trả dict ánh xạ `id` → `DatasetEntry` theo đúng thứ tự khai báo."""
    root = _read_manifest_json(path)
    version = expect_int(require_key(root, "version"), "version")
    if version != MANIFEST_VERSION:
        fail("version", f"phải bằng {MANIFEST_VERSION}")
    raw_datasets = expect_list(require_key(root, "datasets"), "datasets")

    entries: dict[str, DatasetEntry] = {}
    for idx, item in enumerate(raw_datasets):
        entry = _parse_dataset(item, f"datasets[{idx}]")
        if entry.id in entries:
            fail(f"datasets[{idx}].id", f'trùng id "{entry.id}"')
        entries[entry.id] = entry
    return entries


def sha256_file(path: Path) -> str:
    """Tính mã băm SHA-256 (hex thường) của tệp theo từng khối 1 MiB để không nạp cả file vào RAM."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(SHA256_CHUNK_BYTES):
            digest.update(chunk)
    return digest.hexdigest()


def verify_dataset(entry: DatasetEntry, raw_dir: Path) -> list[FileStatus]:
    """Đối chiếu mọi tệp của `entry` trong `raw_dir` và trả trạng thái `ok`/`mismatch`/`missing`/`unknown`."""
    results: list[FileStatus] = []
    for file_spec in entry.files:
        target = raw_dir / file_spec.name
        if not target.is_file():
            results.append(FileStatus(file_spec.name, "missing", file_spec.sha256, None))
            continue
        actual = sha256_file(target)
        if file_spec.sha256 is None:
            status = "unknown"
        elif actual == file_spec.sha256:
            status = "ok"
        else:
            status = "mismatch"
        results.append(FileStatus(file_spec.name, status, file_spec.sha256, actual))
    return results
