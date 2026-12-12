# Bắt lỗi form (E8) và báo nhầm mỗi phút (E11)

- Dự đoán: `ec3d-test-ts-legacy` · Chuỗi C4: `ec3d-test`

| Chỉ số | Giá trị |
| --- | --- |
| n_sequences | 88 |
| n_scored | 68 |
| n_missing | 0 |
| n_extra_predictions | 0 |
| macro_f1 | 0.4897 |

## Chỉ số theo mã lỗi

| act | code | support | tp | fp | fn | precision | recall | f1 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Lunges | partial_rom | 10 | 9 | 1 | 1 | 0.9000 | 0.9000 | 0.9000 |
| Plank | PLANK_HIP_PIKE | 9 | 9 | 16 | 0 | 0.3600 | 1.0000 | 0.5294 |
| Plank | PLANK_HIP_SAG | 9 | 9 | 16 | 0 | 0.3600 | 1.0000 | 0.5294 |
| SQUAT | SQUAT_BACK_ROUNDING | 7 | 0 | 0 | 7 | — | 0.0000 | — |
| SQUAT | SQUAT_SHALLOW_DEPTH | 4 | 0 | 1 | 4 | 0.0000 | 0.0000 | 0.0000 |

## Ma trận nhầm lẫn — Lunges

| expected / predicted | partial_rom | none |
| --- | --- | --- |
| none | 1 | 11 |
| partial_rom | 9 | 1 |

## Ma trận nhầm lẫn — Plank

| expected / predicted | PLANK_HIP_PIKE | PLANK_HIP_SAG | none |
| --- | --- | --- | --- |
| none | 7 | 7 | 0 |
| PLANK_HIP_PIKE | 9 | 9 | 0 |
| PLANK_HIP_SAG | 9 | 9 | 0 |

## Ma trận nhầm lẫn — SQUAT

| expected / predicted | SQUAT_BACK_ROUNDING | SQUAT_SHALLOW_DEPTH | none |
| --- | --- | --- | --- |
| none | 0 | 0 | 10 |
| SQUAT_BACK_ROUNDING | 0 | 1 | 6 |
| SQUAT_SHALLOW_DEPTH | 0 | 0 | 4 |

## Báo nhầm mỗi phút

| scope | n_sequences | alarms | minutes | per_minute |
| --- | --- | --- | --- | --- |
| overall | 29 | 14 | 1.3578 | 10.3110 |
| Lunges | 12 | 0 | 0.7022 | 0.0000 |
| Plank | 7 | 14 | 0.3461 | 40.4494 |
| SQUAT | 10 | 0 | 0.3094 | 0.0000 |

## Chưa bao phủ

| act | label | n_sequences |
| --- | --- | --- |
| Lunges | knee_passes_toe | 10 |
| SQUAT | feet_too_wide | 5 |
| SQUAT | knees_inward | 5 |
