"""Hằng số của thuật toán `heuristic-v2` dự đoán phục hồi cơ (spec ai-recovery-base-v2 §6 ý 1).

Tên và giá trị trùng khoá `params` trong `shared/constants/recovery-provenance.json`; file đó ghi nguồn tài liệu,
vị trí trong tài liệu và mức chứng cứ (A/B/C) của từng hằng số. Test AIRB-09 kiểm hai nơi luôn khớp.
Đổi một giá trị thì PHẢI sửa provenance cùng lúc và đổi `MODEL_VERSION` trong `heuristic.py`.
"""

# Buổi không ghi RPE thì giả định RPE 8 (còn khoảng 2 rep), mức phổ biến của set làm việc.
DEFAULT_RPE = 8.0
# Hệ số theo mức gần thất bại: 0,4 khi RPE <= 7, nội suy tuyến tính giữa các điểm (RPE, hệ số).
RPE_FACTOR_POINTS: tuple[tuple[float, float], ...] = ((7.0, 0.4), (9.0, 0.9), (10.0, 1.0))
# Set dài tới thất bại: RPE >= 9,5 và trung bình >= 10 rep mỗi set thì nhân thêm 1,2.
LONG_SET_MIN_RPE = 9.5
LONG_SET_MIN_REPS_PER_SET = 10.0
LONG_SET_FACTOR = 1.2
# Hệ số số set = clamp((set hiệu quả / 4) ** 0,25, 0,7, 1,2): 4 set ứng với mốc `base_recovery_hours`.
REFERENCE_EFFECTIVE_SETS = 4.0
SET_FACTOR_EXPONENT = 0.25
SET_FACTOR_MIN = 0.7
SET_FACTOR_MAX = 1.2
# Nhóm cơ chưa có lịch sử, hoặc nghỉ từ 28 ngày trở lên, thì coi là chưa quen bài và nhân 1,5.
NOVEL_GAP_DAYS = 28
NOVEL_FACTOR = 1.5
# Chặn hệ số tổng m.
MULTIPLIER_MIN = 0.25
MULTIPLIER_MAX = 2.0
# fatigue_score = min(100, 50 × m): điểm 50 ứng đúng `base_recovery_hours` (m = 1).
FATIGUE_SCORE_AT_BASE = 50.0
