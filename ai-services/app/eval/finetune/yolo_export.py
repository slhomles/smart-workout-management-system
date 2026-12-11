"""Xuất ground truth Penn Action (`gt/penn_action/train.jsonl`) sang định dạng YOLO-pose (spec §2.2)."""

import json
import shutil
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from app.eval.finetune._yolo_format import build_label_line
from app.eval.pose_accuracy.predictions import PredRecord, read_predictions
from app.eval.pose_data.errors import EvalConfigError, fail
from app.eval.pose_data.paths import dataset_dirs
from app.eval.pose_data.penn import FITNESS_ACTIONS
from app.eval.pose_data.records import GtRecord, parse_gt_record, read_jsonl
from app.eval.pose_data.registry import sha256_file
from app.eval.pose_data.sampling import sample_frames, split_videos

YOLO_EXPORT_SCHEMA = "sw-yolo-export/v1"
PENN_DATASET_ID = "penn_action"
ZIP_FILENAME = "penn_fitness.zip"
DATA_YAML_CONTENT = (
    "train: images/train\n"
    "val: images/val\n"
    "kpt_shape: [17, 3]\n"
    "flip_idx: [0, 2, 1, 4, 3, 6, 5, 8, 7, 10, 9, 12, 11, 14, 13, 16, 15]\n"
    "names: {0: person}\n"
)


@dataclass(frozen=True)
class ExportConfig:
    """Cấu hình xuất ground truth Penn Action train sang định dạng YOLO-pose."""

    data_dir: Path
    fitness_only: bool = True
    stride: int = 1
    val_frac: float = 0.1
    seed: int = 0
    make_zip: bool = False
    align_lr_predictions: Path | None = None
    out_dir: Path | None = None


@dataclass(frozen=True)
class ExportResult:
    """Kết quả xuất tập YOLO-pose kèm đường dẫn `data.yaml`, manifest và zip tuỳ chọn."""

    out_dir: Path
    data_yaml: Path
    manifest_path: Path
    zip_path: Path | None
    manifest: dict[str, Any]


@dataclass(frozen=True)
class _ExportItem:
    split: str
    stem: str
    src_image: Path
    label_line: str


@dataclass(frozen=True)
class _PreparedExport:
    items: tuple[_ExportItem, ...]
    skipped: int
    lr_flipped: int
    n_videos: dict[str, int]
    n_images: dict[str, int]


def _load_train_records(data_dir: Path) -> tuple[list[GtRecord], str]:
    gt_path = dataset_dirs(data_dir, PENN_DATASET_ID).gt_file("train")
    if not gt_path.is_file():
        raise EvalConfigError(f'không tìm thấy file GT train: "{gt_path}"')
    records = read_jsonl(gt_path, parse_gt_record)
    # Kiểm toàn bộ bản ghi trước khi lọc hay ghi file để chặn tuyệt đối rò rỉ tập test.
    for idx, record in enumerate(records):
        if record.split != "train":
            fail(f"records[{idx}].split", f'chỉ cho phép split="train", nhận "{record.split}"')
        if record.video_id is None:
            fail(f"records[{idx}].video_id", "bản ghi Penn Action phải có video_id")
        if record.frame_idx is None:
            fail(f"records[{idx}].frame_idx", "bản ghi Penn Action phải có frame_idx")
    return records, sha256_file(gt_path)


def _load_align_predictions(path: Path | None) -> tuple[dict[str, PredRecord], str | None]:
    if path is None:
        return {}, None
    if not path.is_file():
        raise EvalConfigError(f'không tìm thấy file dự đoán căn trái/phải: "{path}"')
    predictions = read_predictions(path)
    return {pred.sample_id: pred for pred in predictions}, sha256_file(path)


def _select_records(
    records: list[GtRecord],
    cfg: ExportConfig,
) -> tuple[list[GtRecord], frozenset[str]]:
    filtered = [r for r in records if r.action in FITNESS_ACTIONS] if cfg.fitness_only else records
    sampled = sample_frames(filtered, stride=cfg.stride, max_per_video=None)
    video_ids = [r.video_id for r in sampled if r.video_id is not None]
    _, val_videos = split_videos(video_ids, val_frac=cfg.val_frac, seed=cfg.seed)
    return sampled, val_videos


def _prepare_export(
    records: list[GtRecord],
    val_videos: frozenset[str],
    preds: dict[str, PredRecord],
    data_dir: Path,
) -> _PreparedExport:
    items: list[_ExportItem] = []
    videos_by_split: dict[str, set[str]] = {"train": set(), "val": set()}
    images_by_split: dict[str, int] = {"train": 0, "val": 0}
    skipped = 0
    lr_flipped = 0

    for record in records:
        label_line, is_flipped = build_label_line(record, preds.get(record.sample_id))
        if label_line is None:
            skipped += 1
            continue
        src_image = data_dir / record.image_path
        if not src_image.is_file():
            raise EvalConfigError(f'không tìm thấy ảnh nguồn: "{src_image}"')
        video_id = str(record.video_id)
        frame_idx = int(record.frame_idx or 0)
        split_name = "val" if video_id in val_videos else "train"
        items.append(_ExportItem(split_name, f"{video_id}_{frame_idx:06d}", src_image, label_line))
        videos_by_split[split_name].add(video_id)
        images_by_split[split_name] += 1
        if is_flipped:
            lr_flipped += 1

    n_videos = {"train": len(videos_by_split["train"]), "val": len(videos_by_split["val"])}
    return _PreparedExport(tuple(items), skipped, lr_flipped, n_videos, images_by_split)


def _write_dataset_files(out_dir: Path, items: tuple[_ExportItem, ...]) -> Path:
    for split_name in ("train", "val"):
        (out_dir / "images" / split_name).mkdir(parents=True, exist_ok=True)
        (out_dir / "labels" / split_name).mkdir(parents=True, exist_ok=True)
    for item in items:
        shutil.copy2(item.src_image, out_dir / "images" / item.split / f"{item.stem}.jpg")
        label_path = out_dir / "labels" / item.split / f"{item.stem}.txt"
        label_path.write_text(f"{item.label_line}\n", encoding="utf-8", newline="\n")
    data_yaml = out_dir / "data.yaml"
    data_yaml.write_text(DATA_YAML_CONTENT, encoding="utf-8", newline="\n")
    return data_yaml


def _build_manifest(
    cfg: ExportConfig,
    prepared: _PreparedExport,
    source_gt_sha256: str,
    align_pred_sha256: str | None,
) -> dict[str, Any]:
    return {
        "schema": YOLO_EXPORT_SCHEMA,
        "source_gt_sha256": source_gt_sha256,
        "n_videos": prepared.n_videos,
        "n_images": prepared.n_images,
        "skipped": prepared.skipped,
        "stride": cfg.stride,
        "val_frac": cfg.val_frac,
        "seed": cfg.seed,
        "fitness_only": cfg.fitness_only,
        "lr_aligned": cfg.align_lr_predictions is not None,
        "lr_flipped": prepared.lr_flipped,
        "align_predictions_sha256": align_pred_sha256,
    }


def _write_zip(out_dir: Path) -> Path:
    zip_path = out_dir.parent / ZIP_FILENAME
    files = sorted(
        (path for path in out_dir.rglob("*") if path.is_file()),
        key=lambda path: path.relative_to(out_dir).as_posix(),
    )
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as handle:
        for file_path in files:
            handle.write(file_path, arcname=file_path.relative_to(out_dir).as_posix())
    return zip_path


def export_yolo(cfg: ExportConfig) -> ExportResult:
    """Chuyển GT Penn Action train sang bộ dữ liệu YOLO-pose kèm `data.yaml`, manifest và zip tuỳ chọn."""
    records, source_gt_sha256 = _load_train_records(cfg.data_dir)
    preds, align_pred_sha256 = _load_align_predictions(cfg.align_lr_predictions)
    sampled, val_videos = _select_records(records, cfg)
    prepared = _prepare_export(sampled, val_videos, preds, cfg.data_dir)

    out_dir = cfg.out_dir if cfg.out_dir is not None else cfg.data_dir / "yolo" / "penn_fitness"
    data_yaml = _write_dataset_files(out_dir, prepared.items)
    manifest = _build_manifest(cfg, prepared, source_gt_sha256, align_pred_sha256)
    manifest_path = out_dir / "dataset-manifest.json"
    manifest_path.write_text(
        f"{json.dumps(manifest, indent=2, ensure_ascii=False)}\n",
        encoding="utf-8",
        newline="\n",
    )
    zip_path = _write_zip(out_dir) if cfg.make_zip else None
    return ExportResult(
        out_dir=out_dir,
        data_yaml=data_yaml,
        manifest_path=manifest_path,
        zip_path=zip_path,
        manifest=manifest,
    )
