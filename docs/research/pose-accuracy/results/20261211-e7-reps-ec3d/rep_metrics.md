# Đánh giá đếm rep (E7)

- Nhãn: `ec3d-test` (`c4_sequences`)

## Tổng hợp theo lần chạy

| pred | n_videos | n_missing | MAE [CI95] | nMAE | OBO [CI95] | exact [CI95] |
| --- | --- | --- | --- | --- | --- | --- |
| ec3d-test-py-v3 | 88 | 0 | 0.5000 [0.3977, 0.6023] | 0.5000 | 1.0000 [1.0000, 1.0000] | 0.5000 [0.3977, 0.6023] |
| ec3d-test-ts-v3 | 88 | 0 | 0.5000 [0.3977, 0.6023] | 0.5000 | 1.0000 [1.0000, 1.0000] | 0.5000 [0.3977, 0.6023] |
| ec3d-test-ts-legacy | 88 | 0 | 0.5000 [0.3977, 0.6023] | 0.5000 | 1.0000 [1.0000, 1.0000] | 0.5000 [0.3977, 0.6023] |

## Theo lớp

| pred | class | n_videos | MAE | nMAE | OBO | exact |
| --- | --- | --- | --- | --- | --- | --- |
| ec3d-test-py-v3 | barbell-back-squat | 31 | 0.4839 | 0.4839 | 1.0000 | 0.5161 |
| ec3d-test-py-v3 | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-py-v3 | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
| ec3d-test-ts-v3 | barbell-back-squat | 31 | 0.4839 | 0.4839 | 1.0000 | 0.5161 |
| ec3d-test-ts-v3 | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-ts-v3 | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
| ec3d-test-ts-legacy | barbell-back-squat | 31 | 0.4839 | 0.4839 | 1.0000 | 0.5161 |
| ec3d-test-ts-legacy | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-ts-legacy | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
