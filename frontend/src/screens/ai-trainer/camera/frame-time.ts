/**
 * Tính mốc thời gian khung hình (`t_ms`) theo đồng hồ đơn điệu trừ thời gian suy luận
 * (spec fe-pose-engine-v3 §2.4). Ép tăng nghiêm ngặt để bộ lọc/đếm rep không bao giờ nhận Δt ≤ 0.
 */

/** Đồng hồ đơn điệu theo ms (`performance.now()`), dự phòng `Date.now()` nếu môi trường thiếu. */
export function nowMs(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}

/**
 * Mốc thời gian khung tiếp theo: `now - inferenceTime`, ép tăng nghiêm ngặt (`> prev`).
 * Giá trị không hữu hạn hoặc `inferenceTime <= 0` được chuẩn về 0 để không sinh NaN hay âm.
 */
export function nextFrameTime(prev: number | null, now: number, inferenceTime: number): number {
  const safeNow = Number.isFinite(now) ? now : 0;
  const safeInference = Number.isFinite(inferenceTime) && inferenceTime > 0 ? inferenceTime : 0;
  const candidate = Math.max(0, safeNow - safeInference);
  if (prev === null) return candidate;
  return candidate > prev ? candidate : prev + 1;
}
