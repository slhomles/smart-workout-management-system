# Bảng đề xuất hiệu chỉnh ngưỡng (E6)

- **Run ID:** `20261212-e6-calibrate-after`
- **Model sai số (C7):** `blazepose-full@0.10.30+5134a3aad27a`
- **SHA-256 `pose-rules.json`:** `cbb16eeef529a8f1403a6aeb39c48f69842e03535f6de6257be8687fd3c4c95f`

| Bài tập | Item | Phép đo | Field | Hiện tại | Độ thật đề xuất | Độ đo ánh xạ | Margin | ROM (p10/p50/p90) | AUC [CI 95%] | Mức | Ghi chú |
|---|---|---|---|---:|---:|---:|---:|---|---|---|---|
| `barbell-back-squat` | `rep` | `angle:hip-knee-ankle` | `extended_deg` | 162.00 | 165.00 | 162.00 | 13.00 | 66.00 / 116.27 / 170.11 | chưa có số liệu | B | — |
| `barbell-back-squat` | `rep` | `angle:hip-knee-ankle` | `flexed_deg` | 84.00 | 71.00 | 78.00 | 13.00 | 66.00 / 116.27 / 170.11 | chưa có số liệu | B | — |
| `barbell-back-squat` | `rep` | `angle:hip-knee-ankle` | `partial_deg` | 120.00 | 118.00 | 120.00 | 13.00 | 66.00 / 116.27 / 170.11 | chưa có số liệu | B | — |
| `barbell-back-squat` | `SQUAT_BACK_ROUNDING` | `angle:shoulder-hip-knee` | `min_deg` | 40.00 | 91.38 | 90.00 | 11.00 | chưa có số liệu | 0.21 [0.00, 0.32] | A | — |
| `barbell-back-squat` | `SQUAT_SHALLOW_DEPTH` | `angle:hip-knee-ankle` | `partial_deg` | 120.00 | 78.24 | 84.00 | 13.00 | chưa có số liệu | 0.97 [0.94, 1.00] | A | — |
| `barbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 160.00 | 165.00 | 158.00 | 16.00 | 29.38 / 100.34 / 169.84 | chưa có số liệu | B | — |
| `barbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 85.00 | 34.00 | 52.00 | 16.00 | 29.38 / 100.34 / 169.84 | chưa có số liệu | B | — |
| `barbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 125.00 | 100.00 | 105.00 | 16.00 | 29.38 / 100.34 / 169.84 | chưa có số liệu | B | — |
| `barbell-curl` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 150.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-curl` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 60.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-curl` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 100.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-curl` | `CURL_ELBOW_DRIFT` | `angle:hip-shoulder-elbow` | `max_deg` | 30.00 | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | C | unmapped |
| `barbell-curl` | `CURL_BODY_SWING` | `angle:shoulder-hip-knee` | `min_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 155.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 85.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 120.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `barbell-row` | `BB_ROW_BODY_ENGLISH` | `tilt:hip-shoulder:horizontal` | `max_deg` | 60.00 | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | C | unmapped |
| `bulgarian-split-squat` | `rep` | `angle:hip-knee-ankle` | `extended_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `bulgarian-split-squat` | `rep` | `angle:hip-knee-ankle` | `flexed_deg` | 95.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `bulgarian-split-squat` | `rep` | `angle:hip-knee-ankle` | `partial_deg` | 130.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `conventional-deadlift` | `rep` | `angle:shoulder-hip-knee` | `extended_deg` | 165.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `conventional-deadlift` | `rep` | `angle:shoulder-hip-knee` | `flexed_deg` | 100.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `conventional-deadlift` | `rep` | `angle:shoulder-hip-knee` | `partial_deg` | 140.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `conventional-deadlift` | `DEADLIFT_BAR_DRIFT` | `xalign:wrist-ankle` | `max_ratio` | 0.45 | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | C | unmapped |
| `dumbbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 85.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-bench-press` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 125.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 155.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 85.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-row` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 120.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `dumbbell-row` | `DB_ROW_ROUNDED_BACK` | `tilt:hip-shoulder:horizontal` | `max_deg` | 55.00 | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | C | unmapped |
| `goblet-squat` | `rep` | `angle:hip-knee-ankle` | `extended_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `goblet-squat` | `rep` | `angle:hip-knee-ankle` | `flexed_deg` | 90.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `goblet-squat` | `rep` | `angle:hip-knee-ankle` | `partial_deg` | 130.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `goblet-squat` | `GOBLET_TORSO_LEAN` | `tilt:hip-shoulder:vertical` | `max_deg` | 45.00 | 4.43 | chưa có số liệu | chưa có số liệu | chưa có số liệu | 0.53 [0.33, 0.82] | A | unmapped |
| `overhead-press` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `overhead-press` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 80.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `overhead-press` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 120.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `overhead-press` | `OHP_LUMBAR_ARCH` | `angle:shoulder-hip-knee` | `min_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `overhead-press` | `OHP_BAR_FORWARD` | `xalign:wrist-shoulder` | `max_ratio` | 0.40 | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | chưa có số liệu | C | unmapped |
| `plank` | `PLANK_HIP_SAG` | `angle:shoulder-hip-ankle` | `min_deg` | 160.00 | 134.36 | 154.00 | 6.00 | chưa có số liệu | 0.28 [0.07, 0.54] | A | — |
| `plank` | `PLANK_HIP_PIKE` | `tilt:shoulder-hip:horizontal` | `max_deg` | 25.00 | 89.22 | chưa có số liệu | chưa có số liệu | chưa có số liệu | 0.74 [0.61, 0.89] | A | gần đúng: hunch_back ↔ PLANK_HIP_PIKE; unmapped |
| `pull-up` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 155.00 | 161.00 | 155.00 | 16.00 | 31.78 / 109.15 / 166.22 | chưa có số liệu | B | — |
| `pull-up` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 75.00 | 37.00 | 55.00 | 16.00 | 31.78 / 109.15 / 166.22 | chưa có số liệu | B | — |
| `pull-up` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 115.00 | 99.00 | 105.00 | 16.00 | 31.78 / 109.15 / 166.22 | chưa có số liệu | B | — |
| `pull-up` | `PULLUP_KIPPING` | `angle:shoulder-hip-knee` | `min_deg` | 150.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `pull-up` | `PULLUP_PARTIAL_ROM` | `angle:shoulder-elbow-wrist` | `partial_deg` | 115.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `push-up` | `rep` | `angle:shoulder-elbow-wrist` | `extended_deg` | 150.00 | 161.00 | 155.00 | 16.00 | 68.41 / 117.78 / 166.20 | chưa có số liệu | B | — |
| `push-up` | `rep` | `angle:shoulder-elbow-wrist` | `flexed_deg` | 90.00 | 73.00 | 84.00 | 16.00 | 68.41 / 117.78 / 166.20 | chưa có số liệu | B | — |
| `push-up` | `rep` | `angle:shoulder-elbow-wrist` | `partial_deg` | 120.00 | 117.00 | 119.00 | 16.00 | 68.41 / 117.78 / 166.20 | chưa có số liệu | B | — |
| `push-up` | `PUSHUP_HIP_SAG` | `angle:shoulder-hip-ankle` | `min_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 6.00 | chưa có số liệu | chưa có số liệu | B | — |
| `push-up` | `PUSHUP_PARTIAL_ROM` | `angle:shoulder-elbow-wrist` | `partial_deg` | 120.00 | chưa có số liệu | chưa có số liệu | 16.00 | chưa có số liệu | chưa có số liệu | B | — |
| `romanian-deadlift` | `rep` | `angle:shoulder-hip-knee` | `extended_deg` | 165.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `romanian-deadlift` | `rep` | `angle:shoulder-hip-knee` | `flexed_deg` | 105.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `romanian-deadlift` | `rep` | `angle:shoulder-hip-knee` | `partial_deg` | 135.00 | chưa có số liệu | chưa có số liệu | 11.00 | chưa có số liệu | chưa có số liệu | B | — |
| `romanian-deadlift` | `RDL_KNEE_BEND` | `angle:hip-knee-ankle` | `min_deg` | 140.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | — |
| `walking-lunge` | `rep` | `angle:hip-knee-ankle` | `extended_deg` | 160.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | walking-lunge chỉ hiệu chỉnh ngưỡng rep |
| `walking-lunge` | `rep` | `angle:hip-knee-ankle` | `flexed_deg` | 91.00 | 85.57 | 91.00 | 13.00 | chưa có số liệu | 0.89 [0.76, 0.95] | A | walking-lunge chỉ hiệu chỉnh ngưỡng rep |
| `walking-lunge` | `rep` | `angle:hip-knee-ankle` | `partial_deg` | 130.00 | chưa có số liệu | chưa có số liệu | 13.00 | chưa có số liệu | chưa có số liệu | B | walking-lunge chỉ hiệu chỉnh ngưỡng rep |

## Nhãn chưa bao phủ

| Bài EC3D | Nhãn |
|---|---|
| `Lunges` | `knee_passes_toe` |
| `SQUAT` | `feet_too_wide` |
| `SQUAT` | `knees_inward` |
