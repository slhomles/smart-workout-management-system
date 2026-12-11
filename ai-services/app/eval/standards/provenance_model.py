"""Kiểu dữ liệu, hàm tính mức bằng chứng và danh sách item kỳ vọng cho C6 nguồn gốc ngưỡng (spec §2.3)."""

import hashlib
import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date

from app.eval.pose_accuracy.angles import measurement_id
from app.eval.pose_data.errors import EvalConfigError
from app.video_worker.rules import ExerciseRule, FormCheck, PoseRules

PROVENANCE_VERSION = 1
EVIDENCE_LEVELS: tuple[str, ...] = ("A", "B", "C")
CALIBRATION_METHODS: tuple[str, ...] = ("rom_percentile", "roc_youden", "roc_f1")
ROC_METHODS: tuple[str, ...] = ("roc_youden", "roc_f1")
ITEM_STATUSES: tuple[str, ...] = ("draft", "reviewed")

REP_PHASES: tuple[str, ...] = ("eccentric", "bottom", "concentric", "top")
REP_THRESHOLD_FIELDS: tuple[str, ...] = ("extended_deg", "flexed_deg", "partial_deg")
HOLD_PHASES: tuple[str, ...] = ("hold",)
PARTIAL_PHASES: tuple[str, ...] = ("bottom",)
PARTIAL_THRESHOLD_FIELDS: tuple[str, ...] = ("partial_deg",)

SHA256_HEX_PATTERN = re.compile(r"^[0-9a-f]{64}$")
ISO_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@dataclass(frozen=True)
class ItemSpec:
    """Đặc tả hình học và ngưỡng kỳ vọng của một item provenance rút từ `ExerciseRule`."""

    measurement: str
    phases: tuple[str, ...]
    threshold_fields: tuple[str, ...]


@dataclass(frozen=True)
class Reference:
    """Một tài liệu tham khảo được trích dẫn trong `pose-rules-provenance.json`."""

    title: str
    authors: str | None
    year: int | None
    venue: str | None
    url: str | None
    doi: str | None
    accessed: str


@dataclass(frozen=True)
class LiteratureCite:
    """Một trích dẫn tài liệu gắn với một item ngưỡng."""

    ref_id: str
    claim: str
    locator: str


@dataclass(frozen=True)
class Calibration:
    """Kết quả hiệu chỉnh ngưỡng từ dữ liệu (ROM Penn Action hoặc ROC EC3D)."""

    dataset: str
    split: str
    n_videos: int
    n_samples: int
    method: str
    auc: float | None
    auc_ci95: tuple[float, float] | None
    threshold_true_deg: float | None
    threshold_measured_deg: float | None
    run_id: str


@dataclass(frozen=True)
class MeasurementError:
    """Sai số đo góc của mô hình trên bộ đánh giá (E2)."""

    model_id: str
    dataset: str
    mae_deg: float
    loa_deg: tuple[float, float]
    run_id: str


@dataclass(frozen=True)
class ProvenanceItem:
    """Nguồn gốc đầy đủ cho một mục ngưỡng (`rep`, `hold` hoặc `<MISTAKE_CODE>`)."""

    measurement: str
    angle_definition: str
    phases: tuple[str, ...]
    threshold_fields: tuple[str, ...]
    literature: tuple[LiteratureCite, ...]
    evidence_level: str
    calibration: Calibration | None
    measurement_error: MeasurementError | None
    margin_deg_suggested: float | None
    status: str


@dataclass(frozen=True)
class ExerciseProvenance:
    """Nguồn gốc của toàn bộ mục ngưỡng thuộc một bài tập."""

    view: str
    items: dict[str, ProvenanceItem]


@dataclass(frozen=True)
class Provenance:
    """Nội dung đã kiểm của file C6 `pose-rules-provenance.json`."""

    version: int
    rules_sha256: str
    references: dict[str, Reference]
    exercises: dict[str, ExerciseProvenance]


def rules_sha256(rules_bytes: bytes) -> str:
    """Tính chuỗi SHA-256 hex chữ thường (64 ký tự) của bytes thô file `pose-rules.json`."""
    return hashlib.sha256(rules_bytes).hexdigest()


def is_valid_iso_date(value: object) -> bool:
    """Kiểm giá trị là chuỗi ngày lịch ISO hợp lệ đúng định dạng `YYYY-MM-DD`."""
    if not isinstance(value, str) or ISO_DATE_PATTERN.fullmatch(value) is None:
        return False
    try:
        date.fromisoformat(value)
    except ValueError:
        return False
    return True


def _check_threshold_fields(check: FormCheck) -> tuple[str, ...]:
    if check.check_type in ("joint_angle", "segment_tilt"):
        fields: list[str] = []
        if check.min_deg is not None:
            fields.append("min_deg")
        if check.max_deg is not None:
            fields.append("max_deg")
        return tuple(fields)
    if check.check_type == "x_alignment":
        return ("max_ratio",)
    if check.check_type == "knee_valgus":
        return ("min_ratio",)
    raise EvalConfigError(f"loại check không xác định: {check.check_type!r}")


def expected_items(rule: ExerciseRule) -> dict[str, ItemSpec]:
    """Liệt kê các item provenance bắt buộc của một bài tập từ `ExerciseRule`.

    Check loại `knee_valgus` không có mã phép đo góc cùng bên nên `measurement_id` ném
    `EvalConfigError` và lỗi đó được để lan ra. Nếu mã lỗi trùng giữa `checks` và
    `rep.partial_mistake_code`, ưu tiên định nghĩa xuất hiện trước trong `checks`.
    """
    items: dict[str, ItemSpec] = {}
    if rule.mode == "isometric":
        if rule.hold_joint is None:
            raise EvalConfigError("bài isometric thiếu hold_joint")
        items["hold"] = ItemSpec(measurement_id(rule.hold_joint), HOLD_PHASES, ())
    else:
        if rule.rep is None:
            raise EvalConfigError("bài đếm rep thiếu định nghĩa rep")
        items["rep"] = ItemSpec(measurement_id(rule.rep), REP_PHASES, REP_THRESHOLD_FIELDS)

    for check in rule.checks:
        spec = ItemSpec(measurement_id(check), tuple(check.phases), _check_threshold_fields(check))
        items.setdefault(check.mistake_code, spec)

    if rule.rep is not None and rule.rep.partial_mistake_code is not None:
        partial_spec = ItemSpec(measurement_id(rule.rep), PARTIAL_PHASES, PARTIAL_THRESHOLD_FIELDS)
        items.setdefault(rule.rep.partial_mistake_code, partial_spec)
    return items


def _calibration_fields(
    calibration: Calibration | Mapping[str, object] | None,
) -> tuple[str | None, int | None]:
    if calibration is None:
        return None, None
    if isinstance(calibration, Calibration):
        return calibration.method, calibration.n_samples
    raw_method = calibration.get("method")
    raw_samples = calibration.get("n_samples")
    method = raw_method if isinstance(raw_method, str) else None
    samples: int | None = None
    if isinstance(raw_samples, int) and not isinstance(raw_samples, bool):
        samples = raw_samples
    return method, samples


def _extract_item_evidence(
    item: ProvenanceItem | Mapping[str, object],
) -> tuple[object, Calibration | Mapping[str, object] | None, object]:
    if isinstance(item, ProvenanceItem):
        return item.literature, item.calibration, item.measurement_error
    raw_cal = item.get("calibration")
    cal = raw_cal if isinstance(raw_cal, Calibration | Mapping) else None
    return item.get("literature"), cal, item.get("measurement_error")


def _is_roc_with_samples(method: str | None, n_samples: int | None) -> bool:
    return method in ROC_METHODS and n_samples is not None and n_samples > 0


def compute_evidence_level(item: ProvenanceItem | Mapping[str, object]) -> str:
    """Tính mức bằng chứng A/B/C tự động từ literature, calibration và measurement_error."""
    literature, calibration, measurement_error = _extract_item_evidence(item)
    has_lit = (
        isinstance(literature, Sequence)
        and not isinstance(literature, str)
        and len(literature) > 0
    )
    if not has_lit:
        raise ValueError("item phải có ít nhất một mục literature để tính evidence_level")
    method, n_samples = _calibration_fields(calibration)
    if _is_roc_with_samples(method, n_samples):
        return "A"
    if measurement_error is not None or method == "rom_percentile":
        return "B"
    return "C"


def _exercise_coverage_issues(
    slug: str, rule: ExerciseRule, ex_prov: ExerciseProvenance | None
) -> list[str]:
    expected = set(expected_items(rule))
    present = set(ex_prov.items) if ex_prov is not None else set()
    issues = [f"thiếu item {slug}.{key}" for key in sorted(expected - present)]
    issues.extend(f"thừa item {slug}.{key}" for key in sorted(present - expected))
    return issues


def check_coverage(provenance: Provenance, rules: PoseRules, rules_bytes: bytes) -> list[str]:
    """Kiểm độ phủ provenance so với luật và bytes thô `pose-rules.json`; trả danh sách rỗng nếu đủ."""
    issues: list[str] = []
    actual_sha = rules_sha256(rules_bytes)
    if provenance.rules_sha256 != actual_sha:
        issues.append(
            f"rules_sha256 lệch: provenance có {provenance.rules_sha256}, "
            f"pose-rules.json có {actual_sha}"
        )
    for slug in sorted(rules.exercises):
        issues.extend(
            _exercise_coverage_issues(slug, rules.exercises[slug], provenance.exercises.get(slug))
        )
    for slug in sorted(set(provenance.exercises) - set(rules.exercises)):
        for key in sorted(provenance.exercises[slug].items):
            issues.append(f"thừa item {slug}.{key} (bài không có trong luật)")
    return issues
