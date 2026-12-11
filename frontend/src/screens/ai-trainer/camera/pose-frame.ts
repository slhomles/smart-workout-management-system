/**
 * Đổi kết quả của binding MediaPipe sang `PoseFrame` (spec fe-ai-trainer §2.3 "Camera",
 * spec fe-pose-engine-v3 §2.4, §2.7(e)). Toạ độ được đổi sang khung dọc của view (preview `cover`)
 * rồi chuẩn hoá theo kích thước view, kèm chuẩn hoá `z` về cùng thang với `x` sau `toPixelLandmarks`.
 * Đặt trong `camera/` vì phụ thuộc kiểu của binding.
 */
import type { PoseDetectionResultBundle, ViewCoordinator } from 'react-native-mediapipe-posedetection';

import type { PoseFrame } from '@/types/ai-trainer';

import { nextFrameTime, nowMs } from './frame-time';

export type Size = { width: number; height: number };

/**
 * Hệ số chuẩn hoá `z` để sau `toPixelLandmarks` (nhân `z * view.width`), 1 đơn vị `z` có cùng thang pixel
 * với 1 đơn vị `x` gốc kể cả khi preview `cover` cắt hai bên hoặc xoay 90°/270° (spec §2.7(e)).
 */
export function zScaleFor(vc: ViewCoordinator, frameDims: Size, view: Size): number {
  if (!Number.isFinite(view.width) || view.width <= 0) return 1;
  const p0 = vc.convertPoint(frameDims, { x: 0, y: 0 });
  const p1 = vc.convertPoint(frameDims, { x: 1, y: 0 });
  const viewSpanPx = Math.hypot(p1.x - p0.x, p1.y - p0.y);
  const scale = viewSpanPx / view.width;
  return Number.isFinite(scale) && scale > 0 ? scale : 1;
}

export function toPoseFrame(
  bundle: PoseDetectionResultBundle,
  vc: ViewCoordinator,
  view: Size,
  tMs?: number,
): PoseFrame {
  const frameDims = vc.getFrameDims(bundle);
  const raw = bundle.results[0]?.landmarks[0] ?? [];
  const zScale = raw.length > 0 ? zScaleFor(vc, frameDims, view) : 1;
  const landmarks = raw.map((lm) => {
    const p = vc.convertPoint(frameDims, lm);
    return { x: p.x / view.width, y: p.y / view.height, z: lm.z * zScale, visibility: lm.visibility };
  });
  const timestamp = tMs ?? nextFrameTime(null, nowMs(), bundle.inferenceTime);
  return { t_ms: timestamp, landmarks, width: view.width, height: view.height };
}
