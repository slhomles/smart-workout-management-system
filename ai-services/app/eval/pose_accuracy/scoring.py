"""Điều phối lệnh `score` và `compare`: đọc GT + C3, tính chỉ số/góc/so sánh cặp và ghi báo cáo."""

from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

from app.eval.pose_accuracy.agreement import score_angles
from app.eval.pose_accuracy.angles import (
    AngleContext,
    AngleSample,
    catalog_from_rules,
    collect_angle_samples,
)
from app.eval.pose_accuracy.keypoint_frames import (
    PCK_PER_JOINT_THRESHOLD,
    FrameEval,
    evaluate_frame,
    frame_pck_hits,
)
from app.eval.pose_accuracy.latency import summarize_latency
from app.eval.pose_accuracy.manifest import (
    ManifestEnv,
    ModelFile,
    RunInputs,
    build_run_manifest,
    check_datasets,
    read_git_state,
)
from app.eval.pose_accuracy.metrics_keypoint import ScoreOptions, pair_with_gt, score_keypoints
from app.eval.pose_accuracy.metrics_schema import (
    COMPARE_METRICS,
    CompareMeta,
    MetricsHeader,
    build_compare,
    build_metrics,
    parse_compare,
)
from app.eval.pose_accuracy.plots import PlotOutcome
from app.eval.pose_accuracy.predictions import PredRecord, read_predictions, run_dir
from app.eval.pose_accuracy.report import (
    ReportBundle,
    metrics_file_name,
    round_floats,
    write_json_deterministic,
    write_report_bundle,
)
from app.eval.pose_accuracy.stats import paired_compare
from app.eval.pose_data.errors import EvalConfigError
from app.eval.pose_data.paths import REPO_ROOT, dataset_dirs
from app.eval.pose_data.records import GT_DATASETS, GtRecord, parse_gt_record, read_jsonl
from app.video_worker.rules import PoseRules, load_pose_rules


@dataclass(frozen=True)
class ScoreRequest:
    """Tham số đầu vào cho lệnh chấm điểm một phiên chạy `run_id`."""

    data_dir: Path
    run_id: str
    out_dir: Path
    options: ScoreOptions = ScoreOptions()
    argv: tuple[str, ...] = ()
    env: ManifestEnv | None = None


@dataclass(frozen=True)
class ScoreResult:
    """Tóm tắt các tệp báo cáo đầu ra được tạo bởi `score_run`."""

    metrics_files: tuple[Path, ...]
    manifest_file: Path
    summary_file: Path
    plot_outcome: PlotOutcome


@dataclass(frozen=True)
class CompareRequest:
    """Tham số đầu vào cho lệnh so sánh cặp hai tệp dự đoán C3 theo cụm video/ảnh."""

    data_dir: Path
    path_a: Path
    path_b: Path
    metric: str
    out_path: Path
    seed: int = 0
    n_boot: int = 1000
    include_occluded: bool = False


def load_all_gt(data_dir: Path) -> list[GtRecord]:
    """Đọc toàn bộ bản ghi GT từ `<data_dir>/gt/<dataset>/*.jsonl`; thiếu file GT → `EvalConfigError`."""
    gt_files: list[Path] = []
    for dataset in GT_DATASETS:
        gt_dir = dataset_dirs(data_dir, dataset).gt
        if gt_dir.is_dir():
            gt_files.extend(sorted(gt_dir.glob("*.jsonl"), key=lambda path: path.name))
    if not gt_files:
        raise EvalConfigError("không tìm thấy file GT JSONL nào trong thư mục gt/")
    records: list[GtRecord] = []
    for path in gt_files:
        records.extend(read_jsonl(path, parse_gt_record))
    return records


def _find_pred_files(data_dir: Path, run_id: str) -> list[Path]:
    target_dir = run_dir(data_dir, run_id)
    if not target_dir.is_dir():
        raise EvalConfigError(f'không tìm thấy thư mục run cho run_id "{run_id}"')
    pred_files = sorted(target_dir.glob("pred-*.jsonl"), key=lambda path: path.name)
    if not pred_files:
        raise EvalConfigError(f'không có file pred-*.jsonl nào cho run_id "{run_id}"')
    return pred_files


def _validate_pred_meta(
    preds: Sequence[PredRecord],
    expected_run_id: str,
    file_name: str,
) -> tuple[str, str, str]:
    if not preds:
        raise EvalConfigError(f'file dự đoán rỗng: "{file_name}"')
    first = preds[0]
    expected = (expected_run_id, first.model_id, first.condition, first.protocol)
    for rec in preds:
        if (rec.run_id, rec.model_id, rec.condition, rec.protocol) != expected:
            raise EvalConfigError(
                f'metadata (run_id, model_id, condition, protocol) không đồng nhất trong "{file_name}"'
            )
    return first.model_id, first.condition, first.protocol


def _extract_dataset_split(
    pairs: Sequence[tuple[GtRecord, PredRecord]],
    file_name: str,
) -> tuple[str, str]:
    dataset, split = pairs[0][0].dataset, pairs[0][0].split
    for gt, _pred in pairs:
        if gt.dataset != dataset or gt.split != split:
            raise EvalConfigError(f'file dự đoán "{file_name}" trộn nhiều (dataset, split)')
    return dataset, split


def _score_single_pred(
    pred_path: Path,
    gt_records: Sequence[GtRecord],
    rules: PoseRules,
    request: ScoreRequest,
) -> tuple[dict[str, Any], list[AngleSample], str, str]:
    preds = read_predictions(pred_path)
    model_id, condition, protocol = _validate_pred_meta(preds, request.run_id, pred_path.name)
    pairs = pair_with_gt(gt_records, preds)
    dataset, split = _extract_dataset_split(pairs, pred_path.name)
    keypoints = score_keypoints(pairs, request.options)
    angles = score_angles(pairs, rules, request.options)
    latency = summarize_latency(preds)
    header = MetricsHeader(
        model_id=model_id,
        dataset=dataset,
        split=split,
        condition=condition,
        protocol=protocol,
    )
    metrics = build_metrics(header, keypoints, angles, latency)
    context = AngleContext(
        min_visibility=rules.min_visibility,
        include_occluded=request.options.include_occluded,
    )
    samples = collect_angle_samples(pairs, catalog_from_rules(rules), context)
    return metrics, samples, dataset, model_id


def _build_score_manifest(
    request: ScoreRequest,
    datasets: set[str],
    models: set[str],
) -> dict[str, Any]:
    env = request.env or ManifestEnv(git_state=lambda: read_git_state(REPO_ROOT))
    inputs = RunInputs(
        run_id=request.run_id,
        argv=request.argv,
        seed=request.options.seed,
        datasets=check_datasets(request.data_dir, sorted(datasets)),
        models=tuple(ModelFile(mid, None, None) for mid in sorted(models)),
    )
    return build_run_manifest(inputs, env)


def score_run(request: ScoreRequest) -> ScoreResult:
    """Chấm toàn bộ `pred-*.jsonl` của `request.run_id` và xuất bộ báo cáo vào `request.out_dir`."""
    pred_files = _find_pred_files(request.data_dir, request.run_id)
    gt_records = load_all_gt(request.data_dir)
    rules = load_pose_rules()

    metrics_list: list[dict[str, Any]] = []
    angle_samples: list[AngleSample] = []
    seen_datasets: set[str] = set()
    seen_models: set[str] = set()
    seen_names: set[str] = set()
    for pred_path in pred_files:
        metrics, samples, dataset, model_id = _score_single_pred(pred_path, gt_records, rules, request)
        out_name = metrics_file_name(model_id, metrics["condition"], metrics["protocol"])
        if out_name in seen_names:
            raise EvalConfigError(f'trùng tên tệp chỉ số đầu ra: "{out_name}"')
        seen_names.add(out_name)
        metrics_list.append(metrics)
        angle_samples.extend(samples)
        seen_datasets.add(dataset)
        seen_models.add(model_id)

    bundle = ReportBundle(
        metrics_list=tuple(metrics_list),
        angle_samples=tuple(angle_samples),
        manifest=_build_score_manifest(request, seen_datasets, seen_models),
    )
    output = write_report_bundle(request.out_dir, bundle)
    return ScoreResult(
        metrics_files=output.metrics_files,
        manifest_file=output.manifest_file,
        summary_file=output.summary_file,
        plot_outcome=output.plot_outcome,
    )


def _frame_metric_values(frame: FrameEval, metric: str) -> list[float]:
    if metric == "pck_torso@0.2":
        scale = frame.norms["torso"]
        return [] if scale is None else frame_pck_hits(frame, scale, PCK_PER_JOINT_THRESHOLD)
    if metric == "pck_bbox@0.2":
        scale = frame.norms["bbox"]
        return [] if scale is None else frame_pck_hits(frame, scale, PCK_PER_JOINT_THRESHOLD)
    if metric == "nme_torso":
        scale = frame.norms["torso"]
        if scale is None or frame.errors_px is None or not np.any(frame.mask):
            return []
        return (frame.errors_px[frame.mask] / scale).tolist()
    raise EvalConfigError(f'metric so sánh không hợp lệ: "{metric}"')


def _cluster_metric_scores(
    pairs: Sequence[tuple[GtRecord, PredRecord]],
    metric: str,
    include_occluded: bool,
) -> dict[str, float]:
    by_cluster: dict[str, list[float]] = defaultdict(list)
    for gt, pred in pairs:
        frame = evaluate_frame(gt, pred, include_occluded)
        vals = _frame_metric_values(frame, metric)
        if vals:
            by_cluster[frame.cluster].extend(vals)
    return {cluster: float(np.mean(vals)) for cluster, vals in by_cluster.items()}


def _compare_label(preds: Sequence[PredRecord], path: Path) -> str:
    return f"{preds[0].run_id}/{path.name}" if preds else path.name


def compare_predictions(request: CompareRequest) -> dict[str, Any]:
    """So sánh cặp hai tệp dự đoán C3 theo cụm video/ảnh và ghi kết quả `sw-compare/v1`."""
    if request.metric not in COMPARE_METRICS:
        raise EvalConfigError(f'metric so sánh không hợp lệ: "{request.metric}"')
    if not request.path_a.is_file():
        raise EvalConfigError(f'không tìm thấy file dự đoán A: "{request.path_a.name}"')
    if not request.path_b.is_file():
        raise EvalConfigError(f'không tìm thấy file dự đoán B: "{request.path_b.name}"')

    preds_a = read_predictions(request.path_a)
    preds_b = read_predictions(request.path_b)
    gt_records = load_all_gt(request.data_dir)
    a_scores = _cluster_metric_scores(
        pair_with_gt(gt_records, preds_a), request.metric, request.include_occluded
    )
    b_scores = _cluster_metric_scores(
        pair_with_gt(gt_records, preds_b), request.metric, request.include_occluded
    )
    comparison = paired_compare(a_scores, b_scores, n_boot=request.n_boot, seed=request.seed)
    meta = CompareMeta(
        metric=request.metric,
        a=_compare_label(preds_a, request.path_a),
        b=_compare_label(preds_b, request.path_b),
    )
    payload = build_compare(comparison, meta)
    write_json_deterministic(request.out_path, payload)
    return parse_compare(round_floats(payload))
