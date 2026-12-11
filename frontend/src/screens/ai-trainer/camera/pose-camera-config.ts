/**
 * Hằng cấu hình camera và model MediaPipe Pose (spec fe-pose-engine-v3 §2.4).
 * Gom chung để `PoseCamera`, cấu hình đo và HUD hiệu năng dùng cùng một nguồn.
 */
import type { FormatFilter } from 'react-native-vision-camera';

export type PoseModelVariant = 'full';
export type PoseDelegateKind = 'cpu' | 'gpu';

export const DEFAULT_POSE_MODEL_VARIANT: PoseModelVariant = 'full';

/** File model đặt ở `assets/models/`. */
export const POSE_MODEL_FILES: Readonly<Record<PoseModelVariant, string>> = {
  full: 'pose_landmarker_full.task',
};

export const POSE_CAMERA_RESOLUTION = { width: 640, height: 480 } as const;
export const POSE_CAMERA_FPS = 30;

export const POSE_CAMERA_FORMAT_FILTERS: FormatFilter[] = [
  { videoResolution: POSE_CAMERA_RESOLUTION },
  { fps: POSE_CAMERA_FPS },
];

export type CameraFormatSummary = {
  videoWidth: number;
  videoHeight: number;
  maxFps: number;
};

/** Tên file model theo biến thể (mặc định `full`). */
export function poseModelFile(variant: PoseModelVariant = DEFAULT_POSE_MODEL_VARIANT): string {
  return POSE_MODEL_FILES[variant];
}

/** Nhãn định dạng camera cho HUD hiệu năng, ví dụ `"640x480@30"`, hoặc `null` nếu không chọn format. */
export function formatCameraLabel(
  format: CameraFormatSummary | undefined,
  targetFps: number = POSE_CAMERA_FPS,
): string | null {
  if (format === undefined) return null;
  const effectiveFps = Math.min(targetFps, Math.round(format.maxFps));
  return `${format.videoWidth}x${format.videoHeight}@${effectiveFps}`;
}
