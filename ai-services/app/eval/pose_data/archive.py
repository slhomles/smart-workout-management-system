"""Giải nén an toàn `.tar.gz`, `.tgz`, `.tar`, `.zip` (spec §2.8)."""

import shutil
import stat
import tarfile
import zipfile
from pathlib import Path, PurePosixPath, PureWindowsPath

from app.eval.pose_data.errors import ArchiveSecurityError, EvalConfigError

SUPPORTED_SUFFIXES: tuple[str, ...] = (".tar.gz", ".tgz", ".tar", ".zip")


def _archive_kind(archive: Path) -> str:
    lower = archive.name.lower()
    if lower.endswith(".zip"):
        return "zip"
    if lower.endswith((".tar.gz", ".tgz", ".tar")):
        return "tar"
    supported = ", ".join(SUPPORTED_SUFFIXES)
    raise EvalConfigError(
        f'đuôi archive không được hỗ trợ: "{archive.name}" (chỉ hỗ trợ {supported})'
    )


def _check_dest(dest: Path) -> None:
    if not dest.exists() and not dest.is_symlink():
        return
    if not dest.is_dir():
        raise EvalConfigError(f'đường dẫn đích không phải thư mục: "{dest}"')
    if any(dest.iterdir()):
        raise EvalConfigError(f'thư mục đích không rỗng: "{dest}"')


def _validate_raw_path(name: str) -> PurePosixPath:
    if not name or "\x00" in name or "\\" in name:
        raise ArchiveSecurityError(f'tên phần tử không hợp lệ trong archive: "{name}"')
    if PureWindowsPath(name).drive:
        raise ArchiveSecurityError(f'phần tử chứa ký tự ổ đĩa trong archive: "{name}"')
    posix = PurePosixPath(name)
    if posix.is_absolute() or ".." in posix.parts:
        raise ArchiveSecurityError(f'phần tử dùng đường dẫn tuyệt đối hoặc "..": "{name}"')
    return posix


def _check_member_path(name: str, dest_resolved: Path, *, is_dir: bool) -> PurePosixPath:
    posix = _validate_raw_path(name)
    if not is_dir and not posix.parts:
        raise ArchiveSecurityError(f'phần tử file có đường dẫn rỗng: "{name}"')
    candidate = (dest_resolved / posix).resolve()
    is_outside = not candidate.is_relative_to(dest_resolved)
    is_root_file = not is_dir and candidate == dest_resolved
    if is_outside or is_root_file:
        raise ArchiveSecurityError(f'phần tử thoát ra ngoài thư mục đích: "{name}"')
    return posix


def _validate_tar_members(
    tf: tarfile.TarFile, dest_resolved: Path
) -> list[tuple[tarfile.TarInfo, PurePosixPath]]:
    validated: list[tuple[tarfile.TarInfo, PurePosixPath]] = []
    for member in tf.getmembers():
        is_dir = member.isdir()
        if not member.isfile() and not is_dir:
            raise ArchiveSecurityError(
                f'phần tử "{member.name}" là symlink, hardlink, thiết bị hoặc FIFO không được phép'
            )
        rel_path = _check_member_path(member.name, dest_resolved, is_dir=is_dir)
        validated.append((member, rel_path))
    return validated


def _write_tar_members(
    tf: tarfile.TarFile,
    validated: list[tuple[tarfile.TarInfo, PurePosixPath]],
    dest: Path,
) -> list[Path]:
    # Ghi thủ công sau khi kiểm toàn bộ phần tử, tránh phụ thuộc filter `tarfile` theo phiên bản Python.
    dest.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for member, rel_path in validated:
        target = dest / rel_path
        if member.isdir():
            target.mkdir(parents=True, exist_ok=True)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        stream = tf.extractfile(member)
        if stream is None:
            raise EvalConfigError(f'không đọc được nội dung phần tử "{member.name}"')
        with stream, target.open("wb") as out_file:
            shutil.copyfileobj(stream, out_file)
        written.append(target)
    return written


def _extract_tar(archive: Path, dest: Path, dest_resolved: Path) -> list[Path]:
    try:
        with tarfile.open(archive, "r:*") as tf:
            validated = _validate_tar_members(tf, dest_resolved)
            return _write_tar_members(tf, validated, dest)
    except (tarfile.TarError, EOFError) as exc:
        raise EvalConfigError(f'archive tar bị hỏng hoặc không đọc được: "{archive}"') from exc


def _validate_zip_members(
    zf: zipfile.ZipFile, dest_resolved: Path
) -> list[tuple[zipfile.ZipInfo, PurePosixPath, bool]]:
    validated: list[tuple[zipfile.ZipInfo, PurePosixPath, bool]] = []
    for info in zf.infolist():
        mode = info.external_attr >> 16
        file_type = stat.S_IFMT(mode)
        # `file_type == 0` xuất hiện ở zip tạo trên Windows hoặc không ghi mode POSIX -> coi là file/dir thường.
        if file_type != 0 and file_type not in (stat.S_IFREG, stat.S_IFDIR):
            raise ArchiveSecurityError(
                f'phần tử "{info.filename}" là symlink, thiết bị hoặc FIFO không được phép'
            )
        is_dir = info.is_dir() or file_type == stat.S_IFDIR
        rel_path = _check_member_path(info.filename, dest_resolved, is_dir=is_dir)
        validated.append((info, rel_path, is_dir))
    return validated


def _write_zip_members(
    zf: zipfile.ZipFile,
    validated: list[tuple[zipfile.ZipInfo, PurePosixPath, bool]],
    dest: Path,
) -> list[Path]:
    # Ghi thủ công từng phần tử đã kiểm để đảm bảo không ghi gì nếu có phần tử độc.
    dest.mkdir(parents=True, exist_ok=True)
    written: list[Path] = []
    for info, rel_path, is_dir in validated:
        target = dest / rel_path
        if is_dir:
            target.mkdir(parents=True, exist_ok=True)
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        with zf.open(info, "r") as stream, target.open("wb") as out_file:
            shutil.copyfileobj(stream, out_file)
        written.append(target)
    return written


def _extract_zip(archive: Path, dest: Path, dest_resolved: Path) -> list[Path]:
    try:
        with zipfile.ZipFile(archive, "r") as zf:
            validated = _validate_zip_members(zf, dest_resolved)
            return _write_zip_members(zf, validated, dest)
    except (zipfile.BadZipFile, zipfile.LargeZipFile) as exc:
        raise EvalConfigError(f'archive zip bị hỏng hoặc không đọc được: "{archive}"') from exc


def safe_extract(archive: Path, dest: Path) -> list[Path]:
    """Kiểm mọi phần tử của archive rồi giải nén vào `dest`; trả danh sách file thường đã ghi."""
    kind = _archive_kind(archive)
    if not archive.is_file():
        raise EvalConfigError(f'không tìm thấy file archive: "{archive}"')
    _check_dest(dest)
    dest_resolved = dest.resolve()
    if kind == "zip":
        return _extract_zip(archive, dest, dest_resolved)
    return _extract_tar(archive, dest, dest_resolved)
