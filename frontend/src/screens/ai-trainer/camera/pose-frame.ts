/**
 * Đổi kết quả của binding MediaPipe sang `PoseFrame` (spec fe-ai-trainer §2.3 "Camera"). Toạ độ được đổi
 * sang khung dọc của view (preview `cover`) rồi chuẩn hoá theo kích thước view, nên overlay `viewBox` = view
 * là khớp. Đặt trong `camera/` vì phụ thuộc kiểu của binding.
 */
import type { PoseDetectionResultBundle, ViewCoordinator } from 'react-native-mediapipe-posedetection';

import type { PoseFrame } from '@/types/ai-trainer';

export type Size = { width: number; height: number };

export function toPoseFrame(bundle: PoseDetectionResultBundle, vc: ViewCoordinator, view: Size): PoseFrame {
  const frameDims = vc.getFrameDims(bundle);
  const raw = bundle.results[0]?.landmarks[0] ?? [];
  const landmarks = raw.map((lm) => {
    const p = vc.convertPoint(frameDims, lm);
    return { x: p.x / view.width, y: p.y / view.height, z: lm.z, visibility: lm.visibility };
  });
  return { t_ms: Date.now(), landmarks, width: view.width, height: view.height };
}
