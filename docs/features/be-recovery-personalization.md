---
module: be-recovery-personalization
branch: feat/add-recovery-personal-factor-backend
commit_scope: recovery
owner: phuc
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: học hệ số phục hồi cá nhân từ nhãn hiệu suất (backend + DB)

> Tiếp nối [`be-recovery-base-v2.md`](be-recovery-base-v2.md) (view nhãn `training.v_recovery_performance_observations`). Phía AI: [`ai-recovery-personalization.md`](ai-recovery-personalization.md). Tham số và căn cứ: `shared/constants/recovery-provenance.json` mục `personalization`, duyệt ngày 11/12/2026.

## 1. Mục tiêu

Chức năng 2 (Workout Routine), bước 3 "Xử lý dự đoán phục hồi". Bộ nền `heuristic-v2` đúng ở mức nhóm. Module này cho hệ thống tự cá nhân hoá dần: mỗi lần user tập lại một bài, nhãn hiệu suất cho biết model nền đã dự đoán quá dài hay quá ngắn với người đó. Backend gom các nhãn thành hệ số `k` cho từng user × nhóm cơ rồi gửi cho AI service. Ít dữ liệu thì `k` gần 1,0 (theo mức chung); dữ liệu càng nhiều thì `k` càng theo bằng chứng riêng của người đó, theo cách kết hợp mức chung với dữ liệu cá nhân của Hecksteden 2017.

## 2. Phạm vi

Không thêm hay đổi endpoint. `POST /api/v1/workout-sessions/{id}/predict-recovery` và các `GET /api/v1/recovery/*` giữ nguyên request, response, mã lỗi.

- **Migration Alembic `0004_recovery_personal_factor`** (doc 05 §8.1, mỗi `op.execute` một lệnh):
  - cột `training.recovery_predictions.personal_factor numeric(3,2) NULL`, CHECK `personal_factor IS NULL OR personal_factor BETWEEN 0.5 AND 2.0`, kèm `COMMENT ON`. `NULL` (dự đoán cũ) nghĩa là không cá nhân hoá, coi như 1,0;
  - view `training.v_recovery_muscle_evidence` (mục 6 ý 1, 2) và `training.v_recovery_personal_factors` (mục 6 ý 3), kèm `COMMENT ON`;
  - `GRANT SELECT` hai view cho `sw_app_rw`, `sw_readonly` (nếu role tồn tại, như `0002`, `0003`);
  - `downgrade` xoá hai view và cột.
- **Code**:
  - `backend/app/models/training.py`: `RecoveryPrediction.personal_factor` (`Numeric(3, 2, asdecimal=False)`, nullable);
  - `backend/app/crud/recovery.py`: `_SESSION_LOADS_SELECT` lấy thêm `personal_factor` từ `v_recovery_personal_factors` (không có dòng thì `1.00`); `upsert_predictions` ghi `personal_factor` đã gửi cho từng nhóm cơ (cả khi chạy lại);
  - `backend/app/schemas/recovery.py`: `MuscleLoadSchema.personal_factor: float = 1.0`;
  - `backend/app/services/recovery_service.py`: truyền hệ số đã gửi cho crud khi upsert;
  - `backend/tests/integration/test_workout_routine_api.py`: WRT-19 so payload với view tải trừ `personal_factor` (`workout-routine.md` sửa cùng lúc).
- **Tài liệu**: `docs/database/data-dictionary.md` sinh lại; `docs/database/design-overview.md` mục phục hồi nhắc hai view mới.

## 3. Ngoài phạm vi

- Phía AI áp dụng hệ số (`ai-recovery-personalization`).
- Hiển thị hệ số cho người dùng, API đọc hệ số (nhóm chốt: chưa làm đợt này).
- Ngưỡng nhãn theo độ dao động của từng người (`01-literature-review.md`, dòng "Ngưỡng cá nhân").
- Cá nhân hoá theo nhóm cơ phụ (`secondary`).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `be-recovery-base-v2.md` mục 6 ý 3, 4 (nhãn hiệu suất).
- `backend/alembic/versions/0003_recovery_base_v2.py` (mẫu migration, view nhãn).
- `shared/constants/recovery-provenance.json` mục `personalization`.

## 5. Test cases

Test chạy trên PostgreSQL thật đã `alembic upgrade head`, trong transaction rollback (doc 05 §10). Dữ liệu do test tự chèn cho newbie (…08, persona trống).

Quy ước: **SERIES(n, t_last)** = n buổi `completed` của newbie, mỗi buổi 1 set `working` `leg-extension` (nhóm cơ primary duy nhất: `quads`) 100 kg × 5 @ RPE 8, cách nhau đúng 48 giờ, buổi cuối kết thúc lúc `t_last`. Buổi thứ 4 trở đi có nhãn (đủ 3 buổi tham chiếu). **PRED(S, h, k)** = dự đoán `quads` cho buổi S với `recovered_at` = thời điểm kết thúc S + h giờ, `personal_factor = k`.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| BERP-01 | `v_recovery_muscle_evidence`, nhãn `recovered` | SERIES(4, `T`), buổi 4 đổi thành 100 kg × 4 @ 8 (`recovered`, −2,7%). (a) PRED(buổi 3, 60, 1.00); (b) PRED(buổi 3, 60, 1.25) | Đúng 1 dòng (user, `quads`, buổi 4). (a) `ratio = 0.8`, `evidence_log = -0.2231` (làm tròn 4 chữ số). (b) giờ nền = 60 / 1,25 = 48 nên `ratio = 1.0`, `evidence_log = 0` |
| BERP-02 | Nhãn `not_recovered` | Như BERP-01 nhưng buổi 4 là 100 kg × 1 @ 8 (−10,8%), PRED(buổi 3, 40, 1.00) | `ratio = 1.2`, `evidence_log = 0.3646` (= ln 1,44) |
| BERP-03 | Dự đoán phải thuộc buổi gần nhất tập nhóm cơ | SERIES(4, `T`) như BERP-01, chỉ có PRED(buổi 2, 60, 1.00) | Không có dòng nào: buổi 3 tập `quads` nhưng không có dự đoán. Nhãn `uncertain` cũng không tạo dòng |
| BERP-04 | `v_recovery_personal_factors` | (a) SERIES(7, `now() − 1 ngày`), PRED(mỗi buổi, 60, 1.00); (b) như (a) với SERIES(5, …); (c) như (a) với SERIES(7, `now() − 200 ngày`) | (a) `evidence_count = 4`, `personal_factor = 0.91` (= exp(4 × ln 0,8 / 9)). (b) `evidence_count = 2`, `personal_factor = 1.00` (dưới 3 nhãn). (c) Không có dòng (ngoài 180 ngày) |
| BERP-05 | Gửi và lưu hệ số | Dữ liệu BERP-04(a), thêm buổi B (kết thúc `now()`, mỗi bài `leg-extension`, `barbell-bench-press` 1 set 100 kg × 5 @ RPE 6: RPE dưới 7 nên B không tạo nhãn mới). AI giả bắt payload, trả dự đoán cho `quads` và `chest`; gọi `POST …/{B}/predict-recovery` | Payload: `quads.personal_factor == 0.91`, `chest.personal_factor == 1.0`. Qua `db`: `recovery_predictions` của B có `personal_factor` 0.91 (`quads`) và 1.00 (`chest`) |
| BERP-06 | Ràng buộc cột | Chèn dự đoán với `personal_factor = 2.5` | Lỗi CHECK (`IntegrityError`) |
| BERP-07 | Payload khi chưa có dữ liệu | Newbie, một buổi `leg-extension`, gọi predict-recovery | `quads.personal_factor == 1.0` |

## 6. Quyết định đã chốt

1. **Một bằng chứng** = một (user, nhóm cơ primary, buổi có nhãn `recovered` hoặc `not_recovered`) trong `v_recovery_performance_observations`:
   - dự đoán dùng để so là dự đoán mới nhất (mọi `model_version`, `predicted_at` mới nhất) của **buổi gần nhất** trước buổi đang xét có tập nhóm cơ đó (`max(ended_at)` trong `v_session_muscle_load`). Buổi đó không có dự đoán thì bỏ qua, vì cơ đã chịu tải mà model không biết;
   - `predicted_hours = recovered_at − trained_at` của dự đoán; `base_hours = predicted_hours / coalesce(personal_factor, 1)`; `elapsed_hours` = giờ từ buổi được dự đoán tới buổi đang xét; `ratio = elapsed_hours / base_hours`;
   - nhiều bài cùng tập một nhóm cơ trong một buổi thì lấy trung bình `evidence_log`, tính là một bằng chứng.
2. **`evidence_log`** (provenance `personalization.evidence_rule`), `clamp` vào `[0.67, 1.5]`:
   - `recovered` và `ratio < 1`: `ln(clamp(ratio))`, user hồi phục sớm hơn model nền;
   - `not_recovered` và `ratio >= 1`: `ln(clamp(1.2 × ratio))`, user cần lâu hơn; nhãn chỉ cho biết thời gian thật dài hơn `ratio` nên lấy 1,2 lần làm ước lượng;
   - hai trường hợp còn lại khớp model nền: `0`.
3. **Hệ số** cho mỗi user × nhóm cơ: lấy tối đa 20 bằng chứng gần nhất trong 180 ngày (tính tới `now()`), `n` = số bằng chứng. `personal_factor = round(clamp(exp(Σ evidence_log / (5 + n))), 2)` khi `n >= 3`, ngược lại `1.00`. Với `n <= 20` và mỗi `evidence_log` đã chặn, `k` thực tế nằm trong khoảng 0,73–1,38; chặn `[0.67, 1.5]` chỉ để an toàn.
4. **Lưu `personal_factor`** cùng dự đoán để tính lại `base_hours` về sau; dự đoán cũ có `NULL` được coi là 1,0. Không lưu thì bằng chứng sau khi cá nhân hoá sẽ so với giờ đã nhân `k`, tạo vòng phản hồi sai.
5. **Thứ tự triển khai**: PR ai-services (`ai-recovery-personalization`) merge và deploy trước PR này (spec AI mục 6 ý 4).
6. **Không đổi `model_version`**: vẫn `heuristic-v2` (nhóm chốt ngày 11/12/2026).
