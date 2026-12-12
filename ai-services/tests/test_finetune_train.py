"""Unit test cho script huấn luyện độc lập `app/eval/finetune/train.py` (PFTN-04, PFTN-05, PFTN-06)."""

import ast
import hashlib
import json
import os
import stat
import sys
import types
import zipfile
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

SAMPLE_DATA_YAML = (
    "train: images/train\n"
    "val: images/val\n"
    "kpt_shape: [17, 3]\n"
    "flip_idx: [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]\n"
    "names: {0: person}\n"
)
FAKE_BEST_BYTES = b"fake-yolov8-pose-best-weights"
FAKE_RESULTS_CSV = "epoch,metrics/mAP50(P)\n1,0.71\n2,0.84\n"


def _write_dataset_zip(
    zip_path: Path,
    extra_entries: list[tuple[str, bytes, int | None]] | None = None,
) -> Path:
    """Tạo file zip tập YOLO-pose mẫu (không có `path:` trong `data.yaml`) kèm phần tử tuỳ chọn."""
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("data.yaml", SAMPLE_DATA_YAML)
        zf.writestr("images/train/x.jpg", b"jpg-bytes")
        zf.writestr("labels/train/x.txt", "0 0.5 0.5 0.4 0.8\n")
        for name, payload, mode in extra_entries or []:
            info = zipfile.ZipInfo(name)
            if mode is not None:
                info.external_attr = mode << 16
            zf.writestr(info, payload)
    return zip_path


def _write_fake_run_outputs(run_dir: Path, *, create_best: bool) -> None:
    weights_dir = run_dir / "weights"
    weights_dir.mkdir(parents=True, exist_ok=True)
    if create_best:
        (weights_dir / "best.pt").write_bytes(FAKE_BEST_BYTES)
    (weights_dir / "last.pt").write_bytes(b"fake-last-weights")
    (weights_dir / "other.bin").write_bytes(b"should-not-be-copied")
    (run_dir / "results.csv").write_text(FAKE_RESULTS_CSV, encoding="utf-8")
    (run_dir / "args.yaml").write_text("epochs: 50\n", encoding="utf-8")
    (run_dir / "a.png").write_bytes(b"fake-png-plot")


def _install_fake_ultralytics(
    monkeypatch: pytest.MonkeyPatch,
    *,
    create_best: bool = True,
    trainer: Any = None,
) -> dict[str, Any]:
    """Đặt module `ultralytics` giả ghi lại model, tham số `train()` và `YOLO_AUTOINSTALL`."""
    state: dict[str, Any] = {"calls": [], "models": [], "env_on_call": []}

    class FakeYOLO:
        def __init__(self, model: str) -> None:
            self.trainer = trainer
            state["models"].append(model)
            state["env_on_call"].append(os.environ.get("YOLO_AUTOINSTALL"))

        def train(self, **kwargs: Any) -> SimpleNamespace:
            state["calls"].append(kwargs)
            run_dir = Path(kwargs["project"]) / str(kwargs["name"])
            _write_fake_run_outputs(run_dir, create_best=create_best)
            return SimpleNamespace(save_dir=run_dir)

    module = types.ModuleType("ultralytics")
    setattr(module, "__version__", "8.2.0")
    setattr(module, "YOLO", FakeYOLO)
    monkeypatch.setitem(sys.modules, "ultralytics", module)
    return state


def _install_fake_torch(
    monkeypatch: pytest.MonkeyPatch,
    *,
    version: str = "2.3.0",
    gpu_name: str | None = "NVIDIA L4",
) -> None:
    """Đặt module `torch` giả để kiểm tra nhánh có/không có CUDA mà không cần cài PyTorch."""
    module = types.ModuleType("torch")
    setattr(module, "__version__", version)
    has_gpu = gpu_name is not None
    setattr(
        module,
        "cuda",
        SimpleNamespace(
            is_available=lambda: has_gpu,
            get_device_name=lambda _idx: gpu_name or "",
        ),
    )
    monkeypatch.setitem(sys.modules, "torch", module)


def _collect_imports(nodes: list[ast.AST]) -> tuple[list[str], list[int]]:
    """Trích tên module gốc và mức import tương đối từ danh sách nút AST."""
    roots: list[str] = []
    relative_levels: list[int] = []
    for node in nodes:
        if isinstance(node, ast.Import):
            roots.extend(alias.name.split(".", 1)[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            relative_levels.append(node.level)
            if node.module is not None:
                roots.append(node.module.split(".", 1)[0])
    return roots, relative_levels


@pytest.mark.tc("PFTN-04")
def test_train_zip_extracts_into_work_dir_and_sets_absolute_path(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "penn_fitness.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    fake = _install_fake_ultralytics(monkeypatch)
    monkeypatch.setitem(sys.modules, "torch", None)

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert (code, len(fake["calls"])) == (0, 1)
    data_yaml = Path(fake["calls"][0]["data"])
    assert data_yaml.is_file()
    assert data_yaml.resolve().is_relative_to(work_dir.resolve())
    path_lines = [line for line in data_yaml.read_text(encoding="utf-8").splitlines() if line.startswith("path:")]
    assert len(path_lines) == 1
    declared_root = Path(path_lines[0].split(":", 1)[1].strip())
    assert declared_root.is_absolute()
    assert (declared_root / "images" / "train" / "x.jpg").is_file()
    assert (declared_root / "labels" / "train" / "x.txt").is_file()


@pytest.mark.tc("PFTN-04")
@pytest.mark.parametrize(
    ("evil_name", "mode"),
    [
        ("../evil.txt", None),
        ("/tmp/evil_abs.txt", None),
        ("link_evil", stat.S_IFLNK | 0o777),
    ],
)
def test_train_zip_rejects_unsafe_entries_without_writing_outside(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    evil_name: str,
    mode: int | None,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "evil.zip", extra_entries=[(evil_name, b"boom", mode)])
    work_dir = tmp_path / "sandbox" / "work"
    out_dir = tmp_path / "out"
    fake = _install_fake_ultralytics(monkeypatch)

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert code != 0
    assert fake["calls"] == []
    assert not (work_dir.parent / "evil.txt").exists()
    assert not (work_dir / "dataset" / "data.yaml").exists()


@pytest.mark.tc("PFTN-04")
def test_train_dir_dataset_copies_yaml_with_abs_path_without_mutating_source(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    src_dir = tmp_path / "src_dataset"
    (src_dir / "images" / "train").mkdir(parents=True)
    (src_dir / "images" / "train" / "x.jpg").write_bytes(b"img")
    src_yaml = src_dir / "data.yaml"
    src_yaml.write_text(SAMPLE_DATA_YAML, encoding="utf-8")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    fake = _install_fake_ultralytics(monkeypatch)
    monkeypatch.setitem(sys.modules, "torch", None)

    code = train.main(["--data", str(src_dir), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert code == 0
    assert src_yaml.read_text(encoding="utf-8") == SAMPLE_DATA_YAML
    used_yaml = Path(fake["calls"][0]["data"])
    assert used_yaml.resolve().is_relative_to(work_dir.resolve())
    assert f"path: {src_dir.resolve()}" in used_yaml.read_text(encoding="utf-8")


@pytest.mark.tc("PFTN-05")
def test_train_passes_spec_kwargs_sets_autoinstall_and_filters_outputs(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "dataset.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    monkeypatch.delenv("YOLO_AUTOINSTALL", raising=False)
    monkeypatch.setitem(sys.modules, "torch", None)
    fake = _install_fake_ultralytics(monkeypatch, trainer=SimpleNamespace(best_epoch=1, best_fitness=0.875))

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    expected_kwargs = {
        "data": str((work_dir / "dataset" / "data.yaml").resolve()),
        "epochs": 50,
        "patience": 10,
        "imgsz": 640,
        "batch": 32,
        "lr0": 0.002,
        "freeze": 10,
        "seed": 0,
        "deterministic": True,
        "project": str(work_dir.resolve() / "runs"),
        "name": "train",
        "exist_ok": True,
        "plots": True,
    }
    assert (code, os.environ.get("YOLO_AUTOINSTALL"), fake["env_on_call"]) == (0, "false", ["false"])
    assert fake["models"] == ["yolov8n-pose.pt"]
    assert fake["calls"][0] == expected_kwargs
    expected_files = ["a.png", "args.yaml", "best.pt", "last.pt", "results.csv", "train-summary.json"]
    assert sorted(p.name for p in out_dir.iterdir()) == expected_files


@pytest.mark.tc("PFTN-05")
def test_train_summary_json_fields_and_gpu_metadata(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "dataset.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    _install_fake_torch(monkeypatch, version="2.3.1", gpu_name="NVIDIA L4")
    _install_fake_ultralytics(monkeypatch, trainer=SimpleNamespace(best_epoch=2, best_fitness=0.91))

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert code == 0
    summary = json.loads((out_dir / "train-summary.json").read_text(encoding="utf-8"))
    assert summary["created_at"].endswith("Z")
    expected = {
        "ultralytics": "8.2.0",
        "torch": "2.3.1",
        "cuda_available": True,
        "gpu_name": "NVIDIA L4",
        "epochs_run": 2,
        "best_epoch": 2,
        "best_fitness": 0.91,
        "weights_sha256": hashlib.sha256(FAKE_BEST_BYTES).hexdigest(),
    }
    assert {key: summary[key] for key in expected} == expected
    assert (summary["args"]["epochs"], summary["args"]["seed"], summary["args"]["output_dir"]) == (50, 0, str(out_dir))


@pytest.mark.tc("PFTN-05")
def test_train_print_cli_prints_command_and_skips_training(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    from app.eval.finetune import train

    monkeypatch.setitem(sys.modules, "ultralytics", None)
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    argv = ["--data", "x.zip", "--output-dir", str(out_dir), "--work-dir", str(work_dir), "--print-cli"]

    code = train.main(argv)

    line = capsys.readouterr().out.strip()
    expected_tokens = (
        "data=x.zip",
        "model=yolov8n-pose.pt",
        "epochs=50",
        "patience=10",
        "imgsz=640",
        "batch=32",
        "lr0=0.002",
        "freeze=10",
        "seed=0",
        "deterministic=True",
        f"project={work_dir / 'runs'}",
        "name=train",
        "exist_ok=True",
        "plots=True",
    )
    assert (code, "\n" not in line, line.startswith("yolo pose train ")) == (0, True, True)
    assert [token for token in expected_tokens if token not in line] == []
    assert not out_dir.exists()


@pytest.mark.tc("PFTN-05")
def test_train_fails_when_best_weights_missing(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "dataset.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    _install_fake_ultralytics(monkeypatch, create_best=False)
    monkeypatch.setitem(sys.modules, "torch", None)

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert code != 0
    assert not (out_dir / "train-summary.json").exists()


@pytest.mark.tc("PFTN-06")
def test_train_script_imports_only_stdlib_and_never_imports_app() -> None:
    train_path = Path(__file__).resolve().parents[1] / "app" / "eval" / "finetune" / "train.py"
    tree = ast.parse(train_path.read_text(encoding="utf-8"), filename=str(train_path))
    allowed_top = sys.stdlib_module_names | {"__future__"}

    top_roots, top_levels = _collect_imports(list(tree.body))
    all_roots, all_levels = _collect_imports(list(ast.walk(tree)))

    assert all(level == 0 for level in top_levels + all_levels)
    assert [name for name in top_roots if name not in allowed_top] == []
    assert [name for name in all_roots if name == "app"] == []


@pytest.mark.tc("PFTN-05")
def test_train_disables_supported_ultralytics_integration_callbacks(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "dataset.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    fake_settings = {"raytune": True, "wandb": True, "mlflow": True, "sync": True}
    _install_fake_ultralytics(monkeypatch)
    setattr(sys.modules["ultralytics"], "settings", fake_settings)
    monkeypatch.setitem(sys.modules, "torch", None)

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir)])

    assert code == 0
    assert fake_settings == {"raytune": False, "wandb": False, "mlflow": False, "sync": True}


@pytest.mark.tc("PFTN-05")
def test_train_forwards_optional_v2_hyperparameters_and_print_cli(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    from app.eval.finetune import train

    zip_path = _write_dataset_zip(tmp_path / "dataset.zip")
    work_dir = tmp_path / "work"
    out_dir = tmp_path / "out"
    fake = _install_fake_ultralytics(monkeypatch)
    monkeypatch.setitem(sys.modules, "torch", None)

    extra_flags = [
        "--optimizer", "AdamW",
        "--lrf", "0.01",
        "--cos-lr",
        "--hsv-v", "0.5",
        "--erasing", "0.2",
        "--close-mosaic", "10",
        "--workers", "8",
        "--weight-decay", "0.0005",
        "--warmup-epochs", "3.0",
    ]
    cli_code = train.main(["--data", "x.zip", "--output-dir", str(out_dir), "--work-dir", str(work_dir), *extra_flags, "--print-cli"])
    cli_line = capsys.readouterr().out.strip()
    assert cli_code == 0
    for token in (
        "optimizer=AdamW",
        "lrf=0.01",
        "cos_lr=True",
        "hsv_v=0.5",
        "erasing=0.2",
        "close_mosaic=10",
        "workers=8",
        "weight_decay=0.0005",
        "warmup_epochs=3.0",
    ):
        assert token in cli_line

    code = train.main(["--data", str(zip_path), "--output-dir", str(out_dir), "--work-dir", str(work_dir), *extra_flags])
    assert code == 0
    kwargs = fake["calls"][0]
    assert kwargs["optimizer"] == "AdamW"
    assert kwargs["lrf"] == 0.01
    assert kwargs["cos_lr"] is True
    assert kwargs["hsv_v"] == 0.5
    assert kwargs["erasing"] == 0.2
    assert kwargs["close_mosaic"] == 10
    assert kwargs["workers"] == 8
    assert kwargs["weight_decay"] == 0.0005
    assert kwargs["warmup_epochs"] == 3.0
