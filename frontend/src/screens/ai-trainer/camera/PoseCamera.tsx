/**
 * Camera phủ toàn màn chạy MediaPipe Pose Landmarker trên frame processor (spec fe-ai-trainer §2.3 "Camera",
 * §6 ý 5, ý 12; spec fe-pose-engine-v3 §2.4). Kết quả về luồng JS qua sự kiện của binding, đổi sang `PoseFrame`
 * bằng `toPoseFrame` với `t_ms` theo thời gian khung hình (`nextFrameTime`). Không log landmark hay ảnh.
 */
import { memo, useCallback, useMemo, useRef, type RefObject } from 'react';
import { StyleSheet, type LayoutChangeEvent } from 'react-native';
import {
  Delegate,
  RunningMode,
  usePoseDetection,
  type PoseDetectionResultBundle,
  type ViewCoordinator,
} from 'react-native-mediapipe-posedetection';
import { Camera, useCameraDevice, useCameraFormat } from 'react-native-vision-camera';

import type { PoseFrame } from '@/types/ai-trainer';

import { nextFrameTime, nowMs } from './frame-time';
import {
  POSE_CAMERA_FORMAT_FILTERS,
  POSE_CAMERA_FPS,
  formatCameraLabel,
  poseModelFile,
  type PoseDelegateKind,
} from './pose-camera-config';
import { toPoseFrame, type Size } from './pose-frame';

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

function usePoseResultsCallback(
  viewRef: RefObject<Size>,
  formatLabel: string | null,
  onPose: (frame: PoseFrame) => void,
  onInference?: (info: PoseInferenceInfo) => void,
) {
  const prevTimeRef = useRef<number | null>(null);
  return useCallback(
    (bundle: PoseDetectionResultBundle, vc: ViewCoordinator) => {
      const tMs = nextFrameTime(prevTimeRef.current, nowMs(), bundle.inferenceTime);
      prevTimeRef.current = tMs;
      onInference?.({ inferenceTime: bundle.inferenceTime, formatLabel });
      onPose(toPoseFrame(bundle, vc, viewRef.current, tMs));
    },
    [formatLabel, onInference, onPose, viewRef],
  );
}

function useCameraLayoutHandler(viewRef: RefObject<Size>, onViewLayout: (event: LayoutChangeEvent) => void) {
  return useCallback(
    (event: LayoutChangeEvent) => {
      const { width, height } = event.nativeEvent.layout;
      viewRef.current = { width: width || 1, height: height || 1 };
      onViewLayout(event);
    },
    [onViewLayout, viewRef],
  );
}

export const PoseCamera = memo(function PoseCamera({
  facing,
  isActive,
  onPose,
  onError,
  delegate = 'cpu',
  useFormat = true,
  onDetectorError,
  onInference,
}: PoseCameraProps) {
  const device = useCameraDevice(facing);
  const format = useCameraFormat(device, POSE_CAMERA_FORMAT_FILTERS);
  const activeFormat = useFormat ? format : undefined;
  const targetFps = activeFormat !== undefined ? Math.min(POSE_CAMERA_FPS, activeFormat.maxFps) : undefined;
  const viewRef = useRef<Size>({ width: 1, height: 1 });
  const detectionOptions = useMemo(
    () => ({
      numPoses: 1,
      delegate: delegate === 'gpu' ? Delegate.GPU : Delegate.CPU,
      mirrorMode: 'no-mirror' as const,
    }),
    [delegate],
  );
  const onResults = usePoseResultsCallback(viewRef, formatCameraLabel(activeFormat), onPose, onInference);
  const handleDetectionError = useCallback(
    (error: { message: string }) => (onDetectorError ?? onError)(error.message),
    [onDetectorError, onError],
  );
  const handleCameraError = useCallback((error: { message: string }) => onError(error.message), [onError]);
  const solution = usePoseDetection(
    { onResults, onError: handleDetectionError },
    RunningMode.LIVE_STREAM,
    poseModelFile(),
    detectionOptions,
  );
  const handleLayout = useCameraLayoutHandler(viewRef, solution.cameraViewLayoutChangeHandler);

  if (device === undefined) return null;
  return (
    <Camera
      style={StyleSheet.absoluteFill}
      device={device}
      isActive={isActive}
      format={activeFormat}
      fps={targetFps}
      pixelFormat="rgb"
      resizeMode="cover"
      frameProcessor={solution.frameProcessor}
      onLayout={handleLayout}
      onOutputOrientationChanged={solution.cameraOrientationChangedHandler}
      onError={handleCameraError}
    />
  );
});
