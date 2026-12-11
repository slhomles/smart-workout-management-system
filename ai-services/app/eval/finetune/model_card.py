"""Sinh model card Markdown cho trọng số YOLOv8-Pose sau fine-tune (spec §2.6)."""

import math
from collections.abc import Mapping, Sequence
from typing import Any

from app.eval.pose_data.penn import FITNESS_ACTIONS

MISSING = "chưa có số liệu"

MetricsInput = Mapping[str, Any] | Sequence[Mapping[str, Any]] | None

_PENN_DATASET = "penn_action"
_COCO_DATASET = "coco_val2017"
_BEST_WEIGHTS_NAME = "best.pt"
_TRAIN_ARG_KEYS: tuple[str, ...] = (
    "model",
    "epochs",
    "patience",
    "imgsz",
    "batch",
    "lr0",
    "freeze",
    "seed",
)
_SUMMARY_META_KEYS: tuple[str, ...] = (
    "epochs_run",
    "best_epoch",
    "ultralytics",
    "torch",
    "gpu_name",
)
_JOB_FIELDS: tuple[tuple[str, str], ...] = (
    ("provider", "Nền tảng (provider)"),
    ("job_id", "Mã job (job_id)"),
    ("region", "Vùng (region)"),
    ("machine_type", "Loại máy (machine_type)"),
    ("accelerator_type", "Loại GPU (accelerator_type)"),
    ("accelerator_count", "Số GPU (accelerator_count)"),
    ("duration_s", "Thời lượng (giây)"),
    ("price_per_hour_usd", "Đơn giá (USD/giờ)"),
    ("est_cost_usd", "Chi phí ước tính (USD)"),
)


def _as_mapping(value: object) -> Mapping[str, Any]:
    return value if isinstance(value, Mapping) else {}


def _fmt_value(value: object) -> str:
    if value is None:
        return MISSING
    if isinstance(value, str):
        stripped = value.strip()
        return stripped if stripped else MISSING
    return str(value)


def _fmt_metric(value: object) -> str:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return MISSING
    if not math.isfinite(value):
        return MISSING
    return f"{float(value):.4f}"


def _nested_value(mapping: Mapping[str, Any] | None, path: Sequence[str]) -> object:
    current: object = mapping
    for key in path:
        if not isinstance(current, Mapping):
            return None
        current = current.get(key)
    return current


def _extract_weights_sha256(
    summary: Mapping[str, Any] | None,
    job: Mapping[str, Any] | None,
) -> str:
    summary_sha = _as_mapping(summary).get("weights_sha256")
    if isinstance(summary_sha, str) and summary_sha.strip():
        return summary_sha.strip()
    models = _as_mapping(job).get("models")
    if isinstance(models, Sequence) and not isinstance(models, (str, bytes)):
        for entry in models:
            item = _as_mapping(entry)
            sha = item.get("sha256")
            if item.get("file_name") == _BEST_WEIGHTS_NAME and isinstance(sha, str) and sha.strip():
                return sha.strip()
    return MISSING


def _normalize_metrics(metrics: MetricsInput) -> list[Mapping[str, Any]]:
    if metrics is None:
        return []
    if isinstance(metrics, Mapping):
        return [metrics]
    return [item for item in metrics if isinstance(item, Mapping)]


def _pick_dataset(entries: Sequence[Mapping[str, Any]], dataset: str) -> Mapping[str, Any] | None:
    for item in entries:
        if item.get("dataset") == dataset:
            return item
    return None


def _render_table(headers: tuple[str, ...], rows: Sequence[tuple[str, ...]]) -> str:
    head = "| " + " | ".join(headers) + " |"
    sep = "| " + " | ".join("---" for _ in headers) + " |"
    body = ["| " + " | ".join(row) + " |" for row in rows]
    return "\n".join([head, sep, *body])


def _section_description(
    summary: Mapping[str, Any] | None,
    job: Mapping[str, Any] | None,
) -> str:
    summary_map = _as_mapping(summary)
    args_map = _as_mapping(summary_map.get("args"))
    created_at = summary_map.get("created_at") or _as_mapping(job).get("created_at")
    sha256 = _extract_weights_sha256(summary, job)
    lines = [
        "## Mô tả",
        "",
        "Mô hình YOLOv8-Pose được fine-tune trên tập train của Penn Action (các lớp động tác thể hình) "
        "nhằm cải thiện ước lượng tư thế 2D cho worker phân tích video của hệ thống Smart Workout.",
        "",
        f"- Trọng số khởi tạo: `{_fmt_value(args_map.get('model'))}`",
        f"- SHA-256 (`best.pt`): `{sha256}`",
        f"- Thời điểm tạo (UTC): `{_fmt_value(created_at)}`",
    ]
    return "\n".join(lines)


def _section_intended_use() -> str:
    lines = [
        "## Mục đích sử dụng",
        "",
        "- Dùng trong worker phân tích video phía máy chủ (`MODELS_DIR/pose/best.pt`) "
        "để ước lượng 12 khớp thân–chi (SW12), tính góc khớp và đếm nhịp tập luyện.",
        "- Không thay thế mô hình thời gian thực (BlazePose) chạy trên thiết bị di động.",
        "- Chỉ sử dụng cho mục đích nghiên cứu và học thuật; không dùng cho chẩn đoán y khoa.",
    ]
    return "\n".join(lines)


def _section_training_data(summary: Mapping[str, Any] | None) -> str:
    summary_map = _as_mapping(summary)
    args_map = _as_mapping(summary_map.get("args"))
    image_count = summary_map.get("n_images")
    if image_count is None:
        image_count = args_map.get("n_images")
    actions = ", ".join(FITNESS_ACTIONS)
    lines = [
        "## Dữ liệu huấn luyện",
        "",
        "- Nguồn dữ liệu: Penn Action (chỉ tập `train`, không sử dụng tập `test`).",
        f"- Các lớp động tác thể hình: `{actions}`.",
        "- Cách chia dữ liệu: chia `train`/`val` theo video để tránh rò rỉ khung hình cùng video.",
        f"- Đầu vào dữ liệu (`data`): `{_fmt_value(args_map.get('data'))}`",
        f"- Số ảnh huấn luyện: {_fmt_value(image_count)}",
    ]
    return "\n".join(lines)


def _section_training_config(summary: Mapping[str, Any] | None) -> str:
    summary_map = _as_mapping(summary)
    args_map = _as_mapping(summary_map.get("args"))
    rows: list[tuple[str, str]] = [
        (f"`{key}`", _fmt_value(args_map.get(key))) for key in _TRAIN_ARG_KEYS
    ]
    rows.extend((f"`{key}`", _fmt_value(summary_map.get(key))) for key in _SUMMARY_META_KEYS)
    table = _render_table(("Tham số", "Giá trị"), rows)
    return f"## Cấu hình huấn luyện\n\n{table}"


def _section_metrics(
    metrics_before: MetricsInput,
    metrics_after: MetricsInput,
) -> str:
    before_list = _normalize_metrics(metrics_before)
    after_list = _normalize_metrics(metrics_after)
    penn_before = _pick_dataset(before_list, _PENN_DATASET)
    penn_after = _pick_dataset(after_list, _PENN_DATASET)
    coco_before = _pick_dataset(before_list, _COCO_DATASET)
    coco_after = _pick_dataset(after_list, _COCO_DATASET)

    rows = [
        (
            "PCK@0.2 theo thân",
            _fmt_metric(_nested_value(penn_before, ("pck", "torso", "0.2", "value"))),
            _fmt_metric(_nested_value(penn_after, ("pck", "torso", "0.2", "value"))),
        ),
        (
            "PCK@0.2 theo bbox",
            _fmt_metric(_nested_value(penn_before, ("pck", "bbox", "0.2", "value"))),
            _fmt_metric(_nested_value(penn_after, ("pck", "bbox", "0.2", "value"))),
        ),
        (
            "NME theo thân",
            _fmt_metric(_nested_value(penn_before, ("nme", "torso", "value"))),
            _fmt_metric(_nested_value(penn_after, ("nme", "torso", "value"))),
        ),
        (
            "Kiểm tra quên trên COCO (PCK@0.2 theo thân)",
            _fmt_metric(_nested_value(coco_before, ("pck", "torso", "0.2", "value"))),
            _fmt_metric(_nested_value(coco_after, ("pck", "torso", "0.2", "value"))),
        ),
    ]
    table = _render_table(("Chỉ số", "Trước", "Sau"), rows)
    return f"## Chỉ số trước/sau\n\n{table}"


def _section_cost_hardware(job: Mapping[str, Any] | None) -> str:
    job_info = _as_mapping(_as_mapping(job).get("job"))
    rows = [(label, _fmt_value(job_info.get(key))) for key, label in _JOB_FIELDS]
    table = _render_table(("Hạng mục", "Giá trị"), rows)
    return f"## Chi phí và phần cứng\n\n{table}"


def _section_license() -> str:
    lines = [
        "## Giấy phép",
        "",
        "- YOLOv8: AGPL-3.0.",
        "- Penn Action: chỉ dùng cho nghiên cứu.",
        "- Trọng số fine-tune: trọng số chỉ dùng cho mục đích học thuật.",
    ]
    return "\n".join(lines)


def _section_limitations() -> str:
    lines = [
        "## Hạn chế",
        "",
        "- 5 điểm mặt (mũi, mắt trái/phải, tai trái/phải) được ghi `0 0 0` trong quá trình huấn luyện "
        "nên độ tin cậy điểm mặt của mô hình sau fine-tune không có ý nghĩa; chỉ đánh giá và sử dụng 12 khớp SW12.",
        "- Nhãn trái/phải trong Penn Action có thể bị lẫn ở một tỷ lệ video nhất định; "
        "cần căn trái/phải trước khi xuất dữ liệu huấn luyện.",
        "- Mô hình fine-tune tập trung vào các động tác thể hình của Penn Action nên có thể giảm độ chính xác "
        "trên tư thế tổng quát ngoài miền dữ liệu (theo dõi qua chỉ số kiểm tra quên trên COCO).",
    ]
    return "\n".join(lines)


def render_model_card(
    summary: Mapping[str, Any] | None,
    metrics_before: MetricsInput,
    metrics_after: MetricsInput,
    job: Mapping[str, Any] | None,
) -> str:
    """Dựng nội dung model card Markdown đầy đủ 8 mục theo spec §2.6; hàm thuần không I/O."""
    sections = [
        "# Model Card — YOLOv8-Pose Fine-tune",
        _section_description(summary, job),
        _section_intended_use(),
        _section_training_data(summary),
        _section_training_config(summary),
        _section_metrics(metrics_before, metrics_after),
        _section_cost_hardware(job),
        _section_license(),
        _section_limitations(),
    ]
    return "\n\n".join(sections) + "\n"
