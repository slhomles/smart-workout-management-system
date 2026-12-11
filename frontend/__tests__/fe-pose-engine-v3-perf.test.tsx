/**
 * Test thống kê hiệu năng (`createPerfStats`, `buildPerfReport`), hook `usePerfProbe`,
 * `PerfHud` và nút "Chia sẻ số đo" (JSON `sw-perf/v1`) trên `AiTrainerScreen`
 * (spec fe-pose-engine-v3 §2.5, §2.6, §5: PENG-12, PENG-13).
 */
import { act, fireEvent, renderHook, screen } from '@testing-library/react-native';
import { Platform, Share, Vibration } from 'react-native';

import {
  PERF_FRAME_INTERVAL_MS,
  PERF_REPORT_SCHEMA,
  PERF_SAMPLE_CAPACITY,
  buildPerfReport,
  createPerfStats,
} from '@/screens/ai-trainer/perf/perf-stats';
import { PERF_HUD_REFRESH_MS, usePerfProbe } from '@/screens/ai-trainer/perf/usePerfProbe';

import { sq } from '../test-utils/fe-ai-trainer-fixtures';
import {
  FREE_PARAMS,
  cameraProps,
  finishSeq,
  mockTrainerApi,
  pressStart,
  renderTrainer,
  runToTracking,
  sendFrame,
} from '../test-utils/fe-ai-trainer-screen';
import { cleanupClients, resetWorkoutState } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/workout');
jest.mock('@/services/auth');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(20_000);

const HUD_TITLE = 'Số đo hiệu năng';
const SHARE_LABEL = 'Chia sẻ số đo';

const EXPECTED_REPORT_KEYS = [
  'camera_format',
  'created_at',
  'delegate',
  'dropped_frames',
  'first_person_ms',
  'first_result_ms',
  'fps',
  'frame_count',
  'inference_ms',
  'js_ms',
  'model_variant',
  'platform',
  'pose_camera_memo',
  'profile',
  'ready_ms',
  'sample_count',
  'schema',
];

describe('PENG-12: bộ thống kê thuần createPerfStats và buildPerfReport', () => {
  it('PENG-12 mẫu 30 fps có khoảng hở 100 ms: đúng 2 khung rớt, FPS và phân vị p50/p95', () => {
    const stats = createPerfStats({ startMs: 1000 });
    let t = 1000;
    // 20 khung: 18 khoảng 33,33 ms + 1 khoảng 100 ms (tổng span 700 ms); js_ms = 20..1 ms (đảo thứ tự để kiểm sort).
    for (let i = 0; i < 20; i += 1) {
      if (i > 0) t += i === 10 ? 100 : PERF_FRAME_INTERVAL_MS;
      stats.recordFrame({ t_ms: t, js_ms: 20 - i, has_person: true });
    }
    // 31 mẫu suy luận 40..10 ms: sorted = 10..40 → p50 = idx 15 (25), p95 = idx 29 (39).
    for (let v = 40; v >= 10; v -= 1) {
      stats.recordInference(v);
    }

    const snap = stats.snapshot();
    expect(PERF_SAMPLE_CAPACITY).toBe(300);
    expect(snap.dropped_frames).toBe(2);
    expect(snap.fps).toBeCloseTo((19 * 1000) / 700, 6);
    expect(snap.js_ms).toEqual({ p50: 10, p95: 19 });
    expect(snap.inference_ms).toEqual({ p50: 25, p95: 39 });
    expect(snap.sample_count).toBe(20);
    expect(snap.frame_count).toBe(20);
  });

  it('PENG-12 mốc thời gian đầu tiên, thấy người, sẵn sàng và kẹp âm về 0', () => {
    const stats = createPerfStats({ startMs: 1000 });
    expect(stats.snapshot()).toMatchObject({
      first_result_ms: null,
      first_person_ms: null,
      ready_ms: null,
    });

    stats.recordFrame({ t_ms: 1120, js_ms: 2, has_person: false });
    expect(stats.snapshot()).toMatchObject({
      first_result_ms: 120,
      first_person_ms: null,
      ready_ms: null,
    });

    stats.recordFrame({ t_ms: 1450, js_ms: 3, has_person: true });
    stats.recordFrame({ t_ms: 2000, js_ms: 4, has_person: true });
    stats.markReady(1800);
    stats.markReady(2500);

    expect(stats.snapshot()).toMatchObject({
      first_result_ms: 120,
      first_person_ms: 450,
      ready_ms: 800,
    });

    // t_ms nhỏ hơn startMs → kẹp về 0.
    const clamped = createPerfStats({ startMs: 5000 });
    clamped.recordFrame({ t_ms: 4900, js_ms: 1, has_person: true });
    clamped.markReady(4800);
    expect(clamped.snapshot()).toMatchObject({
      first_result_ms: 0,
      first_person_ms: 0,
      ready_ms: 0,
    });
  });

  it('PENG-12 bộ đệm giới hạn capacity: chỉ giữ N mẫu cuối nhưng vẫn cộng dồn frame_count và dropped_frames', () => {
    const stats = createPerfStats({ startMs: 0, capacity: 10 });
    let t = 0;
    // 15 khung đầu: js_ms = 100, có 1 khoảng hở 100 ms tại khung 2 → 2 khung rớt.
    for (let i = 0; i < 15; i += 1) {
      if (i > 0) t += i === 2 ? 100 : PERF_FRAME_INTERVAL_MS;
      stats.recordFrame({ t_ms: t, js_ms: 100, has_person: true });
      stats.recordInference(99);
    }
    // 10 khung cuối: cách đều 40 ms (0 khung rớt, fps = 9*1000 / 360 = 25), js_ms = 1..10, inference = 11..20.
    for (let i = 1; i <= 10; i += 1) {
      t += 40;
      stats.recordFrame({ t_ms: t, js_ms: i, has_person: true });
      stats.recordInference(10 + i);
    }

    const snap = stats.snapshot();
    expect(snap.sample_count).toBe(10);
    expect(snap.frame_count).toBe(25);
    expect(snap.dropped_frames).toBe(2);
    expect(snap.fps).toBeCloseTo(25, 6);
    expect(snap.js_ms).toEqual({ p50: 5, p95: 10 });
    expect(snap.inference_ms).toEqual({ p50: 15, p95: 20 });
  });

  it('PENG-12 trạng thái rỗng, 1 khung và 2 khung trùng mốc t_ms', () => {
    const empty = createPerfStats({ startMs: 100 });
    expect(empty.snapshot()).toEqual({
      fps: null,
      inference_ms: { p50: null, p95: null },
      js_ms: { p50: null, p95: null },
      dropped_frames: 0,
      first_result_ms: null,
      first_person_ms: null,
      ready_ms: null,
      sample_count: 0,
      frame_count: 0,
    });

    empty.recordFrame({ t_ms: 150, js_ms: 4.5, has_person: false });
    expect(empty.snapshot()).toEqual({
      fps: null,
      inference_ms: { p50: null, p95: null },
      js_ms: { p50: 4.5, p95: 4.5 },
      dropped_frames: 0,
      first_result_ms: 50,
      first_person_ms: null,
      ready_ms: null,
      sample_count: 1,
      frame_count: 1,
    });

    empty.recordFrame({ t_ms: 150, js_ms: 6.5, has_person: true });
    expect(empty.snapshot().fps).toBeNull();
    expect(empty.snapshot().dropped_frames).toBe(0);
  });

  it('PENG-12 buildPerfReport tạo đúng 17 key JSON sw-perf/v1 và pose_camera_memo = true', () => {
    const stats = createPerfStats({ startMs: 1000 });
    stats.recordFrame({ t_ms: 1050, js_ms: 2, has_person: true });
    stats.recordFrame({ t_ms: 1100, js_ms: 4, has_person: true });
    stats.recordInference(12);
    stats.markReady(1200);

    const report = buildPerfReport(stats.snapshot(), {
      createdAt: '2026-12-11T08:00:00.000Z',
      platform: 'android',
      profile: 'v3',
      delegate: 'gpu',
      modelVariant: 'full',
      cameraFormat: '640x480@30',
    });

    expect(Object.keys(report).sort()).toEqual(EXPECTED_REPORT_KEYS);
    expect(report).toEqual({
      schema: PERF_REPORT_SCHEMA,
      created_at: '2026-12-11T08:00:00.000Z',
      platform: 'android',
      profile: 'v3',
      delegate: 'gpu',
      model_variant: 'full',
      camera_format: '640x480@30',
      pose_camera_memo: true,
      fps: 20,
      inference_ms: { p50: 12, p95: 12 },
      js_ms: { p50: 2, p95: 4 },
      // Khoảng hở 50 ms ở 30 fps → Math.round(50 / 33,33) − 1 = 1 khung rớt.
      dropped_frames: 1,
      first_result_ms: 50,
      first_person_ms: 50,
      ready_ms: 200,
      sample_count: 2,
      frame_count: 2,
    });
  });
});

describe('PENG-13: hook usePerfProbe', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('PENG-13 khi tắt (isEnabled=false): snapshot null, measureFrame vẫn gọi run và không tạo interval', async () => {
    let renderCount = 0;
    const { result } = await renderHook(() => {
      renderCount += 1;
      return usePerfProbe({ isEnabled: false, epoch: 0, readySinceMs: null });
    });

    expect(result.current.snapshot).toBeNull();
    expect(result.current.formatLabel).toBeNull();
    const initialRenders = renderCount;

    const frame = sq(1000, 170, 170);
    const run = jest.fn();
    result.current.measureFrame(frame, run);
    expect(run).toHaveBeenCalledTimes(1);
    expect(run).toHaveBeenCalledWith(frame);

    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(renderCount).toBe(initialRenders);
    expect(result.current.snapshot).toBeNull();
  });

  it('PENG-13 khi bật: HUD chỉ cập nhật mỗi 1000 ms, buildReport lấy dữ liệu mới nhất và đổi epoch thì reset', async () => {
    const { result, rerender } = await renderHook(
      ({ epoch, readySinceMs }: { epoch: number; readySinceMs: number | null }) =>
        usePerfProbe({ isEnabled: true, epoch, readySinceMs }),
      { initialProps: { epoch: 1, readySinceMs: null } },
    );

    expect(PERF_HUD_REFRESH_MS).toBe(1000);
    expect(result.current.snapshot).not.toBeNull();
    expect(result.current.snapshot?.frame_count).toBe(0);

    const run = jest.fn();
    result.current.onInference({ inferenceTime: 10, formatLabel: '640x480@30' });
    result.current.onInference({ inferenceTime: 20, formatLabel: '640x480@30' });
    result.current.onInference({ inferenceTime: 30, formatLabel: '640x480@30' });
    result.current.measureFrame(sq(1000, 170, 170), run);
    result.current.measureFrame(sq(1050, 170, 170), run);
    expect(run).toHaveBeenCalledTimes(2);

    // Chưa đủ 1000 ms → snapshot HUD chưa vẽ lại.
    await act(async () => {
      jest.advanceTimersByTime(999);
    });
    expect(result.current.snapshot?.frame_count).toBe(0);

    // Đủ 1000 ms → HUD cập nhật.
    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.snapshot?.frame_count).toBe(2);
    expect(result.current.snapshot?.inference_ms).toEqual({ p50: 20, p95: 30 });
    expect(result.current.formatLabel).toBe('640x480@30');

    const report = result.current.buildReport({
      createdAt: '2026-12-11T08:00:00.000Z',
      platform: 'android',
      profile: 'v3',
      delegate: 'gpu',
      modelVariant: 'full',
    });
    expect(report.camera_format).toBe('640x480@30');
    expect(report.frame_count).toBe(2);
    expect(report.inference_ms).toEqual({ p50: 20, p95: 30 });

    // Đổi epoch → thống kê reset về 0 sau lần vẽ kế tiếp.
    await rerender({ epoch: 2, readySinceMs: null });
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(result.current.snapshot?.frame_count).toBe(0);
    expect(result.current.snapshot?.inference_ms).toEqual({ p50: null, p95: null });
  });
});

describe('PENG-13: PerfHud và nút "Chia sẻ số đo" trên AiTrainerScreen', () => {
  let vibrate: jest.SpyInstance;
  let shareSpy: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    resetWorkoutState();
    mockTrainerApi();
    vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
    shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
  });

  afterEach(async () => {
    shareSpy.mockRestore();
    vibrate.mockRestore();
    await cleanupClients();
  });

  it('PENG-13 perf=1: hiện HUD trên camera, gắn onInference, và nút "Chia sẻ số đo" gửi JSON sw-perf/v1', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, perf: '1' } });
    await renderTrainer();
    await pressStart();

    expect(screen.getByText(HUD_TITLE)).toBeTruthy();
    expect(typeof cameraProps().onInference).toBe('function');

    await act(async () => {
      cameraProps().onInference?.({ inferenceTime: 12, formatLabel: '640x480@30' });
    });
    for (const t of [6000, 7000, 8000, 9000]) await sendFrame(sq(t, 170, 170));
    await finishSeq();

    // Sang tổng kết: ẩn HUD camera, hiện nút "Chia sẻ số đo" có role và label.
    expect(screen.queryByText(HUD_TITLE)).toBeNull();
    const shareButton = screen.getByRole('button', { name: SHARE_LABEL });
    expect(shareButton).toBeTruthy();

    await fireEvent.press(shareButton);
    expect(shareSpy).toHaveBeenCalledTimes(1);

    const payload = shareSpy.mock.calls[0]?.[0] as { message?: string };
    const parsed = JSON.parse(payload.message ?? '') as Record<string, unknown>;
    expect(Object.keys(parsed).sort()).toEqual(EXPECTED_REPORT_KEYS);
    expect(parsed).toMatchObject({
      schema: 'sw-perf/v1',
      platform: Platform.OS,
      profile: 'v3',
      delegate: 'gpu',
      model_variant: 'full',
      camera_format: '640x480@30',
      pose_camera_memo: true,
      inference_ms: { p50: 12, p95: 12 },
      frame_count: 16,
    });
  });

  it('PENG-13 perf=1&profile=legacy: báo cáo ghi profile=legacy và delegate=cpu', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, perf: '1', profile: 'legacy' } });
    await renderTrainer();
    await runToTracking();
    await finishSeq();

    await fireEvent.press(screen.getByRole('button', { name: SHARE_LABEL }));
    expect(shareSpy).toHaveBeenCalledTimes(1);

    const payload = shareSpy.mock.calls[0]?.[0] as { message?: string };
    const parsed = JSON.parse(payload.message ?? '') as Record<string, unknown>;
    expect(parsed).toMatchObject({
      schema: 'sw-perf/v1',
      profile: 'legacy',
      delegate: 'cpu',
      model_variant: 'full',
      pose_camera_memo: true,
      frame_count: 16,
    });
  });

  it('PENG-13 perf=1 khi rep_count=0: vẫn hiện nút "Chia sẻ số đo"', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, perf: '1' } });
    await renderTrainer();
    await runToTracking();
    await fireEvent.press(screen.getByRole('button', { name: 'Dừng' }));

    await fireEvent.press(screen.getByRole('button', { name: SHARE_LABEL }));
    expect(shareSpy).toHaveBeenCalledTimes(1);
    const payload = shareSpy.mock.calls[0]?.[0] as { message?: string };
    const parsed = JSON.parse(payload.message ?? '') as Record<string, unknown>;
    expect(parsed.schema).toBe('sw-perf/v1');
    expect(parsed.frame_count).toBe(4);
  });

  it('PENG-13 không có tham số perf: không có HUD, onInference là undefined, không có nút chia sẻ', async () => {
    mockTrainerApi();
    await renderTrainer();
    await pressStart();

    expect(screen.queryByText(HUD_TITLE)).toBeNull();
    expect(cameraProps().onInference).toBeUndefined();

    for (const t of [6000, 7000, 8000, 9000]) await sendFrame(sq(t, 170, 170));
    await finishSeq();

    expect(screen.queryByRole('button', { name: SHARE_LABEL })).toBeNull();
    expect(shareSpy).not.toHaveBeenCalled();
  });
});
