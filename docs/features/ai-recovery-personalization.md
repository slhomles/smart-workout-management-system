---
module: ai-recovery-personalization
branch: feat/add-recovery-personal-factor-ai
commit_scope: ai-recovery
owner: phuc
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: hệ số cá nhân `personal_factor` trong dự đoán phục hồi (ai-services)

> Mở rộng [`ai-recovery-base-v2.md`](ai-recovery-base-v2.md): công thức nền giữ nguyên, thêm một hệ số theo từng người do backend tính. Cách tính hệ số nằm ở [`be-recovery-personalization.md`](be-recovery-personalization.md); căn cứ ở `shared/constants/recovery-provenance.json` mục `personalization`.

## 1. Mục tiêu

Chức năng 2 (Workout Routine), bước 3 "Xử lý dự đoán phục hồi". Bộ nền `heuristic-v2` đúng ở mức nhóm, nhưng thời gian hồi phục khác nhau nhiều giữa từng người (`docs/research/recovery/README.md` mục 1). Backend học hệ số `k` cho từng user × nhóm cơ từ nhãn hiệu suất buổi sau. AI service nhân số giờ hồi phục với `k`. AI service vẫn không đọc DB và không biết user (06 §1): chỉ nhận một con số.

## 2. Phạm vi

| Method | Path | Mô tả | Quyền |
|---|---|---|---|
| POST | `/recovery/predict` | Như `ai-recovery-base-v2`; nhận thêm field tuỳ chọn `muscle_loads[].personal_factor` (06 §2.3) | Không xác thực (API nội bộ) |

- Sửa:
  - `ai-services/app/recovery/schemas.py`: field `personal_factor`; `MAX_RECOVERY_HOURS = 672`;
  - `ai-services/app/contracts.py`: thêm `personal_factor: float = 1.0` vào `MuscleLoad` (field tuỳ chọn, không phá hợp đồng, doc 05 §1.2);
  - `ai-services/app/recovery/heuristic.py`: `recovery_hours = base_recovery_hours × fatigue_score / 50 × personal_factor`;
  - test có sẵn liên quan tới tập field của hợp đồng.
- DB: không dùng (06 §1).

## 3. Ngoài phạm vi

- Cách tính `personal_factor` (backend, `be-recovery-personalization`).
- Đổi `model_version`: giữ `heuristic-v2` (mục 6 ý 3).
- Hiển thị hệ số cho người dùng.

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `ai-recovery-base-v2.md` (toàn bộ), `ai-recovery-predict.md` (route, validate, lỗi, log).
- `docs/architecture/06-ai-contracts.md` §2.3.
- `shared/constants/recovery-provenance.json` mục `personalization`.

## 5. Test cases

Quy ước như `ai-recovery-base-v2` §5 (`T0`, `BODY`, `L2`, OK-BODY, ERR). Thêm `L2k(…, k)` = `L2(…)` kèm `"personal_factor": k`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIRZ-01 | Không đổi khi `k = 1` | (a) `DOC` có `previous_trained_at` 7 ngày, không có `personal_factor`; (b) như (a) với `personal_factor = 1.0` | Cả hai `200`, `heuristic-v2`, `35.2`, `"2026-11-29T03:41:17Z"` (giống AIRB-01(a)) |
| AIRZ-02 | Nhân số giờ, giữ điểm mệt | (a) `L2k(13, 4.0, 8.0, 60, k=0.91)`; (b) `DOC` có lịch sử 7 ngày, `personal_factor = 1.5`; (c) `L2k(13, 4.0, 8.0, 60, k=0.5)` | (a) `32.5`, `"2026-11-28T12:29:24Z"` (39 × 0,91 = 35,49 giờ). (b) `35.2`, `"2026-11-30T05:01:55Z"` (50,688 × 1,5 giờ). (c) `32.5`, `"2026-11-27T20:30:00Z"` |
| AIRZ-03 | Trần thời gian | `L2k(13, 64.0, 10.0, 168, prev=null, k=2.0)` | `100.0`, `"2026-12-25T01:00:00Z"` (336 × 2 = 672 giờ) |
| AIRZ-04 | Validate | Header `X-Request-ID: req_airz0004`. `personal_factor` = (a) `0.49`; (b) `2.01`; (c) `null`; (d) `"abc"`; (e) `NaN` (JSON thô) | Mọi ca `422`, `validation_error`, thoả ERR, `details[].field` chứa `muscle_loads.0.personal_factor` |
| AIRZ-05 | Tính chất (unit) | Lưới AIRB-07 × `personal_factor` ∈ {0.5, 1.0, 2.0} | (1) `fatigue_score` không phụ thuộc `personal_factor`; (2) số giây từ `T0` tới `recovered_at` của `k` bằng `round(k × số giờ của k = 1 × 3600)` (sai lệch ≤ 1 giây); (3) `recovered_at` không giảm khi `k` tăng |
| AIRZ-06 | Khớp hợp đồng | Như AIRB-10 | `set(MuscleLoadRequest.model_fields) == set(MuscleLoad.model_fields)`, cả hai có `personal_factor`, không bắt buộc, mặc định `1.0` |
| AIRZ-07 | Tràn thời gian | `trained_at = "9999-12-10T00:00:00Z"`, `DOC` (cộng 336 giờ vẫn hợp lệ, cộng 672 giờ thì tràn) | `422`, field `trained_at` (`MAX_RECOVERY_HOURS = 672`) |

## 6. Quyết định đã chốt

1. **Công thức**: các bước 1–7 của `ai-recovery-base-v2` §6 ý 1 giữ nguyên. Bước 8 đổi thành `recovery_hours = base_recovery_hours × fatigue_score / 50 × personal_factor`. `fatigue_score` mô tả mức tải của buổi, như nhau với mọi người; `personal_factor` mô tả tốc độ hồi phục của từng người. Bước 9 giữ nguyên (`round` tới giây). Với `k` có 2 chữ số thập phân, số giây có dạng `base × điểm × k × 72`, phần lẻ là bội của 9/125 nên không rơi vào ca .5.
2. **`personal_factor`**: số thực hữu hạn trong `[0.5, 2.0]`, mặc định `1.0` khi vắng mặt, không nhận `null`. Khoảng hợp đồng rộng hơn khoảng backend đang dùng (`[0.67, 1.5]`) để đổi tham số cá nhân hoá không phải sửa hợp đồng.
3. **`model_version` giữ `heuristic-v2`** (nhóm chốt ngày 11/12/2026): `k = 1` cho kết quả giống hệt, và backend lưu `k` vào `training.recovery_predictions.personal_factor`, nên vẫn tách được dự đoán có và không cá nhân hoá.
4. **Thứ tự triển khai**: AI trước, backend sau. AI hiện tại bỏ qua field lạ; nếu backend gửi và lưu `k` khi AI chưa áp dụng thì giá trị lưu sai, làm hỏng phép tính tỷ lệ `r` về sau.
5. `MAX_RECOVERY_HOURS = 168 × 2 × 2 = 672`.
