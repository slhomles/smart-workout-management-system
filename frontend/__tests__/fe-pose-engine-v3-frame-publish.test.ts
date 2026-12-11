/**
 * Test tách xử lý khung khỏi render, thời gian khung, cổng publish, cấu hình camera và thang z
 * (spec fe-pose-engine-v3 §2.4, §2.7(e), §5: PENG-09, PENG-10, PENG-14).
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import type { PoseDetectionResultBundle, ViewCoordinator } from 'react-native-mediapipe-posedetection';

import { nextFrameTime, nowMs } from '@/screens/ai-trainer/camera/frame-time';
import {
  DEFAULT_POSE_MODEL_VARIANT,
  POSE_CAMERA_FORMAT_FILTERS,
  POSE_CAMERA_FPS,
  POSE_CAMERA_RESOLUTION,
  POSE_MODEL_FILES,
  formatCameraLabel,
  poseModelFile,
} from '@/screens/ai-trainer/camera/pose-camera-config';
import { PoseCamera, type PoseInferenceInfo } from '@/screens/ai-trainer/camera/PoseCamera';
import { toPoseFrame, zScaleFor, type Size } from '@/screens/ai-trainer/camera/pose-frame';
import {
  PUBLISH_INTERVAL_MS,
  publishKeyOf,
  recordPublish,
  shouldPublish,
  type PublishRecord,
} from '@/screens/ai-trainer/publish-gate';
import type { AlignmentState } from '@/screens/ai-trainer/alignment';
import type { FramingIssue } from '@/screens/ai-trainer/framing';
import type { EngineStep, TrackingSnapshot } from '@/screens/ai-trainer/trainer-engine';
import type { FrameResult, PoseFrame } from '@/types/ai-trainer';
import type { PoseViolation } from '@/types/pose';
import { toPixelLandmarks } from '@/utils/pose';

type MockCameraProps = {
  device: unknown;
  isActive: boolean;
  format?: { videoWidth: number; videoHeight: number; maxFps: number };
  fps?: number;
  onLayout?: (event: { nativeEvent: { layout: { width: number; height: number } } }) => void;
  onError?: (error: { message: string }) => void;
};

type DetectionCallbackArg = {
  onResults: (bundle: PoseDetectionResultBundle, vc: ViewCoordinator) => void;
  onError: (error: { message: string }) => void;
};

const mockUseCameraDevice = jest.fn();
const mockUseCameraFormat = jest.fn();
const mockCameraRender = jest.fn((_props: MockCameraProps) => null);
const mockUsePoseDetection = jest.fn();

jest.mock('react-native-vision-camera', () => ({
  Camera: (props: MockCameraProps) => mockCameraRender(props),
  useCameraDevice: (...args: unknown[]) => mockUseCameraDevice(...args),
  useCameraFormat: (...args: unknown[]) => mockUseCameraFormat(...args),
}));

jest.mock('react-native-mediapipe-posedetection', () => ({
  Delegate: { CPU: 0, GPU: 1 },
  RunningMode: { IMAGE: 0, VIDEO: 1, LIVE_STREAM: 2 },
  usePoseDetection: (...args: unknown[]) => mockUsePoseDetection(...args),
}));

function makeViolation(code: string): PoseViolation {
  return {
    mistake_code: code,
    severity: 'warning',
    joint: ['shoulder', 'hip', 'knee'],
    side: 'left',
    measured_angle_deg: 95,
  };
}

function makeAligningStep(overrides: Partial<AlignmentState> = {}): EngineStep {
  return {
    stage: 'aligning',
    alignment: {
      ready_since_ms: null,
      seconds_left: null,
      is_done: false,
      framing_issue: null,
      ...overrides,
    },
    vibrations: [],
  };
}

function makeTrackingStep(overrides: {
  repCount?: number;
  violationCodes?: string[];
  partialCode?: string | null;
} = {}): EngineStep {
  const frame: FrameResult = {
    is_body_visible: true,
    state: 'moving_out',
    phase: 'eccentric',
    rep_count: overrides.repCount ?? 0,
    completed_rep: null,
    last_rep: null,
    partial_mistake_code: null,
    violations: (overrides.violationCodes ?? []).map(makeViolation),
    new_violation_codes: [],
  };
  const snapshot: TrackingSnapshot = {
    frame,
    px: [],
    width: 360,
    height: 640,
    partial_code: overrides.partialCode ?? null,
  };
  return { stage: 'tracking', snapshot, vibrations: [] };
}

function createCoverViewCoordinator(
  frameDims: Size,
  view: Size,
  rotation: 0 | 90 = 0,
): ViewCoordinator {
  const frameRatio = frameDims.width / frameDims.height;
  const viewRatio = view.width / view.height;
  const scale = frameRatio > viewRatio ? view.height / frameDims.height : view.width / frameDims.width;
  const xOffset = frameRatio > viewRatio ? (view.width - frameDims.width * scale) / 2 : 0;
  const yOffset = frameRatio > viewRatio ? 0 : (view.height - frameDims.height * scale) / 2;

  return {
    getFrameDims: () => frameDims,
    convertPoint: (dims, p) => {
      const rotated = rotation === 90 ? { x: p.y, y: 1 - p.x } : { x: p.x, y: p.y };
      return {
        x: rotated.x * dims.width * scale + xOffset,
        y: rotated.y * dims.height * scale + yOffset,
      };
    },
  };
}

function requireAt<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) throw new Error(`Thiếu phần tử tại chỉ số ${index}`);
  return item;
}

function requireFirstArg<T>(calls: readonly [T][], index: number): T {
  return requireAt(calls, index)[0];
}

function makeBundle(
  landmarks: { x: number; y: number; z: number; visibility?: number }[],
  inferenceTime = 18,
  inputImageWidth = 640,
  inputImageHeight = 480,
): PoseDetectionResultBundle {
  return {
    inferenceTime,
    inputImageWidth,
    inputImageHeight,
    results: landmarks.length > 0 ? [{ landmarks: [landmarks], worldLandmarks: [], segmentationMasks: [] }] : [],
  };
}

describe('PENG-09: nextFrameTime & nowMs', () => {
  it('PENG-09 tính t_ms = now - inferenceTime và ép tăng nghiêm ngặt khi đồng hồ trùng, lùi hoặc inferenceTime dao động', () => {
    const first = nextFrameTime(null, 1000, 25);
    expect(first).toBe(975);

    // Đồng hồ trùng hệt khung trước
    const sameClock = nextFrameTime(first, 1000, 25);
    expect(sameClock).toBe(976);

    // Đồng hồ lùi về trước
    const backwardsClock = nextFrameTime(sameClock, 900, 10);
    expect(backwardsClock).toBe(977);

    // inferenceTime tăng vọt khiến now - inferenceTime <= prev
    const spikeInference = nextFrameTime(backwardsClock, 1050, 120);
    expect(spikeInference).toBe(978);

    // inferenceTime giảm đột ngột: candidate > prev nên dùng candidate
    const dropInference = nextFrameTime(spikeInference, 1083, 15);
    expect(dropInference).toBe(1068);

    // inferenceTime âm hoặc NaN coi là 0; now không hữu hạn coi là 0 nhưng vẫn > prev
    expect(nextFrameTime(dropInference, 1100, -10)).toBe(1100);
    expect(nextFrameTime(1100, 1130, Number.NaN)).toBe(1130);
    expect(nextFrameTime(1130, Number.NaN, 10)).toBe(1131);
  });

  it('PENG-09 khung đầu tiên kẹp về >= 0 và chuỗi nhiều khung liên tiếp luôn tăng nghiêm ngặt', () => {
    expect(nextFrameTime(null, 10, 50)).toBe(0);
    expect(nextFrameTime(null, Number.NaN, 10)).toBe(0);

    const samples: [number, number][] = [
      [100, 20],
      [100, 20],
      [95, 5],
      [133, 60],
      [166, 15],
      [166, 40],
      [200, Number.POSITIVE_INFINITY],
      [233, 18],
    ];
    let prev: number | null = null;
    const timeline: number[] = [];
    for (const [now, inference] of samples) {
      const t = nextFrameTime(prev, now, inference);
      if (prev !== null) expect(t).toBeGreaterThan(prev);
      timeline.push(t);
      prev = t;
    }
    expect(timeline).toHaveLength(samples.length);
  });

  it('PENG-09 nowMs ưu tiên performance.now() và dự phòng Date.now() khi thiếu performance', () => {
    const perfSpy = jest.spyOn(performance, 'now').mockReturnValue(4321.5);
    expect(nowMs()).toBe(4321.5);
    perfSpy.mockRestore();

    const originalPerf = globalThis.performance;
    Object.defineProperty(globalThis, 'performance', { value: undefined, configurable: true });
    const dateSpy = jest.spyOn(Date, 'now').mockReturnValue(987654);
    try {
      expect(nowMs()).toBe(987654);
    } finally {
      dateSpy.mockRestore();
      Object.defineProperty(globalThis, 'performance', { value: originalPerf, configurable: true });
    }
  });
});

describe('PENG-10: shouldPublish', () => {
  it('PENG-10 30 khung cách 33 ms không đổi trạng thái: tối đa 1 lần publish mỗi 66 ms ở cả aligning và tracking', () => {
    expect(PUBLISH_INTERVAL_MS).toBe(66);

    const cases: EngineStep[] = [
      makeAligningStep({ seconds_left: 2, framing_issue: null }),
      makeTrackingStep({ repCount: 3, violationCodes: ['knees_inward'], partialCode: null }),
    ];

    for (const step of cases) {
      let last: PublishRecord | null = null;
      const publishedTimes: number[] = [];

      for (let i = 0; i < 30; i += 1) {
        const tMs = i * 33;
        if (shouldPublish(last, step, tMs)) {
          publishedTimes.push(tMs);
          last = recordPublish(step, tMs);
        }
      }

      // 30 khung cách 33 ms = 0, 66, 132, ... -> đúng 15 lần publish
      expect(publishedTimes).toHaveLength(15);
      for (let i = 1; i < publishedTimes.length; i += 1) {
        const curr = publishedTimes[i] ?? 0;
        const prev = publishedTimes[i - 1] ?? 0;
        expect(curr - prev).toBeGreaterThanOrEqual(PUBLISH_INTERVAL_MS);
      }
    }
  });

  it('PENG-10 đổi stage, rep_count, tập mã lỗi, partial_code, seconds_left hoặc framing_issue thì publish ngay', () => {
    const aligning = makeAligningStep({ seconds_left: 3, framing_issue: 'no_person' });
    const prevAlign = recordPublish(aligning, 100);

    // Không đổi sau 33 ms -> chặn
    expect(shouldPublish(prevAlign, aligning, 133)).toBe(false);
    // Đổi seconds_left sau 10 ms -> đẩy ngay
    expect(shouldPublish(prevAlign, makeAligningStep({ seconds_left: 2, framing_issue: 'no_person' }), 110)).toBe(true);
    // Đổi framing_issue sau 10 ms -> đẩy ngay
    const issue: FramingIssue = 'body_clipped';
    expect(shouldPublish(prevAlign, makeAligningStep({ seconds_left: 3, framing_issue: issue }), 110)).toBe(true);
    // Đổi stage sang tracking sau 10 ms -> đẩy ngay
    const tracking = makeTrackingStep({ repCount: 1, violationCodes: ['rounded_back', 'knees_inward'] });
    expect(shouldPublish(prevAlign, tracking, 110)).toBe(true);

    const prevTrack = recordPublish(tracking, 200);
    // Cùng tập mã lỗi nhưng khác thứ tự / trùng lặp -> KHÔNG coi là đổi trạng thái
    const sameCodesReordered = makeTrackingStep({
      repCount: 1,
      violationCodes: ['knees_inward', 'rounded_back', 'knees_inward'],
    });
    expect(publishKeyOf(sameCodesReordered)).toEqual(publishKeyOf(tracking));
    expect(shouldPublish(prevTrack, sameCodesReordered, 233)).toBe(false);

    // Đổi rep_count sau 15 ms -> đẩy ngay
    expect(
      shouldPublish(
        prevTrack,
        makeTrackingStep({ repCount: 2, violationCodes: ['rounded_back', 'knees_inward'] }),
        215,
      ),
    ).toBe(true);

    // Đổi tập mã lỗi (bớt 1 lỗi) sau 15 ms -> đẩy ngay
    expect(
      shouldPublish(prevTrack, makeTrackingStep({ repCount: 1, violationCodes: ['rounded_back'] }), 215),
    ).toBe(true);

    // Đổi partial_code sau 15 ms -> đẩy ngay
    expect(
      shouldPublish(
        prevTrack,
        makeTrackingStep({ repCount: 1, violationCodes: ['rounded_back', 'knees_inward'], partialCode: 'shallow_squat' }),
        215,
      ),
    ).toBe(true);
  });

  it('PENG-10 profile legacy (throttle: false) publish mọi khung 30/30', () => {
    const step = makeTrackingStep({ repCount: 2 });
    let last: PublishRecord | null = null;
    let count = 0;

    for (let i = 0; i < 30; i += 1) {
      const tMs = i * 33;
      if (shouldPublish(last, step, tMs, { throttle: false })) {
        count += 1;
        last = recordPublish(step, tMs);
      }
    }

    expect(count).toBe(30);
  });
});

describe('PENG-14: zScaleFor & toPoseFrame', () => {
  it('PENG-14 cover cắt hai bên: z sau toPixelLandmarks cùng thang với x', () => {
    // Khung ngang 640x480 chiếu cover vào view dọc 360x640 -> scale = 640/480 = 4/3, cắt hai bên x
    const frameDims: Size = { width: 640, height: 480 };
    const view: Size = { width: 360, height: 640 };
    const vc = createCoverViewCoordinator(frameDims, view, 0);

    const expectedScale = (640 * (640 / 480)) / 360;
    expect(zScaleFor(vc, frameDims, view)).toBeCloseTo(expectedScale, 5);

    const delta = 0.25;
    const bundle = makeBundle([
      { x: 0.4, y: 0.5, z: -0.1, visibility: 0.9 },
      { x: 0.4 + delta, y: 0.5, z: -0.1 + delta, visibility: 0.9 },
    ]);
    const poseFrame = toPoseFrame(bundle, vc, view, 1234);
    expect(poseFrame.t_ms).toBe(1234);

    const px = toPixelLandmarks(poseFrame.landmarks, poseFrame.width, poseFrame.height);
    const p0 = requireAt(px, 0);
    const p1 = requireAt(px, 1);
    const dx = Math.abs(p1.x - p0.x);
    const dz = Math.abs((p1.z ?? 0) - (p0.z ?? 0));
    expect(dx).toBeGreaterThan(view.width * delta);
    expect(dz).toBeCloseTo(dx, 5);
  });

  it('PENG-14 hỗ trợ khung xoay 90 độ, dự phòng an toàn khi view không hợp lệ, và không gọi Date.now()', () => {
    // Cảm biến 640x480 xoay 90° -> frameDims dọc 480x640 chiếu cover vào view 360x640 (cắt hai bên)
    const frameDims: Size = { width: 480, height: 640 };
    const view: Size = { width: 360, height: 640 };
    const vc = createCoverViewCoordinator(frameDims, view, 90);

    const delta = 0.2;
    const bundle = makeBundle(
      [
        { x: 0.3, y: 0.5, z: 0.1 },
        { x: 0.3 + delta, y: 0.5, z: 0.1 + delta },
      ],
      20,
      640,
      480,
    );
    const perfSpy = jest.spyOn(performance, 'now').mockReturnValue(500);
    const dateSpy = jest.spyOn(Date, 'now');
    try {
      const poseFrame = toPoseFrame(bundle, vc, view);
      expect(poseFrame.t_ms).toBe(480);
      expect(dateSpy).not.toHaveBeenCalled();

      const px = toPixelLandmarks(poseFrame.landmarks, poseFrame.width, poseFrame.height);
      const p0 = requireAt(px, 0);
      const p1 = requireAt(px, 1);
      const dist2d = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const dz = Math.abs((p1.z ?? 0) - (p0.z ?? 0));
      expect(dz).toBeCloseTo(dist2d, 5);
    } finally {
      perfSpy.mockRestore();
      dateSpy.mockRestore();
    }

    // View width <= 0 hoặc convertPoint trả điểm trùng -> trả 1
    expect(zScaleFor(vc, frameDims, { width: 0, height: 640 })).toBe(1);
    const degenerateVc: ViewCoordinator = {
      getFrameDims: () => frameDims,
      convertPoint: () => ({ x: 10, y: 10 }),
    };
    expect(zScaleFor(degenerateVc, frameDims, view)).toBe(1);
  });
});

describe('pose-camera-config & memo(PoseCamera)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockUseCameraDevice.mockReturnValue({ id: 'front-1', position: 'front' });
    mockUseCameraFormat.mockReturnValue({ videoWidth: 640, videoHeight: 480, maxFps: 30 });
    mockUsePoseDetection.mockReturnValue({
      frameProcessor: { type: 'readonly' },
      cameraViewLayoutChangeHandler: jest.fn(),
      cameraOrientationChangedHandler: jest.fn(),
    });
  });

  it('PENG-09 pose-camera-config gom hằng 640x480@30, model full và formatCameraLabel', () => {
    expect(DEFAULT_POSE_MODEL_VARIANT).toBe('full');
    expect(POSE_MODEL_FILES.full).toBe('pose_landmarker_full.task');
    expect(poseModelFile()).toBe('pose_landmarker_full.task');
    expect(POSE_CAMERA_RESOLUTION).toEqual({ width: 640, height: 480 });
    expect(POSE_CAMERA_FPS).toBe(30);
    expect(POSE_CAMERA_FORMAT_FILTERS).toEqual([{ videoResolution: { width: 640, height: 480 } }, { fps: 30 }]);

    expect(formatCameraLabel(undefined)).toBeNull();
    expect(formatCameraLabel({ videoWidth: 640, videoHeight: 480, maxFps: 60 })).toBe('640x480@30');
    expect(formatCameraLabel({ videoWidth: 640, videoHeight: 480, maxFps: 24.4 })).toBe('640x480@24');
  });

  it('PENG-09 PoseCamera bọc memo, dùng useCameraFormat 640x480@30, onError ổn định và truyền t_ms tăng dần', async () => {
    const onPose = jest.fn<void, [PoseFrame]>();
    const onError = jest.fn<void, [string]>();
    const onDetectorError = jest.fn<void, [string]>();
    const onInference = jest.fn<void, [PoseInferenceInfo]>();

    const props = {
      facing: 'front' as const,
      isActive: true,
      onPose,
      onError,
      delegate: 'gpu' as const,
      onDetectorError,
      onInference,
    };

    const view = await render(React.createElement(PoseCamera, props));
    expect(mockCameraRender).toHaveBeenCalledTimes(1);
    const firstCameraProps = requireFirstArg(mockCameraRender.mock.calls, 0);
    expect(firstCameraProps.format).toEqual({ videoWidth: 640, videoHeight: 480, maxFps: 30 });
    expect(firstCameraProps.fps).toBe(30);

    // Re-render với cùng prop -> memo chặn render lại
    await view.rerender(React.createElement(PoseCamera, props));
    expect(mockCameraRender).toHaveBeenCalledTimes(1);

    // Đổi prop (isActive=false) -> render lại nhưng onError callback giữ nguyên tham chiếu
    await view.rerender(React.createElement(PoseCamera, { ...props, isActive: false }));
    expect(mockCameraRender).toHaveBeenCalledTimes(2);
    expect(requireFirstArg(mockCameraRender.mock.calls, 1).onError).toBe(firstCameraProps.onError);

    // Kiểm tra options truyền vào usePoseDetection (delegate GPU, model full)
    const [callbacks, , modelFile, options] = mockUsePoseDetection.mock.calls[0] as [
      DetectionCallbackArg,
      number,
      string,
      { delegate: number; numPoses: number; mirrorMode: string },
    ];
    expect(modelFile).toBe('pose_landmarker_full.task');
    expect(options).toEqual({ numPoses: 1, delegate: 1, mirrorMode: 'no-mirror' });

    // Cập nhật kích thước layout và gửi 2 kết quả cùng đồng hồ -> t_ms tăng nghiêm ngặt
    const vc = createCoverViewCoordinator({ width: 640, height: 480 }, { width: 360, height: 640 });
    const perfSpy = jest.spyOn(performance, 'now').mockReturnValue(2000);
    try {
      await act(() => {
        firstCameraProps.onLayout?.({ nativeEvent: { layout: { width: 360, height: 640 } } });
        callbacks.onResults(makeBundle([{ x: 0.5, y: 0.5, z: 0.1 }], 20), vc);
        callbacks.onResults(makeBundle([{ x: 0.5, y: 0.5, z: 0.1 }], 20), vc);
      });
    } finally {
      perfSpy.mockRestore();
    }

    expect(onPose).toHaveBeenCalledTimes(2);
    expect(requireFirstArg(onPose.mock.calls, 0).t_ms).toBe(1980);
    expect(requireFirstArg(onPose.mock.calls, 1).t_ms).toBe(1981);
    expect(onInference).toHaveBeenCalledWith({ inferenceTime: 20, formatLabel: '640x480@30' });

    // Kiểm tra callback lỗi camera và lỗi detector tách biệt
    firstCameraProps.onError?.({ message: 'cam fail' });
    expect(onError).toHaveBeenCalledWith('cam fail');
    callbacks.onError({ message: 'gpu init fail' });
    expect(onDetectorError).toHaveBeenCalledWith('gpu init fail');
  });

  it('PENG-09 PoseCamera hỗ trợ useFormat=false (legacy), dự phòng onError khi thiếu onDetectorError và null khi thiếu device', async () => {
    const onPose = jest.fn();
    const onError = jest.fn();

    await render(
      React.createElement(PoseCamera, {
        facing: 'back',
        isActive: true,
        onPose,
        onError,
        useFormat: false,
      }),
    );
    const camProps = mockCameraRender.mock.calls[0]?.[0];
    expect(camProps).toBeDefined();
    expect(camProps?.format).toBeUndefined();
    expect(camProps?.fps).toBeUndefined();

    const [callbacks] = mockUsePoseDetection.mock.calls[0] as [DetectionCallbackArg];
    callbacks.onError({ message: 'detector fail' });
    expect(onError).toHaveBeenCalledWith('detector fail');

    mockUseCameraDevice.mockReturnValue(undefined);
    mockCameraRender.mockClear();
    await render(React.createElement(PoseCamera, { facing: 'front', isActive: true, onPose, onError }));
    expect(mockCameraRender).not.toHaveBeenCalled();
  });
});
