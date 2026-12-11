---
module: ai-recovery-base-v2
branch: feat/add-recovery-heuristic-v2
commit_scope: ai-recovery
owner: phuc
target: ai-services
gates: spec, protected, clean, pytest, tc, coverage, ruff, mypy
coverage_min: 70
allow_core_changes: no
allow_new_dependencies: no
---

# Module: bộ tham số nền `heuristic-v2` cho dự đoán phục hồi cơ (ai-services)

> Spec này thay phần thuật toán (mục 6 ý 5, 6) và các giá trị mong đợi theo `heuristic-v1` của [`ai-recovery-predict.md`](ai-recovery-predict.md). Các quy tắc khác của spec cũ (route, validate, lỗi, log, sổ đăng ký model) giữ nguyên.
> Căn cứ khoa học của từng tham số: [`docs/research/recovery/`](../research/recovery/README.md) và [`shared/constants/recovery-provenance.json`](../../shared/constants/recovery-provenance.json).

## 1. Mục tiêu

Chức năng 2 (Workout Routine), bước 3 "Xử lý dự đoán phục hồi". `heuristic-v1` dùng hằng số tự chọn (Q1 của spec cũ). Bản `heuristic-v2` thay công thức bằng bộ tham số có nguồn tài liệu, được nhóm duyệt ngày 11/12/2026:

- mức gần thất bại (RPE) là yếu tố chính, tác động dạng lồi;
- số set ảnh hưởng theo kiểu lợi ích giảm dần;
- set dài tới thất bại và nhóm cơ chưa quen bài kéo dài thời gian hồi phục;
- bỏ phần cộng theo số kg tuyệt đối;
- tuổi, giới, kinh nghiệm giữ hệ số 1,0 (tài liệu không cho độ lớn định lượng).

Đây là bản nền cho mọi người dùng. Cá nhân hoá theo dữ liệu từng người làm ở đợt sau, dựa trên nhãn hiệu suất của [`be-recovery-base-v2.md`](be-recovery-base-v2.md).

## 2. Phạm vi

| Method | Path | Mô tả | Quyền |
|---|---|---|---|
| POST | `/recovery/predict` | Như spec cũ; tính theo `heuristic-v2`, nhận thêm field tuỳ chọn `muscle_loads[].previous_trained_at` (06 §2.3) | Không xác thực (API nội bộ) |

- Tạo `ai-services/app/recovery/params.py`: mọi hằng số của thuật toán, tên trùng khoá `params` trong `recovery-provenance.json`.
- Sửa:
  - `ai-services/app/recovery/heuristic.py`: `MODEL_VERSION = "heuristic-v2"`, công thức mục 6 ý 1;
  - `ai-services/app/recovery/schemas.py`: field `previous_trained_at`, `MAX_RECOVERY_HOURS = 336`;
  - `ai-services/app/contracts.py`: thêm `previous_trained_at: AwareDatetime | None = None` vào `MuscleLoad` (thêm field tuỳ chọn, không phá hợp đồng, doc 05 §1.2);
  - test có sẵn của module `ai-recovery-predict` mà giá trị mong đợi phụ thuộc công thức.
- DB: không dùng (06 §1).

## 3. Ngoài phạm vi

- Phía backend gửi `previous_trained_at`, đổi `base_recovery_hours`, đường cong % hồi phục: module `be-recovery-base-v2`.
- Cá nhân hoá theo từng người dùng, model PyTorch.
- Hệ số theo tuổi, giới, kinh nghiệm: không đưa vào hợp đồng vì đều bằng 1,0 (mục 6 ý 4).

## 4. Tài liệu bắt buộc đọc (ngoài bảng CLAUDE.md §2)

- [`docs/research/recovery/README.md`](../research/recovery/README.md), [`01-literature-review.md`](../research/recovery/01-literature-review.md) mục "Mức gần thất bại…" và "Bảng quyết định".
- `shared/constants/recovery-provenance.json`.
- `ai-recovery-predict.md` (toàn bộ): route, validate, lỗi, log, registry.
- `docs/architecture/06-ai-contracts.md` §2.3.

## 5. Test cases

Quy ước như spec cũ (`T0`, `BODY`, OK-BODY, ERR). Thêm:
- **`L2(id, eff, rpe, base, reps=40, prev="T0-7d")`** = `{"muscle_group_id": id, "direct_sets": 4, "effective_sets": eff, "total_reps": reps, "weighted_volume_kg": 2000.0, "avg_rpe": rpe, "base_recovery_hours": base, "previous_trained_at": prev}`, với `"T0-7d"` = `"2026-11-20T01:00:00Z"`; `prev = null` nghĩa là chưa có lịch sử.

| ID | Đối tượng | Tình huống | Kết quả mong đợi |
|---|---|---|---|
| AIRB-01 | `POST /recovery/predict` (ví dụ hợp đồng) | (a) `DOC` thêm `"previous_trained_at": "2026-11-20T01:00:00Z"` vào phần tử tải. (b) `DOC` nguyên bản (không có field, tức chưa có lịch sử) | `200`, `model_version == "heuristic-v2"`. (a) `fatigue_score == 35.2`, `recovered_at == "2026-11-29T03:41:17Z"`. (b) `52.8`, `"2026-11-30T05:01:55Z"` (nhân 1,5 vì chưa quen). Thoả OK-BODY |
| AIRB-02 | Hệ số RPE | Mỗi ca 1 phần tử: (a) `L2(13, 4.0, 6.0, 60)`; (b) `L2(13, 4.0, 9.0, 60)`; (c) `L2(13, 4.0, null, 60)`; (d) `L2(13, 4.0, 10.0, 72, reps=32)` | (a) `20.0`, `"2026-11-28T01:00:00Z"`. (b) `45.0`, `"2026-11-29T07:00:00Z"`. (c) `32.5`, `"2026-11-28T16:00:00Z"` (RPE mặc định 8). (d) `50.0`, `"2026-11-30T01:00:00Z"` (m = 1, đúng mốc nền) |
| AIRB-03 | Set dài tới thất bại | (a) `L2(13, 4.0, 10.0, 48, reps=40)` (10 rep/set); (b) `L2(13, 4.0, 10.0, 48, reps=36)` (9 rep/set); (c) như (a) nhưng `avg_rpe = 9.0` | (a) `60.0`, `"2026-11-29T10:36:00Z"`. (b) `50.0`, `"2026-11-29T01:00:00Z"`. (c) `45.0`, `"2026-11-28T20:12:00Z"` (RPE dưới 9,5 thì không nhân) |
| AIRB-04 | Nhóm cơ chưa quen bài | `L2(13, 4.0, 10.0, 72, reps=32, prev=…)` với `prev` = (a) `"2026-10-31T01:00:00Z"` (27 ngày); (b) `"2026-10-30T01:00:00Z"` (đúng 28 ngày); (c) `null` | (a) `50.0`, `"2026-11-30T01:00:00Z"`. (b) và (c) `75.0`, `"2026-12-01T13:00:00Z"` |
| AIRB-05 | Chặn trần | `L2(13, 64.0, 10.0, 72, prev=null)` | `100.0`, `"2026-12-03T01:00:00Z"` (m chặn ở 2,0) |
| AIRB-06 | Validate `previous_trained_at` | Header `X-Request-ID: req_airb0006`. (a) `previous_trained_at` muộn hơn `trained_at`; (b) `previous_trained_at = "2026-11-20T01:00:00"` (không múi giờ); (c) `previous_trained_at = "abc"` | Mọi ca `422`, `validation_error`, thoả ERR. `details[].field` chứa: (a) `muscle_loads`; (b), (c) `muscle_loads.0.previous_trained_at` |
| AIRB-07 | `predict_recovery` (unit, tính chất) | Lưới: `effective_sets` ∈ {0, 0.5, 3, 8, 12, 40}, `avg_rpe` ∈ {null, 1.0, 6.5, 8.0, 9.5, 10.0}, `base_recovery_hours` ∈ {12, 60, 168}, `total_reps` ∈ {0, 40}, `previous_trained_at` ∈ {null, T0−7 ngày} | Với mọi tổ hợp: (1) `0 <= fatigue_score <= 100`, 1 chữ số thập phân; (2) `T0 + 0,25 × base giờ <= recovered_at <= T0 + 2 × base giờ`; (3) `recovered_at` theo UTC. Giữ nguyên field khác: (4) tăng `effective_sets` hoặc `avg_rpe` thì `fatigue_score` không giảm; (5) `previous_trained_at = null` cho `fatigue_score` không nhỏ hơn khi có lịch sử 7 ngày; (6) `weighted_volume_kg` 0 và 100000 cho cùng kết quả |
| AIRB-08 | Sổ đăng ký model và `GET /health` | Như AIRP-11 | `registry.versions() == {"recovery": "heuristic-v2"}`; `GET /health` trả `models == {"recovery": "heuristic-v2"}` |
| AIRB-09 | Khớp provenance | Đọc `shared/constants/recovery-provenance.json` (đường dẫn tính từ gốc repo) | (a) `model_version` của file bằng `MODEL_VERSION`. (b) Mỗi khoá trong `params` là một hằng số cùng tên trong `app.recovery.params`, giá trị bằng nhau (so `RPE_FACTOR_POINTS` theo từng cặp). (c) Mọi `ref_id` được dùng có trong `references`. (d) Mọi `evidence_level` thuộc {`A`, `B`, `C`}; mục mức C có `note` hoặc không có tài liệu |
| AIRB-10 | Khớp hợp đồng 06 §2.3 | Như AIRP-13(a) | `set(MuscleLoadRequest.model_fields) == set(MuscleLoad.model_fields)`, cả hai có `previous_trained_at` |

Các test AIRP-01, 02, 03, 04, 06, 08(b), 10, 11, 12 của spec cũ giữ ID nhưng đổi giá trị mong đợi sang `heuristic-v2` (tính bằng công thức mục 6 ý 1). AIRP-03(d), (e) đổi ý nghĩa: `direct_sets`, `total_reps` giờ có tác động qua hệ số set dài.

## 6. Quyết định đã chốt

1. **Công thức `heuristic-v2`.** Mỗi phần tử tải tính độc lập, hằng số ở `params.py`:
   1. `rpe = avg_rpe` nếu khác `null`, ngược lại `DEFAULT_RPE = 8.0`.
   2. `f_rpe`: bằng 0,4 khi `rpe <= 7`; nội suy tuyến tính qua `RPE_FACTOR_POINTS = ((7.0, 0.4), (9.0, 0.9), (10.0, 1.0))`.
   3. `f_reps = LONG_SET_FACTOR (1.2)` khi `rpe >= LONG_SET_MIN_RPE (9.5)`, `direct_sets > 0` và `total_reps / direct_sets >= LONG_SET_MIN_REPS_PER_SET (10)`; ngược lại 1,0.
   4. `f_sets = clamp((effective_sets / REFERENCE_EFFECTIVE_SETS) ** SET_FACTOR_EXPONENT, SET_FACTOR_MIN, SET_FACTOR_MAX)` = `clamp((eff / 4) ** 0.25, 0.7, 1.2)`.
   5. `f_novel = NOVEL_FACTOR (1.5)` khi `previous_trained_at` là `null` hoặc `trained_at − previous_trained_at >= NOVEL_GAP_DAYS (28)` ngày; ngược lại 1,0.
   6. `m = clamp(f_rpe × f_reps × f_sets × f_novel, MULTIPLIER_MIN (0.25), MULTIPLIER_MAX (2.0))`.
   7. `fatigue_score = round(min(100, FATIGUE_SCORE_AT_BASE × m), 1)`, với `FATIGUE_SCORE_AT_BASE = 50`.
   8. `recovery_hours = base_recovery_hours × fatigue_score / 50`, dùng điểm **đã làm tròn** để `recovered_at` khớp điểm trả về. Phần lẻ của số giây luôn là bội của 0,2 nên làm tròn tới giây không rơi vào ca .5.
   9. `recovered_at = trained_at (UTC) + round(recovery_hours × 3600) giây`.
2. **`base_recovery_hours` đổi nghĩa**: số giờ tới khi hồi phục hoàn toàn sau buổi gần thất bại, khoảng 4 set, 6–10 rep mỗi set, người đã quen bài (m = 1). Hệ quả: buổi RPE 8 thông thường chỉ được tính khoảng 0,65 lần mốc nền.
3. **`previous_trained_at`**: lần gần nhất **trước** buổi này user tập nhóm cơ đó (backend lấy từ `v_session_muscle_load`). `null` hoặc vắng mặt nghĩa là chưa có lịch sử. Phải có múi giờ và không muộn hơn `trained_at`; vi phạm thì `422`, field `muscle_loads` (so với `trained_at`, kiểm trong `field_validator("muscle_loads")` qua `info.data`).
4. **Hồ sơ người dùng không vào hợp đồng.** Tài liệu cho hệ số 1,0 với tuổi, giới, kinh nghiệm (`recovery-provenance.json` mục `profile_factors`). Gửi field không dùng là thừa (YAGNI). Hồ sơ chỉ dùng ở ngưỡng nhãn hiệu suất phía DB.
5. **`weighted_volume_kg`** vẫn là field bắt buộc của hợp đồng nhưng không dùng khi tính (provenance `removed_params`).
6. **Giới hạn thời gian**: `MAX_RECOVERY_HOURS = 168 × 2 = 336`, dùng trong kiểm tra tràn `trained_at`.
7. **Không giữ code `heuristic-v1`**: lịch sử dự đoán v1 nằm trong `training.recovery_predictions` (khoá có `model_version`), code cũ nằm trong lịch sử git. So sánh hai phiên bản làm bằng dữ liệu đã lưu, không cần chạy lại v1.
8. **Thứ tự triển khai**: backend gửi `previous_trained_at` trước (v1 bỏ qua field thừa), rồi mới triển khai `heuristic-v2`. Nếu làm ngược, mọi nhóm cơ sẽ bị coi là chưa quen (nhân 1,5) cho tới khi backend cập nhật.

**Trả lời câu hỏi mở của `ai-recovery-predict`:**
- **Q1**: thay bằng bộ tham số có nguồn ở mục 6 ý 1, đổi `model_version` thành `heuristic-v2`.
- **Q2**: ví dụ 06 §2.3 đã sửa theo `heuristic-v2`.
- **Q5**: hợp đồng mở rộng `previous_trained_at` (lịch sử tập theo nhóm cơ). Đau cơ tự báo (`muscle_soreness_reports`) không dùng trong đợt này: nhóm chọn tín hiệu hiệu suất buổi sau, không bắt người dùng nhập thêm.
