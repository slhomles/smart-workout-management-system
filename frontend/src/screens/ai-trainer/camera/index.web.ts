/**
 * Bản dự phòng trên web cho điểm vào camera native (`camera/index.ts`).
 * `react-native-vision-camera` và `react-native-mediapipe-posedetection` chỉ chạy trên iOS/Android;
 * file này giữ nguyên chữ ký để `expo export --platform web` đóng gói sạch mà không kéo gói native.
 */
import { memo, useEffect } from 'react';

import type { PoseFrame } from '@/types/ai-trainer';

import type { PoseDelegateKind } from './pose-camera-config';

export type PoseInferenceInfo = { inferenceTime: number; formatLabel: string | null };

export type PoseCameraProps = {
  facing: 'front' | 'back';
  isActive: boolean;
  onPose: (frame: PoseFrame) => void;
  onError: (message: string) => void;
  delegate?: PoseDelegateKind;
  useFormat?: boolean;
  onDetectorError?: (message: string) => void;
  onInference?: (info: PoseInferenceInfo) => void;
};

export type CameraAccessStatus = 'checking' | 'granted' | 'denied';

export type CameraAccess = {
  status: CameraAccessStatus;
  request: () => Promise<void>;
  openSettings: () => void;
};

export const WEB_CAMERA_UNSUPPORTED_MESSAGE = 'Camera AI realtime chỉ hỗ trợ trên ứng dụng điện thoại';

const noopAsync = async (): Promise<void> => undefined;
const noop = (): void => undefined;

export const PoseCamera = memo(function PoseCamera({ onError }: PoseCameraProps): null {
  useEffect(() => {
    onError(WEB_CAMERA_UNSUPPORTED_MESSAGE);
  }, [onError]);
  return null;
});

export function useCameraAccess(): CameraAccess {
  return { status: 'denied', request: noopAsync, openSettings: noop };
}
