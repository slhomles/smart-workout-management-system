---
module: be-recovery-base-v2
branch: feat/add-recovery-base-v2-backend
commit_scope: recovery
owner: phuc
target: backend
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: backend cho bộ tham số nền phục hồi cơ (lịch sử tập, đường cong mũ, nhãn hiệu suất)

> Đi cùng [`ai-recovery-base-v2.md`](ai-recovery-base-v2.md). Căn cứ khoa học: [`docs/research/recovery/`](../research/recovery/README.md), [`shared/constants/recovery-provenance.json`](../../shared/constants/recovery-provenance.json).

## 1. Mục tiêu

Chức năng 2 (Workout Routine). Phía backend và DB của bản nền `heuristic-v2`, gồm ba việc:

1. Gửi cho AI service thời điểm gần nhất user tập từng nhóm cơ (`previous_trained_at`), để AI nhận ra nhóm cơ chưa quen bài.
2. Đổi giờ nền của ngực từ 60 xuống 48 và đổi đường cong phần trăm hồi phục trên Heatmap từ đường thẳng sang hàm mũ bão hoà.
3. Dựng nhãn hiệu suất buổi sau (view `training.v_recovery_performance_observations`): nền dữ liệu để cá nhân hoá ở đợt sau, không bắt người dùng nhập thêm.

## 2. Phạm vi

Không thêm hay đổi endpoint. `POST /api/v1/workout-sessions/{id}/predict-recovery`, `GET /api/v1/recovery/muscle-groups`, `GET /api/v1/recovery/predictions` giữ nguyên request, response, mã lỗi. Thay đổi nằm ở dữ liệu gửi AI và ở view.

- **Migration Alembic `0003_recovery_base_v2`** (doc 05 §8.1, viết tay bằng `op.execute`, mỗi phần tử một lệnh SQL):
  - `UPDATE catalog.muscle_groups SET base_recovery_hours = 48 WHERE code = 'chest'`; sửa `COMMENT ON COLUMN catalog.muscle_groups.base_recovery_hours` theo nghĩa mới;
  - hàm `training.fn_recovery_pct(trained_at, recovered_at, at)`;
  - `CREATE OR REPLACE VIEW training.v_muscle_recovery_status`: giữ nguyên cột và kiểu, chỉ thay biểu thức `recovery_pct` bằng hàm trên;
  - view mới `training.v_recovery_performance_observations` kèm `COMMENT ON`;
  - `GRANT SELECT` view mới cho `sw_app_rw`, `sw_readonly` (nếu role tồn tại, như `0002`);
  - `downgrade` khôi phục đúng định nghĩa view cũ, giờ nền 60 và comment cũ, xoá view và hàm mới.
- **Seed** `database/postgresql/seeds/02_reference.sql`: ngực 48 giờ (DB dựng mới khớp ngay, migration vẫn idempotent).
- **Code**:
  - `backend/app/crud/recovery.py`: `_SESSION_LOADS_SELECT` lấy thêm `previous_trained_at`; `list_session_muscle_loads` nhận thêm `trained_at`;
  - `backend/app/schemas/recovery.py`: `MuscleLoadSchema` thêm `previous_trained_at: AwareDatetime | None = None`;
  - `backend/app/services/recovery_service.py`: truyền `trained_at` cho crud.
  - `backend/tests/integration/test_workout_routine_api.py`: WRT-15 đổi `recovery_pct` theo đường cong mũ (ngực 2 → 5, tay sau 50 → 82; trạng thái giữ nguyên); WRT-19 đổi `base_recovery_hours` ngực 60 → 48 và so payload với view trừ `previous_trained_at`. `workout-routine.md` sửa cùng lúc.
- **Tài liệu**: `docs/database/data-dictionary.md` sinh lại sau khi upgrade; `docs/database/design-overview.md` mục phục hồi nhắc view mới.

## 3. Ngoài phạm vi

- Thuật toán AI (`ai-recovery-base-v2`).
- Thuật toán cá nhân hoá dùng nhãn hiệu suất, API đọc nhãn, ngưỡng theo độ dao động của từng người.
- API báo đau cơ (`muscle_soreness_reports`), fallback khi AI sập (workout-routine Q7).
- Sửa file baseline trong `database/postgresql/schemas/` và `views/` (doc 05 §8.1: đóng băng; thay đổi đi qua migration).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- `docs/research/recovery/01-literature-review.md` mục "Đường cong mũ bão hoà…" và "e1RM hiệu chỉnh RIR…".
- `ai-recovery-base-v2.md` mục 6 ý 3 (nghĩa của `previous_trained_at`).
- `database/postgresql/views/02_training.sql`: `v_set_metrics`, `v_session_muscle_load`, `v_muscle_recovery_status`.
- `backend/alembic/versions/0002_audit_logs.py` (mẫu migration).

## 5. Test cases

Test chạy trên PostgreSQL thật đã `alembic upgrade head`, trong transaction rollback (doc 05 §10). Dữ liệu buổi tập và dự đoán do test tự chèn.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| BERB-01 | `POST /workout-sessions/{id}/predict-recovery` gửi lịch sử | User có buổi A (kết thúc lúc `t − 3 ngày`, tập ngực) và buổi B (kết thúc lúc `t`, tập ngực và đùi trước). AI giả bắt payload | Payload gửi cho B có `previous_trained_at` của ngực bằng thời điểm kết thúc A, của đùi trước là `null`. Buổi của user khác và buổi đã xoá mềm không được tính. Buổi kết thúc sau B không được tính |
| BERB-02 | `training.fn_recovery_pct` | Với `trained_at = T`, `recovered_at = T + 100 giờ`, gọi tại: `T`, `T + 10 giờ`, `T + 40 giờ`, `T + 50 giờ`, `T + 100 giờ`, `T − 1 giờ`; và `recovered_at = NULL` | Lần lượt `0`, `27`, `74`, `82`, `100`, `0`; `NULL` cho `100` |
| BERB-03 | Heatmap dùng đường cong mũ | Chèn dự đoán cho ngực với `trained_at = now() − 40 giờ`, `recovered_at = now() + 60 giờ`; gọi `GET /recovery/muscle-groups` | Ngực có `recovery_pct = 74`, `recovery_status = "recovering"` (bản tuyến tính sẽ là 40 và `fatigued`) |
| BERB-04 | `v_recovery_performance_observations` | User tập cùng một bài 4 buổi cách nhau 2 ngày, mỗi buổi 1 set `working` 100 kg × 5 rep @ RPE 8 (e1RM = 100 × (1 + 7/30) = 123,3), buổi thứ tư 100 kg × 4 rep @ RPE 8 (e1RM 120,0). Thêm 1 set `warmup` 140 kg × 5 và 1 set 140 kg × 5 @ RPE 6 ở buổi thứ tư | Buổi thứ tư: `e1rm_kg = 120.0`, `ref_e1rm_kg = 123.3`, `ref_session_count = 3`, `change_pct = -2.7`, `recovery_label = "recovered"`. Buổi thứ hai có `ref_session_count = 1`, `change_pct` và `recovery_label` là `NULL`. Set `warmup`, set RPE 6 không ảnh hưởng `e1rm_kg` |
| BERB-05 | Ngưỡng nhãn theo hồ sơ | Như BERB-04 nhưng buổi thứ tư 100 kg × 3 rep @ RPE 8 (e1RM 116,7, đổi −5,4%). (a) User có `experience_level` rank 2, sinh năm 1995; (b) rank 1 (người mới); (c) đổi buổi thứ tư thành 100 kg × 1 rep @ RPE 8 (e1RM 110,0, đổi −10,8%) | (a) `recovered_threshold_pct = -5.0`, `recovery_label = "uncertain"`. (b) `-8.0`, `"recovered"`. (c) `"not_recovered"` |
| BERB-06 | Dự đoán tại thời điểm buổi sau | Như BERB-04, chèn dự đoán của buổi thứ ba cho nhóm cơ primary của bài với `recovered_at` = trained_at buổi ba + 100 giờ | Buổi thứ tư có `predicted_recovery_pct = training.fn_recovery_pct(...)` tại trained_at buổi bốn (cách 48 giờ, x = 0,48 → `80`), `prediction_model_version` bằng phiên bản đã chèn |
| BERB-07 | Giờ nền ngực | Sau `alembic upgrade head` | `SELECT base_recovery_hours FROM catalog.muscle_groups WHERE code = 'chest'` trả `48` |

## 6. Quyết định đã chốt

1. **`previous_trained_at`** = `max(ended_at)` trong `training.v_session_muscle_load` của cùng user và nhóm cơ, khác buổi đang dự đoán, `ended_at < trained_at` của buổi đang dự đoán. View đã loại buổi xoá mềm và hiệp khởi động. Buổi `abandoned` có hiệp hoàn thành vẫn tính, vì cơ đã chịu tải.
2. **Đường cong** (provenance `recovery_curve`): `recovery_pct = min(100, round(100 × (1 − e^(−3x)) / (1 − e^(−3))))`, `x = (at − trained_at) / (recovered_at − trained_at)`. `recovered_at` NULL hoặc đã qua thì 100; `at <= trained_at` thì 0. Hàm trả `numeric` để view giữ đúng kiểu cột cũ (`CREATE OR REPLACE VIEW` không cho đổi kiểu). Ngưỡng trạng thái giữ nguyên (`< 50` fatigued, `< 100` recovering), nên một nhóm cơ rời trạng thái `fatigued` sau khoảng 21% thời gian hồi phục.
3. **Nhãn hiệu suất** (provenance `performance_label`):
   - set đủ điều kiện: buổi `completed`, chưa xoá; set đã hoàn thành, `set_type` ∈ {`working`, `failure`}, `reps >= 1`, `weight_kg > 0`, `rpe >= 7`, `reps + (10 − rpe) <= 10`;
   - `e1RM = weight_kg × (1 + (reps + 10 − rpe) / 30)`; 1 rep ở RPE 10 thì `e1RM = weight_kg`. Công thức khác `v_set_metrics.est_1rm_kg` (Epley không hiệu chỉnh RIR) có chủ đích: so sánh hai buổi cần quy về cùng mức gắng sức. Tên cột khác (`e1rm_kg`) để không nhầm;
   - mỗi (user, bài, buổi) lấy e1RM lớn nhất;
   - mốc so sánh: trung vị e1RM của tối đa 5 buổi gần nhất cùng bài trong 28 ngày trước; cần ít nhất 3 buổi, không đủ thì `change_pct` và `recovery_label` là `NULL`;
   - `recovered_threshold_pct = -8.0` khi trình độ rank 1 hoặc tuổi từ 65 tại buổi tập, ngược lại `-5.0`;
   - `recovery_label`: `recovered` khi `change_pct >= recovered_threshold_pct`; `not_recovered` khi `change_pct <= -10`; còn lại `uncertain`;
   - `predicted_recovery_pct`: với mỗi nhóm cơ primary của bài, lấy dự đoán mới nhất (mọi `model_version`) của buổi trước đó, tính % hồi phục tại thời điểm buổi này; lấy nhóm cơ thấp nhất. `NULL` khi không có dự đoán.
4. **Chỉ có dòng khi bài đã có buổi trước** (cùng user). Cột: `user_id`, `exercise_id`, `session_id`, `trained_at`, `prev_session_id`, `prev_trained_at`, `hours_since_prev`, `e1rm_kg`, `ref_e1rm_kg`, `ref_session_count`, `change_pct`, `recovered_threshold_pct`, `recovery_label`, `predicted_recovery_pct`, `prediction_model_version`. Luôn lọc theo `user_id` khi truy vấn.
5. **Không đổi response API**: `recovery_pct` vẫn là số nguyên 0–100; frontend không cần sửa.
