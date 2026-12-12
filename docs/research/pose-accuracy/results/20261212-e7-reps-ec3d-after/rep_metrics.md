# Đánh giá đếm rep (E7)

- Nhãn: `ec3d-test` (`c4_sequences`)

## Tổng hợp theo lần chạy

| pred | n_videos | n_missing | MAE [CI95] | nMAE | OBO [CI95] | exact [CI95] |
| --- | --- | --- | --- | --- | --- | --- |
| ec3d-test-py-v3-after | 88 | 0 | 0.5568 [0.4545, 0.6591] | 0.5568 | 1.0000 [1.0000, 1.0000] | 0.4432 [0.3409, 0.5455] |
| ec3d-test-ts-v3-after | 88 | 0 | 0.5568 [0.4545, 0.6591] | 0.5568 | 1.0000 [1.0000, 1.0000] | 0.4432 [0.3409, 0.5455] |
| ec3d-test-ts-legacy-after | 88 | 0 | 0.5568 [0.4545, 0.6591] | 0.5568 | 1.0000 [1.0000, 1.0000] | 0.4432 [0.3409, 0.5455] |

## Theo lớp

| pred | class | n_videos | MAE | nMAE | OBO | exact |
| --- | --- | --- | --- | --- | --- | --- |
| ec3d-test-py-v3-after | barbell-back-squat | 31 | 0.6452 | 0.6452 | 1.0000 | 0.3548 |
| ec3d-test-py-v3-after | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-py-v3-after | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
| ec3d-test-ts-v3-after | barbell-back-squat | 31 | 0.6452 | 0.6452 | 1.0000 | 0.3548 |
| ec3d-test-ts-v3-after | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-ts-v3-after | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
| ec3d-test-ts-legacy-after | barbell-back-squat | 31 | 0.6452 | 0.6452 | 1.0000 | 0.3548 |
| ec3d-test-ts-legacy-after | plank | 25 | 1.0000 | 1.0000 | 1.0000 | 0.0000 |
| ec3d-test-ts-legacy-after | walking-lunge | 32 | 0.1250 | 0.1250 | 1.0000 | 0.8750 |
