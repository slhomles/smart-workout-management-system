"""Thuật toán tất định `heuristic-v2` dự đoán phục hồi cơ (spec ai-recovery-base-v2 §6 ý 1).

Hàm thuần: cùng đầu vào luôn cho cùng đầu ra, không đọc giờ hiện tại, không ngẫu nhiên, không giữ trạng thái
(06-ai-contracts.md §2.3). Hằng số nằm ở `params.py`, nguồn từng hằng số ở `shared/constants/recovery-provenance.json`.
Số giờ hồi phục nhân thêm `personal_factor` của từng nhóm cơ (spec ai-recovery-personalization; `k = 1` giữ nguyên
kết quả nên phiên bản vẫn là `heuristic-v2`). Đổi công thức hay hằng số thì PHẢI đổi `MODEL_VERSION`, vì phiên bản nằm trong khoá chính của
`training.recovery_predictions`.
"""

import itertools
from datetime import datetime, timedelta, timezone

from app.contracts import PredictedRecovery, RecoveryPredictionOutput
from app.core.models import registry
from app.recovery import params
from app.recovery.schemas import MuscleLoadRequest, RecoveryPredictRequest

MODEL_KEY = "recovery"
MODEL_VERSION = "heuristic-v2"

# Thang điểm mệt 0–100 theo CHECK `ck_recovery_predictions_fatigue`; 1 chữ số thập phân vừa `numeric(5,2)`.
MAX_FATIGUE_SCORE = 100.0
FATIGUE_SCORE_DECIMALS = 1
SECONDS_PER_HOUR = 3600


def predict_recovery(request: RecoveryPredictRequest) -> RecoveryPredictionOutput:
    """Tính mức mệt và thời điểm hồi phục cho từng nhóm cơ, giữ đúng thứ tự `muscle_loads`."""
    predictions = [_predict_muscle_recovery(load, request.trained_at) for load in request.muscle_loads]
    return RecoveryPredictionOutput(model_version=MODEL_VERSION, predictions=predictions)


def register_recovery_model() -> None:
    """Đăng ký model `recovery` cho `/health`; heuristic không phải nạp gì nên sẵn sàng ngay. Gọi lại không đổi gì."""
    registry.register(MODEL_KEY)
    registry.mark_ready(MODEL_KEY, MODEL_VERSION)


def _predict_muscle_recovery(load: MuscleLoadRequest, trained_at: datetime) -> PredictedRecovery:
    fatigue_score = _fatigue_score(load, trained_at)
    recovery_hours = load.base_recovery_hours * fatigue_score / params.FATIGUE_SCORE_AT_BASE * load.personal_factor
    recovered_at = _recovered_at(trained_at, recovery_hours)
    return PredictedRecovery(muscle_group_id=load.muscle_group_id, fatigue_score=fatigue_score,
                             recovered_at=recovered_at)


def _fatigue_score(load: MuscleLoadRequest, trained_at: datetime) -> float:
    """Điểm mệt = min(100, 50 × m), m là tích các hệ số đã chặn trong [MULTIPLIER_MIN, MULTIPLIER_MAX]."""
    rpe = load.avg_rpe if load.avg_rpe is not None else params.DEFAULT_RPE
    multiplier = (_rpe_factor(rpe) * _long_set_factor(load, rpe) * _set_factor(load.effective_sets)
                  * _novel_factor(load.previous_trained_at, trained_at))
    multiplier = min(max(multiplier, params.MULTIPLIER_MIN), params.MULTIPLIER_MAX)
    return round(min(params.FATIGUE_SCORE_AT_BASE * multiplier, MAX_FATIGUE_SCORE), FATIGUE_SCORE_DECIMALS)


def _rpe_factor(rpe: float) -> float:
    """Nội suy tuyến tính qua `RPE_FACTOR_POINTS`; dưới điểm đầu lấy hệ số của điểm đầu."""
    points = params.RPE_FACTOR_POINTS
    if rpe <= points[0][0]:
        return points[0][1]
    for (low_rpe, low_factor), (high_rpe, high_factor) in itertools.pairwise(points):
        if rpe <= high_rpe:
            return low_factor + (high_factor - low_factor) * (rpe - low_rpe) / (high_rpe - low_rpe)
    return points[-1][1]


def _long_set_factor(load: MuscleLoadRequest, rpe: float) -> float:
    """Set dài tới thất bại (RPE cao và nhiều rep mỗi set) gây tổn thương cơ nhiều hơn."""
    is_long_set = (rpe >= params.LONG_SET_MIN_RPE and load.direct_sets > 0
                   and load.total_reps / load.direct_sets >= params.LONG_SET_MIN_REPS_PER_SET)
    return params.LONG_SET_FACTOR if is_long_set else 1.0


def _set_factor(effective_sets: float) -> float:
    """Thêm set thì mệt hơn nhưng lợi ích giảm dần, chặn trong [SET_FACTOR_MIN, SET_FACTOR_MAX]."""
    factor = (effective_sets / params.REFERENCE_EFFECTIVE_SETS) ** params.SET_FACTOR_EXPONENT
    return min(max(factor, params.SET_FACTOR_MIN), params.SET_FACTOR_MAX)


def _novel_factor(previous_trained_at: datetime | None, trained_at: datetime) -> float:
    """Nhóm cơ chưa có lịch sử, hoặc nghỉ từ `NOVEL_GAP_DAYS` ngày, chưa quen bài (repeated bout effect)."""
    if previous_trained_at is None or trained_at - previous_trained_at >= timedelta(days=params.NOVEL_GAP_DAYS):
        return params.NOVEL_FACTOR
    return 1.0


def _recovered_at(trained_at: datetime, recovery_hours: float) -> datetime:
    # Số giờ tính từ điểm mệt đã làm tròn (để khớp điểm trả về) nhân hệ số cá nhân 2 chữ số thập phân: phần lẻ của
    # số giây là bội của 9/125 nên làm tròn tới giây không rơi vào ca .5 (spec ai-recovery-personalization §6 ý 1).
    return trained_at.astimezone(timezone.utc) + timedelta(seconds=round(recovery_hours * SECONDS_PER_HOUR))
