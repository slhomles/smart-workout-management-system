"""Xác định thư mục dữ liệu công khai ngoài repo và bố cục thư mục con (spec §2.9)."""

import os
import re
from dataclasses import dataclass
from pathlib import Path

from app.eval.pose_data.errors import EvalConfigError

REPO_ROOT = Path(__file__).resolve().parents[4]
DATA_DIR_ENV = "AI_EVAL_PUBLIC_DATA_DIR"
DATASET_ID_PATTERN = re.compile(r"^[a-z0-9_]+$")


@dataclass(frozen=True)
class DatasetDirs:
    """Các đường dẫn chuẩn cho một bộ dữ liệu bên trong thư mục dữ liệu công khai."""

    raw: Path
    extracted: Path
    gt: Path
    sequences: Path
    runs: Path

    def gt_file(self, split: str) -> Path:
        """Trả đường dẫn file JSONL ground truth cho `split` (`<gt>/<split>.jsonl`)."""
        return self.gt / f"{split}.jsonl"


def _pick_raw_data_dir(cli_value: str | None) -> str:
    if cli_value is not None and cli_value.strip():
        return cli_value
    # Đọc biến môi trường tập trung duy nhất tại đây vì `app/core/config.py` là file core
    # không được sửa (quyết định D3), và biến này tách biệt với `AI_EVAL_DATASETS_DIR`.
    env_value = os.environ.get(DATA_DIR_ENV)
    if env_value is not None and env_value.strip():
        return env_value
    raise EvalConfigError(
        f"chưa cấu hình thư mục dữ liệu: truyền --data-dir hoặc đặt biến môi trường {DATA_DIR_ENV}"
    )


def resolve_data_dir(cli_value: str | None) -> Path:
    """Giải quyết đường dẫn thư mục dữ liệu ngoài repo; kiểm tồn tại và chặn đường dẫn trong repo."""
    raw_value = _pick_raw_data_dir(cli_value)
    resolved = Path(raw_value).expanduser().resolve()
    if not resolved.exists() or not resolved.is_dir():
        raise EvalConfigError(f'thư mục dữ liệu không tồn tại hoặc không phải thư mục: "{resolved}"')
    # Kiểm trên đường dẫn đã `resolve()` để chặn cả symlink trỏ vào trong repo (spec §3).
    if resolved == REPO_ROOT or resolved.is_relative_to(REPO_ROOT):
        raise EvalConfigError(
            f'thư mục dữ liệu không được nằm trong repo "{REPO_ROOT}" để tránh commit dữ liệu thật'
        )
    return resolved


def dataset_dirs(data_dir: Path, dataset: str) -> DatasetDirs:
    """Tính các đường dẫn chuẩn cho `dataset` bên trong `data_dir` mà không tạo thư mục."""
    if DATASET_ID_PATTERN.fullmatch(dataset) is None:
        raise EvalConfigError(
            f'mã dataset không hợp lệ: "{dataset}" (chỉ gồm chữ thường, chữ số và dấu "_")'
        )
    return DatasetDirs(
        raw=data_dir / "raw" / dataset,
        extracted=data_dir / "extracted" / dataset,
        gt=data_dir / "gt" / dataset,
        sequences=data_dir / "sequences",
        runs=data_dir / "runs",
    )
