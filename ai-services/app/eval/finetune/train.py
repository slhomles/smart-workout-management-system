"""Script huấn luyện độc lập YOLOv8-Pose cho máy cục bộ, Vertex AI và Colab (spec §2.3)."""

import argparse
import csv
import hashlib
import importlib
import json
import os
import shlex
import shutil
import stat
import sys
import tempfile
import zipfile
from dataclasses import dataclass
from datetime import datetime, timezone
from importlib import metadata
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any

RUN_NAME = "train"
SHA256_CHUNK_SIZE = 65536
DISABLED_INTEGRATIONS = (
    "clearml",
    "comet",
    "dvc",
    "hub",
    "mlflow",
    "neptune",
    "raytune",
    "tensorboard",
    "wandb",
)
OPTIONAL_TRAIN_ARGS: tuple[tuple[str, str], ...] = (
    ("optimizer", "optimizer"),
    ("lrf", "lrf"),
    ("hsv_v", "hsv_v"),
    ("erasing", "erasing"),
    ("close_mosaic", "close_mosaic"),
    ("workers", "workers"),
    ("weight_decay", "weight_decay"),
    ("warmup_epochs", "warmup_epochs"),
)


@dataclass(frozen=True)
class _TrainResult:
    """Thông tin nội bộ sau khi chạy `YOLO.train()` dùng để dựng `train-summary.json`."""

    model: Any
    ultralytics_version: str | None
    run_dir: Path
    best_path: Path


def build_parser() -> argparse.ArgumentParser:
    """Dựng parser tham số CLI cho script huấn luyện độc lập."""
    parser = argparse.ArgumentParser(description="Fine-tune YOLOv8-Pose trên tập dữ liệu YOLO-pose.")
    parser.add_argument("--data", required=True, help="Thư mục chứa data.yaml hoặc file .zip.")
    parser.add_argument("--output-dir", required=True, help="Thư mục đích lưu kết quả huấn luyện.")
    parser.add_argument("--model", default="yolov8n-pose.pt", help="Trọng số khởi tạo YOLOv8-Pose.")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--patience", type=int, default=10)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=32)
    parser.add_argument("--lr0", type=float, default=0.002)
    parser.add_argument("--freeze", type=int, default=10)
    parser.add_argument("--seed", type=int, default=0)
    parser.add_argument("--optimizer", default=None, help="Trình tối ưu (vd: AdamW, SGD, auto).")
    parser.add_argument("--lrf", type=float, default=None, help="Hệ số learning rate cuối (lr0 * lrf).")
    parser.add_argument("--cos-lr", action="store_true", help="Bật lịch cosine learning rate.")
    parser.add_argument("--hsv-v", type=float, default=None, help="Biên độ biến thiên độ sáng HSV.")
    parser.add_argument("--erasing", type=float, default=None, help="Xác suất random erasing.")
    parser.add_argument("--close-mosaic", type=int, default=None, help="Tắt mosaic ở N epoch cuối.")
    parser.add_argument("--workers", type=int, default=None, help="Số worker nạp dữ liệu.")
    parser.add_argument("--weight-decay", type=float, default=None, help="Hệ số weight decay.")
    parser.add_argument("--warmup-epochs", type=float, default=None, help="Số epoch warmup.")
    parser.add_argument("--work-dir", default=None, help="Thư mục làm việc cục bộ.")
    parser.add_argument("--print-cli", action="store_true", help="Chỉ in lệnh yolo pose train và thoát.")
    return parser


def _optional_train_kwargs(args: argparse.Namespace) -> dict[str, Any]:
    """Thu các siêu tham số tuỳ chọn khi người dùng truyền rõ ràng (giữ nguyên mặc định spec §2.3)."""
    extra: dict[str, Any] = {}
    for attr_name, kwarg_name in OPTIONAL_TRAIN_ARGS:
        val = getattr(args, attr_name, None)
        if val is not None:
            extra[kwarg_name] = val
    if getattr(args, "cos_lr", False):
        extra["cos_lr"] = True
    return extra


def format_cli_command(args: argparse.Namespace) -> str:
    """Tạo chuỗi lệnh `yolo pose train ...` một dòng tương đương với tham số đã truyền."""
    work_root = Path(args.work_dir) if args.work_dir else Path(tempfile.gettempdir()) / "yolo_pose_train"
    pairs: list[tuple[str, Any]] = [
        ("data", args.data), ("model", args.model), ("epochs", args.epochs),
        ("patience", args.patience), ("imgsz", args.imgsz), ("batch", args.batch),
        ("lr0", args.lr0), ("freeze", args.freeze), ("seed", args.seed),
        ("deterministic", True), ("project", work_root / "runs"),
        ("name", RUN_NAME), ("exist_ok", True), ("plots", True),
    ]
    pairs.extend(_optional_train_kwargs(args).items())
    return shlex.join(["yolo", "pose", "train", *(f"{k}={v}" for k, v in pairs)])


def _parse_safe_zip_path(name: str) -> PurePosixPath:
    if not name or "\x00" in name or "\\" in name:
        raise ValueError(f'tên phần tử zip không hợp lệ: "{name}"')
    if PureWindowsPath(name).drive:
        raise ValueError(f'phần tử zip chứa ổ đĩa: "{name}"')
    posix = PurePosixPath(name)
    if posix.is_absolute() or ".." in posix.parts:
        raise ValueError(f'đường dẫn phần tử zip không an toàn: "{name}"')
    return posix


def _check_zip_member(info: zipfile.ZipInfo, dest_resolved: Path) -> tuple[PurePosixPath, bool]:
    mode = info.external_attr >> 16
    file_type = stat.S_IFMT(mode)
    is_regular_or_dir = file_type in (0, stat.S_IFREG, stat.S_IFDIR)
    if stat.S_ISLNK(mode) or not is_regular_or_dir:
        raise ValueError(f'phần tử zip là symlink hoặc tệp đặc biệt: "{info.filename}"')
    posix = _parse_safe_zip_path(info.filename)
    is_dir = info.is_dir() or file_type == stat.S_IFDIR
    candidate = (dest_resolved / posix).resolve()
    if not candidate.is_relative_to(dest_resolved) or (not is_dir and candidate == dest_resolved):
        raise ValueError(f'phần tử zip thoát ra ngoài thư mục đích: "{info.filename}"')
    return posix, is_dir


def safe_extract_zip(zip_path: Path, dest_dir: Path) -> Path:
    """Giải nén zip an toàn vào `dest_dir`; kiểm toàn bộ phần tử trước khi ghi bất kỳ tệp nào."""
    dest_resolved = dest_dir.resolve()
    with zipfile.ZipFile(zip_path, "r") as zf:
        validated = [(info, *_check_zip_member(info, dest_resolved)) for info in zf.infolist()]
        dest_dir.mkdir(parents=True, exist_ok=True)
        for info, rel_path, is_dir in validated:
            target = dest_dir / rel_path
            if is_dir:
                target.mkdir(parents=True, exist_ok=True)
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info, "r") as src, target.open("wb") as dst:
                shutil.copyfileobj(src, dst)
    return dest_dir


def _rewrite_data_yaml(src_yaml: Path, dst_yaml: Path, dataset_root: Path) -> Path:
    # Ultralytics hiểu `path` tương đối theo thư mục datasets toàn cục, nên ép đường dẫn tuyệt đối.
    lines = src_yaml.read_text(encoding="utf-8").splitlines()
    kept = [line for line in lines if not line.lstrip().startswith("path:")]
    content = f"path: {dataset_root.resolve()}\n" + "\n".join(kept) + "\n"
    dst_yaml.parent.mkdir(parents=True, exist_ok=True)
    dst_yaml.write_text(content, encoding="utf-8", newline="\n")
    return dst_yaml


def _find_extracted_yaml(dataset_dir: Path) -> Path:
    direct = dataset_dir / "data.yaml"
    if direct.is_file():
        return direct
    nested = sorted(dataset_dir.glob("*/data.yaml"))
    if len(nested) == 1:
        return nested[0]
    raise FileNotFoundError(f'không tìm thấy data.yaml sau khi giải nén tại "{dataset_dir}"')


def _prepare_zip_dataset(zip_src: Path, work_dir: Path) -> Path:
    work_dir.mkdir(parents=True, exist_ok=True)
    local_zip = work_dir / zip_src.name
    if zip_src.resolve() != local_zip.resolve():
        shutil.copy2(zip_src, local_zip)
    dataset_dir = safe_extract_zip(local_zip, work_dir / "dataset")
    yaml_path = _find_extracted_yaml(dataset_dir)
    return _rewrite_data_yaml(yaml_path, yaml_path, yaml_path.parent)


def _prepare_dir_dataset(src_dir: Path, work_dir: Path) -> Path:
    src_yaml = src_dir / "data.yaml"
    if not src_yaml.is_file():
        raise FileNotFoundError(f'không tìm thấy data.yaml trong thư mục "{src_dir}"')
    lines = src_yaml.read_text(encoding="utf-8").splitlines()
    path_line = next((line for line in lines if line.lstrip().startswith("path:")), None)
    if path_line is not None and Path(path_line.split(":", 1)[1].strip()).is_absolute():
        return src_yaml.resolve()
    # Không sửa thư mục nguồn (có thể là mount chỉ đọc); ghi bản sao có `path:` tuyệt đối vào work_dir.
    return _rewrite_data_yaml(src_yaml, work_dir / "data.yaml", src_dir)


def _prepare_dataset(data_arg: str, work_dir: Path) -> Path:
    data_path = Path(data_arg)
    if data_path.is_file() and data_path.suffix.lower() == ".zip":
        return _prepare_zip_dataset(data_path, work_dir)
    if data_path.is_dir():
        return _prepare_dir_dataset(data_path, work_dir)
    raise FileNotFoundError(f'--data phải là file .zip hoặc thư mục chứa data.yaml: "{data_arg}"')


def _sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(SHA256_CHUNK_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def _count_csv_rows(csv_path: Path) -> int:
    if not csv_path.is_file():
        return 0
    with csv_path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.reader(handle)
        next(reader, None)
        return sum(1 for row in reader if any(cell.strip() for cell in row))


def _package_version(package_name: str, module: Any | None = None) -> str | None:
    module_ver = getattr(module, "__version__", None) if module is not None else None
    if isinstance(module_ver, str) and module_ver:
        return module_ver
    try:
        return metadata.version(package_name)
    except metadata.PackageNotFoundError:
        return None


def _collect_torch_info() -> tuple[str | None, bool, str | None]:
    try:
        torch_mod = importlib.import_module("torch")
    except ImportError:
        return None, False, None
    torch_version = _package_version("torch", torch_mod)
    cuda = getattr(torch_mod, "cuda", None)
    is_cuda_available = bool(cuda is not None and cuda.is_available())
    gpu_name = str(cuda.get_device_name(0)) if is_cuda_available and cuda is not None else None
    return torch_version, is_cuda_available, gpu_name


def _to_number(value: Any, cast: type[int] | type[float]) -> Any:
    if value is None or isinstance(value, bool):
        return None
    try:
        return cast(value)
    except (TypeError, ValueError):
        return None


def _extract_trainer_metrics(model: Any) -> tuple[int | None, float | None]:
    trainer = getattr(model, "trainer", None)
    if trainer is None:
        return None, None
    raw_epoch = getattr(trainer, "best_epoch", None)
    if raw_epoch is None:
        raw_epoch = getattr(trainer, "epoch", None)
    return _to_number(raw_epoch, int), _to_number(getattr(trainer, "best_fitness", None), float)


def _copy_run_artifacts(run_dir: Path, output_dir: Path) -> Path:
    best_src = run_dir / "weights" / "best.pt"
    if not best_src.is_file():
        raise FileNotFoundError(f'huấn luyện xong nhưng không tìm thấy best.pt tại "{best_src}"')
    output_dir.mkdir(parents=True, exist_ok=True)
    fixed_files = (
        (best_src, output_dir / "best.pt"),
        (run_dir / "weights" / "last.pt", output_dir / "last.pt"),
        (run_dir / "results.csv", output_dir / "results.csv"),
        (run_dir / "args.yaml", output_dir / "args.yaml"),
    )
    for src, dst in fixed_files:
        if src.is_file():
            shutil.copy2(src, dst)
    for png_path in sorted(run_dir.glob("*.png")):
        if png_path.is_file():
            shutil.copy2(png_path, output_dir / png_path.name)
    return output_dir / "best.pt"


def _disable_external_callbacks(ultralytics_mod: Any) -> None:
    """Tắt callback tích hợp ngoài để tránh xung đột thư viện cài sẵn (ví dụ `ray` trên Vertex AI)."""
    settings = getattr(ultralytics_mod, "settings", None)
    if not isinstance(settings, dict):
        return
    disabled = {key: False for key in DISABLED_INTEGRATIONS if key in settings}
    if disabled:
        settings.update(disabled)


def _run_training(args: argparse.Namespace, data_yaml: Path, work_dir: Path) -> _TrainResult:
    # Tắt tự cài gói và callback tracker ngoài trước khi tạo trainer để chạy ổn định trong container đóng.
    os.environ.setdefault("YOLO_AUTOINSTALL", "false")
    import ultralytics

    _disable_external_callbacks(ultralytics)
    project_dir = work_dir.resolve() / "runs"
    model = ultralytics.YOLO(args.model)
    train_kwargs: dict[str, Any] = {
        "data": str(data_yaml.resolve()),
        "epochs": args.epochs,
        "patience": args.patience,
        "imgsz": args.imgsz,
        "batch": args.batch,
        "lr0": args.lr0,
        "freeze": args.freeze,
        "seed": args.seed,
        "deterministic": True,
        "project": str(project_dir),
        "name": RUN_NAME,
        "exist_ok": True,
        "plots": True,
        **_optional_train_kwargs(args),
    }
    model.train(**train_kwargs)
    run_dir = project_dir / RUN_NAME
    best_path = _copy_run_artifacts(run_dir, Path(args.output_dir))
    return _TrainResult(model, _package_version("ultralytics", ultralytics), run_dir, best_path)


def _build_summary(args: argparse.Namespace, work_dir: Path, outcome: _TrainResult) -> dict[str, Any]:
    torch_version, is_cuda_available, gpu_name = _collect_torch_info()
    best_epoch, best_fitness = _extract_trainer_metrics(outcome.model)
    cli_args = {key: (str(val) if isinstance(val, Path) else val) for key, val in vars(args).items()}
    cli_args["work_dir"] = str(work_dir)
    return {
        "created_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "ultralytics": outcome.ultralytics_version,
        "torch": torch_version,
        "cuda_available": is_cuda_available,
        "gpu_name": gpu_name,
        "epochs_run": _count_csv_rows(outcome.run_dir / "results.csv"),
        "best_epoch": best_epoch,
        "best_fitness": best_fitness,
        "weights_sha256": _sha256_file(outcome.best_path),
        "args": cli_args,
    }


def main(argv: list[str] | None = None) -> int:
    """Điểm vào CLI của script huấn luyện YOLOv8-Pose độc lập."""
    args = build_parser().parse_args(argv)
    if args.print_cli:
        sys.stdout.write(f"{format_cli_command(args)}\n")
        return 0
    work_dir = Path(args.work_dir) if args.work_dir else Path(tempfile.mkdtemp(prefix="yolo_pose_train_"))
    try:
        data_yaml = _prepare_dataset(args.data, work_dir)
        outcome = _run_training(args, data_yaml, work_dir)
    except (ValueError, FileNotFoundError, zipfile.BadZipFile) as exc:
        sys.stderr.write(f"error: {exc}\n")
        return 2
    summary = _build_summary(args, work_dir, outcome)
    summary_path = Path(args.output_dir) / "train-summary.json"
    summary_path.write_text(f"{json.dumps(summary, indent=2, ensure_ascii=False)}\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
