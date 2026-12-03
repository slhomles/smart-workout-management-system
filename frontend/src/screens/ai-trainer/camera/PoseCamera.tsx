/**
 * Camera phủ toàn màn chạy MediaPipe Pose Landmarker trên frame processor (spec fe-ai-trainer §2.3 "Camera",
 * §6 ý 5, ý 12). Kết quả về luồng JS qua sự kiện của binding, đổi sang `PoseFrame` bằng `toPoseFrame`.
 * Không lật gương ở đây: `skeletonSegments` tự lật khi `facing === 'front'`. Không log landmark hay ảnh.
 */
import { useCallback, useRef } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import {
  Delegate,
  RunningMode,
  usePoseDetection,
  type PoseDetectionResultBundle,
  type ViewCoordinator,
} from 'react-native-mediapipe-posedetection';
import { Camera, useCameraDevice } from 'react-native-vision-camera';

import type { PoseFrame } from '@/types/ai-trainer';

import { toPoseFrame, type Size } from './pose-frame';

/** File model đặt ở `assets/models/` (xem README cùng thư mục). */
const POSE_MODEL_FILE = 'pose_landmarker_full.task';

// CPU thay cho GPU: trên máy thật (Samsung Exynos, Android 17) GPU delegate làm `createDetector` ném
// `ExceptionInInitializerError` và không có khung nào. CPU là mặc định của binding, chạy được trên mọi máy.
const DETECTION_OPTIONS = { numPoses: 1, delegate: Delegate.CPU, mirrorMode: 'no-mirror' } as const;

export type PoseCameraProps = {
  facing: 'front' | 'back';
  isActive: boolean;
  onPose: (frame: PoseFrame) => void;
  onError: (message: string) => void;
};

export function PoseCamera({ facing, isActive, onPose, onError }: PoseCameraProps) {
  const device = useCameraDevice(facing);
  const viewRef = useRef<Size>({ width: 1, height: 1 });
  const onResults = useCallback(
    (bundle: PoseDetectionResultBundle, vc: ViewCoordinator) => onPose(toPoseFrame(bundle, vc, viewRef.current)),
    [onPose],
  );
  const onDetectionError = useCallback((error: { message: string }) => onError(error.message), [onError]);
  const solution = usePoseDetection(
    { onResults, onError: onDetectionError },
    RunningMode.LIVE_STREAM,
    POSE_MODEL_FILE,
    DETECTION_OPTIONS,
  );
  const { cameraViewLayoutChangeHandler } = solution;
  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      viewRef.current = { width: width || 1, height: height || 1 };
      cameraViewLayoutChangeHandler(event);
    },
    [cameraViewLayoutChangeHandler],
  );

  if (device === undefined) return null;
  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={isActive}
      pixelFormat="rgb"
      resizeMode="cover"
      frameProcessor={solution.frameProcessor}
      onLayout={handleLayout}
      onOutputOrientationChanged={solution.cameraOrientationChangedHandler}
      onError={(error) => onError(error.message)}
    />
  );
}
