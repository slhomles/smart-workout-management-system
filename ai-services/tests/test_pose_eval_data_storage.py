"""Unit test cho registry/manifest, giải nén an toàn và thư mục dữ liệu (PEDA-09..PEDA-11)."""

import copy
import hashlib
import json
import tarfile
from pathlib import Path
from typing import Any

import pytest

from app.eval.pose_data import paths as paths_module
from app.eval.pose_data.archive import safe_extract
from app.eval.pose_data.errors import ArchiveSecurityError, EvalConfigError, EvalContractError
from app.eval.pose_data.paths import DATA_DIR_ENV, REPO_ROOT, dataset_dirs, resolve_data_dir
from app.eval.pose_data.registry import (
    MANIFEST_PATH,
    load_manifest,
    sha256_file,
    verify_dataset,
)
from tests.pose_eval_fixtures import make_tar_special, write_tar, write_zip

# --- PEDA-09: load_manifest, sha256_file, verify_dataset ------------------------------------------------------


def _base_manifest_payload() -> dict[str, Any]:
    return {
        "version": 1,
        "datasets": [
            {
                "id": "demo_a",
                "title": "Demo A",
                "homepage": "https://example.org/a",
                "license": "Research only",
                "citation": "Author 2026",
                "access": "direct",
                "accessed": "2026-12-11",
                "files": [
                    {
                        "name": "a.bin",
                        "url": "https://example.org/a.bin",
                        "sha256": "0" * 64,
                        "bytes": 12,
                    }
                ],
            }
        ],
    }


@pytest.mark.tc("PEDA-09")
def test_load_manifest_real_file_has_four_datasets_and_verbatim_values() -> None:
    assert MANIFEST_PATH == REPO_ROOT / "datasets" / "public" / "manifest.json"
    entries = load_manifest()
    assert list(entries.keys()) == ["penn_action", "coco_val2017", "ec3d", "repcount_a"]

    penn_file = entries["penn_action"].files[0]
    assert penn_file.name == "Penn_Action.tar.gz"
    assert penn_file.sha256 == "e3e41bd99deb7b3beb9785f78b209de272bb0fa60ff4432ffa88118907a797de"
    assert penn_file.size_bytes == 3235203923
    assert len(entries["coco_val2017"].files) == 2
    assert entries["ec3d"].files[0].name == "data_3D.pickle"
    assert entries["repcount_a"].access == "drive"
    assert entries["repcount_a"].files == ()


@pytest.mark.tc("PEDA-09")
def test_sha256_file_matches_hashlib_for_multichunk_and_empty_files(tmp_path: Path) -> None:
    # 2,5 MiB để chắc chắn đọc qua nhiều khối 1 MiB.
    big_bytes = bytes(range(256)) * (10 * 1024)
    big_file = tmp_path / "big.bin"
    big_file.write_bytes(big_bytes)
    assert sha256_file(big_file) == hashlib.sha256(big_bytes).hexdigest()

    empty_file = tmp_path / "empty.bin"
    empty_file.write_bytes(b"")
    assert sha256_file(empty_file) == hashlib.sha256(b"").hexdigest()


def _prepare_verify_fixture(tmp_path: Path) -> tuple[Path, Path, dict[str, str]]:
    raw_dir = tmp_path / "raw"
    raw_dir.mkdir()
    samples = {"ok.bin": b"exact-content", "bad.bin": b"wrong-content", "unknown.bin": b"no-hash"}
    hashes = {name: hashlib.sha256(data).hexdigest() for name, data in samples.items()}
    for name, data in samples.items():
        (raw_dir / name).write_bytes(data)

    payload = _base_manifest_payload()
    payload["datasets"][0]["files"] = [
        {"name": "ok.bin", "url": None, "sha256": hashes["ok.bin"], "bytes": len(samples["ok.bin"])},
        {"name": "bad.bin", "url": None, "sha256": "f" * 64, "bytes": len(samples["bad.bin"])},
        {"name": "missing.bin", "url": None, "sha256": "a" * 64, "bytes": 10},
    ]
    ds_b = copy.deepcopy(payload["datasets"][0])
    ds_b["id"] = "demo_b"
    ds_b["files"] = [{"name": "unknown.bin", "url": None, "sha256": None, "bytes": None}]
    ds_c = copy.deepcopy(payload["datasets"][0])
    ds_c["id"] = "demo_c"
    ds_c["files"] = []
    payload["datasets"].extend([ds_b, ds_c])

    manifest_file = tmp_path / "manifest.json"
    manifest_file.write_text(json.dumps(payload), encoding="utf-8")
    return raw_dir, manifest_file, hashes


@pytest.mark.tc("PEDA-09")
def test_verify_dataset_reports_ok_mismatch_missing_unknown_and_empty(tmp_path: Path) -> None:
    raw_dir, manifest_file, hashes = _prepare_verify_fixture(tmp_path)
    entries = load_manifest(manifest_file)

    statuses_a = verify_dataset(entries["demo_a"], raw_dir)
    assert [s.status for s in statuses_a] == ["ok", "mismatch", "missing"]
    assert [s.actual_sha256 for s in statuses_a] == [hashes["ok.bin"], hashes["bad.bin"], None]
    assert [s.expected_sha256 for s in statuses_a] == [hashes["ok.bin"], "f" * 64, "a" * 64]

    statuses_b = verify_dataset(entries["demo_b"], raw_dir)
    assert len(statuses_b) == 1
    assert (statuses_b[0].status, statuses_b[0].expected_sha256, statuses_b[0].actual_sha256) == (
        "unknown",
        None,
        hashes["unknown.bin"],
    )
    assert verify_dataset(entries["demo_c"], raw_dir) == []


def _mutate_manifest(case: str) -> dict[str, Any]:
    payload = _base_manifest_payload()
    ds0 = payload["datasets"][0]
    file0 = ds0["files"][0]
    mutations: dict[str, tuple[dict[str, Any], str, Any]] = {
        "short_sha": (file0, "sha256", "a" * 63),
        "upper_sha": (file0, "sha256", "A" * 64),
        "bad_access": (ds0, "access", "ftp"),
        "bad_date_format": (ds0, "accessed", "11/12/2026"),
        "bad_calendar_date": (ds0, "accessed", "2026-02-30"),
        "bool_bytes": (file0, "bytes", True),
        "path_in_name": (file0, "name", "../x.zip"),
        "bad_version": (payload, "version", 2),
    }
    if case == "missing_citation":
        del ds0["citation"]
    elif case == "duplicate_id":
        payload["datasets"].append(copy.deepcopy(ds0))
    else:
        target, key, value = mutations[case]
        target[key] = value
    return payload


@pytest.mark.tc("PEDA-09")
@pytest.mark.parametrize(
    ("case", "expected_path"),
    [
        ("short_sha", "datasets[0].files[0].sha256"),
        ("upper_sha", "datasets[0].files[0].sha256"),
        ("bad_access", "datasets[0].access"),
        ("bad_date_format", "datasets[0].accessed"),
        ("bad_calendar_date", "datasets[0].accessed"),
        ("missing_citation", "datasets[0].citation"),
        ("bool_bytes", "datasets[0].files[0].bytes"),
        ("path_in_name", "datasets[0].files[0].name"),
        ("duplicate_id", "datasets[1].id"),
        ("bad_version", "version"),
    ],
)
def test_load_manifest_invalid_fields_raise_contract_error_with_path(
    tmp_path: Path, case: str, expected_path: str
) -> None:
    manifest_file = tmp_path / f"{case}.json"
    manifest_file.write_text(json.dumps(_mutate_manifest(case)), encoding="utf-8")
    with pytest.raises(EvalContractError) as exc_info:
        load_manifest(manifest_file)
    assert exc_info.value.path == expected_path


@pytest.mark.tc("PEDA-09")
def test_load_manifest_missing_file_or_broken_json_raises_expected_error(tmp_path: Path) -> None:
    with pytest.raises(EvalConfigError):
        load_manifest(tmp_path / "does_not_exist.json")

    broken = tmp_path / "broken.json"
    broken.write_text("{not valid json", encoding="utf-8")
    with pytest.raises(EvalContractError) as exc_info:
        load_manifest(broken)
    assert exc_info.value.path == ""


# --- PEDA-10: safe_extract ------------------------------------------------------------------------------------


def _build_malicious_archive(tmp_path: Path, kind: str) -> Path:
    if kind == "tar_dotdot":
        return write_tar(tmp_path / "evil.tar.gz", {"ok.txt": b"safe", "../x": b"evil"})
    if kind == "tar_abs":
        return write_tar(tmp_path / "evil.tar.gz", {"ok.txt": b"safe", "/abs/x": b"evil"})
    if kind == "tar_symlink":
        sym = make_tar_special("link.txt", tarfile.SYMTYPE, linkname="ok.txt")
        return write_tar(tmp_path / "evil.tar.gz", {"ok.txt": b"safe"}, extra_members=[sym])
    if kind == "tar_hardlink":
        lnk = make_tar_special("hard.txt", tarfile.LNKTYPE, linkname="ok.txt")
        return write_tar(tmp_path / "evil.tar", {"ok.txt": b"safe"}, extra_members=[lnk])
    if kind == "tar_fifo":
        fifo = make_tar_special("pipe", tarfile.FIFOTYPE)
        return write_tar(tmp_path / "evil.tar", {"ok.txt": b"safe"}, extra_members=[fifo])
    if kind == "zip_dotdot":
        return write_zip(tmp_path / "evil.zip", {"ok.txt": b"safe", "../x": b"evil"})
    if kind == "zip_abs":
        return write_zip(tmp_path / "evil.zip", {"ok.txt": b"safe", "/abs/x": b"evil"})
    return write_zip(tmp_path / "evil.zip", {"ok.txt": b"safe"}, symlinks={"link.txt": "ok.txt"})


@pytest.mark.tc("PEDA-10")
@pytest.mark.parametrize(
    "kind",
    [
        "tar_dotdot",
        "tar_abs",
        "tar_symlink",
        "tar_hardlink",
        "tar_fifo",
        "zip_dotdot",
        "zip_abs",
        "zip_symlink",
    ],
)
def test_safe_extract_malicious_archive_raises_security_error_without_writing(
    tmp_path: Path, kind: str
) -> None:
    archive = _build_malicious_archive(tmp_path, kind)
    dest = tmp_path / "dest"

    with pytest.raises(ArchiveSecurityError):
        safe_extract(archive, dest)
    assert not dest.exists()
    assert not (tmp_path / "x").exists()


@pytest.mark.tc("PEDA-10")
@pytest.mark.parametrize("suffix", [".tar.gz", ".tgz", ".tar", ".zip"])
def test_safe_extract_valid_archives_return_files_in_order_and_write_bytes(
    tmp_path: Path, suffix: str
) -> None:
    payload = {
        "a.txt": b"alpha",
        "sub/b.txt": b"beta",
        "sub/deep/c.bin": b"\x00\x01\x02\xff",
    }
    archive = tmp_path / f"sample{suffix}"
    if suffix == ".zip":
        write_zip(archive, payload)
    else:
        write_tar(archive, payload)
    dest = tmp_path / "extracted"

    result = safe_extract(archive, dest)
    assert [p.relative_to(dest).as_posix() for p in result] == [
        "a.txt",
        "sub/b.txt",
        "sub/deep/c.bin",
    ]
    for rel_name, expected_bytes in payload.items():
        assert (dest / rel_name).read_bytes() == expected_bytes


@pytest.mark.tc("PEDA-10")
def test_safe_extract_checks_dest_suffix_existence_and_corruption(tmp_path: Path) -> None:
    valid_zip = write_zip(tmp_path / "ok.zip", {"hello.txt": b"world"})

    empty_dest = tmp_path / "empty_dir"
    empty_dest.mkdir()
    extracted = safe_extract(valid_zip, empty_dest)
    assert extracted == [empty_dest / "hello.txt"]

    non_empty = tmp_path / "non_empty"
    non_empty.mkdir()
    keep_file = non_empty / "keep.txt"
    keep_file.write_bytes(b"stay")
    with pytest.raises(EvalConfigError):
        safe_extract(valid_zip, non_empty)
    assert keep_file.read_bytes() == b"stay"

    rar_file = tmp_path / "unsupported.rar"
    rar_file.write_bytes(b"Rar!")
    with pytest.raises(EvalConfigError):
        safe_extract(rar_file, tmp_path / "out_rar")

    with pytest.raises(EvalConfigError):
        safe_extract(tmp_path / "missing.zip", tmp_path / "out_missing")

    corrupt_zip = tmp_path / "corrupt.zip"
    corrupt_zip.write_bytes(b"not a zip archive")
    with pytest.raises(EvalConfigError):
        safe_extract(corrupt_zip, tmp_path / "out_corrupt")


# --- PEDA-11: resolve_data_dir và dataset_dirs ----------------------------------------------------------------


@pytest.mark.tc("PEDA-11")
def test_resolve_data_dir_missing_arg_and_env_raises_config_error(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.delenv(DATA_DIR_ENV, raising=False)

    with pytest.raises(EvalConfigError) as exc_none:
        resolve_data_dir(None)
    assert DATA_DIR_ENV in str(exc_none.value)

    with pytest.raises(EvalConfigError) as exc_blank:
        resolve_data_dir("   ")
    assert DATA_DIR_ENV in str(exc_blank.value)


@pytest.mark.tc("PEDA-11")
def test_resolve_data_dir_rejects_paths_inside_repo_including_symlinks(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.delenv(DATA_DIR_ENV, raising=False)
    assert REPO_ROOT == Path(paths_module.__file__).resolve().parents[4]
    assert (REPO_ROOT / "CLAUDE.md").is_file()

    with pytest.raises(EvalConfigError):
        resolve_data_dir(str(REPO_ROOT / "ai-services"))

    monkeypatch.setenv(DATA_DIR_ENV, str(REPO_ROOT))
    with pytest.raises(EvalConfigError):
        resolve_data_dir(None)

    link_to_repo = tmp_path / "link_in_repo"
    link_to_repo.symlink_to(REPO_ROOT / "ai-services")
    with pytest.raises(EvalConfigError):
        resolve_data_dir(str(link_to_repo))


@pytest.mark.tc("PEDA-11")
def test_resolve_data_dir_accepts_cli_env_relative_and_rejects_missing_or_file(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    data_a = tmp_path / "data_a"
    data_b = tmp_path / "data_b"
    data_a.mkdir()
    data_b.mkdir()
    monkeypatch.setenv(DATA_DIR_ENV, str(data_b))

    assert resolve_data_dir(str(data_a)) == data_a.resolve()
    assert resolve_data_dir(None) == data_b.resolve()

    monkeypatch.chdir(tmp_path)
    assert resolve_data_dir("data_a") == data_a.resolve()

    with pytest.raises(EvalConfigError):
        resolve_data_dir(str(tmp_path / "not_created"))

    plain_file = tmp_path / "file.txt"
    plain_file.write_text("x", encoding="utf-8")
    with pytest.raises(EvalConfigError):
        resolve_data_dir(str(plain_file))


@pytest.mark.tc("PEDA-11")
def test_dataset_dirs_computes_layout_without_creating_and_rejects_bad_id(tmp_path: Path) -> None:
    dirs = dataset_dirs(tmp_path, "penn_action")
    assert (dirs.raw, dirs.extracted, dirs.gt, dirs.sequences, dirs.runs) == (
        tmp_path / "raw" / "penn_action",
        tmp_path / "extracted" / "penn_action",
        tmp_path / "gt" / "penn_action",
        tmp_path / "sequences",
        tmp_path / "runs",
    )
    assert dirs.gt_file("train") == tmp_path / "gt" / "penn_action" / "train.jsonl"
    assert not any(p.exists() for p in (dirs.raw, dirs.extracted, dirs.gt))

    with pytest.raises(EvalConfigError):
        dataset_dirs(tmp_path, "../evil")
