# Độ khớp app–worker

- Phía app (`a`): `ec3d-test-ts-v3` · Phía worker (`b`): `ec3d-test-py-v3`

## Tổng hợp

| Chỉ số | Giá trị |
| --- | --- |
| n_sequences | 88 |
| n_compared | 88 |
| n_missing | 0 |
| n_missing_ts | 0 |
| n_missing_py | 0 |
| n_rules_mismatch | 0 |
| rep_count_match_rate | 1.0000 |
| start_offset_diff_mean_ms | 0.0 |
| start_offset_diff_median_ms | 0.0 |
| jaccard_mean | 0.9659 |

## Khác biệt đã biết (hạn chế)

- Worker debounce theo số khung, app debounce theo thời gian (ms).
- Worker reset bộ lọc theo `>` thay vì `>=` như app.
- Worker không ghi mã partial vào `mistake_counts` (chỉ có `rep_events[].is_full_rom = false`); app có ghi.
- `evaluated_frames` của worker là số khung đo được góc (`AnalysisSummary.measured_frames`), không cùng định nghĩa với app.
- `mistake_counts` của worker đếm theo khung (`count_unit = "frames"`), app đếm theo lần (`"issues"`); độ khớp chỉ so tập mã (Jaccard), không so giá trị đếm.

## Theo chuỗi

| sequence_id | exercise_slug | status | missing_side | rep_count_ts | rep_count_py | is_rep_count_match | start_offset_diffs_ms | codes_ts | codes_py | jaccard | is_same_rules |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ec3d:Lunges:Vidit:1:1 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:10 | walking-lunge | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:11 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:12 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:2 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:3 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:4 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:5 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:6 | walking-lunge | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:7 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:8 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:1:9 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:1 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:10 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:2 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:3 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:4 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:5 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:6 | walking-lunge | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:7 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:8 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:4:9 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:1 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:10 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:2 | walking-lunge | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:3 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:4 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:5 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:6 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:7 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:8 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Lunges:Vidit:6:9 | walking-lunge | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:Plank:Vidit:1:2 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:3 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:4 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:5 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:7 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:8 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:1:9 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:1 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:2 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:3 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:4 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:5 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:6 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:7 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:8 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:7:9 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:10 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:2 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:3 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:4 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:5 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:6 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:7 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:8 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:Plank:Vidit:8:9 | plank | ok | — | 0 | 0 | true | — | PLANK_HIP_PIKE; PLANK_HIP_SAG | PLANK_HIP_PIKE; PLANK_HIP_SAG | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:1 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:10 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:2 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:3 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:4 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:5 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:6 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:7 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | SQUAT_BACK_ROUNDING | 0.0000 | true |
| ec3d:SQUAT:Vidit:1:8 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:1:9 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:2:1 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | SQUAT_BACK_ROUNDING | 0.0000 | true |
| ec3d:SQUAT:Vidit:2:2 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:2:3 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:2:4 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:2:5 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:3:1 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:3:2 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:3:3 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:3:4 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:3:5 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:4:1 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:4:2 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:4:3 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:4:4 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:1 | barbell-back-squat | ok | — | 2 | 2 | true | 0; 0 | SQUAT_SHALLOW_DEPTH | — | 0.0000 | true |
| ec3d:SQUAT:Vidit:5:2 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:3 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:4 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:5 | barbell-back-squat | ok | — | 0 | 0 | true | — | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:6 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
| ec3d:SQUAT:Vidit:5:7 | barbell-back-squat | ok | — | 1 | 1 | true | 0 | — | — | 1.0000 | true |
