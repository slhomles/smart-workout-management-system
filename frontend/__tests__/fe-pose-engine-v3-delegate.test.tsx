/**
 * Test chính sách chọn delegate GPU/CPU kèm tự lùi CPU, lưu SecureStore, hook watchdog
 * và nối profile/delegate vào luồng trainer (spec fe-pose-engine-v3 §2.4, §2.5, §5: PENG-11).
 */
import { act, renderHook, screen } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Vibration } from 'react-native';

import { PoseCamera } from '@/screens/ai-trainer/camera';
import {
  GPU_PROBE_TIMEOUT_MS,
  POSE_DELEGATE_STORE_KEY,
  nextDelegateDecision,
  parseStoredDelegate,
} from '@/screens/ai-trainer/camera/delegate-policy';
import { loadStoredDelegate, saveStoredDelegate } from '@/screens/ai-trainer/camera/delegate-store';
import { usePoseDelegate } from '@/screens/ai-trainer/camera/usePoseDelegate';
import { NO_FRAME_TIMEOUT_MS } from '@/screens/ai-trainer/constants';
import { parseTrainerTuning } from '@/screens/ai-trainer/trainer-access';

import { sq } from '../test-utils/fe-ai-trainer-fixtures';
import {
  FREE_PARAMS,
  WAIT,
  cameraProps,
  mockTrainerApi,
  pressStart,
  renderTrainer,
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

const CAMERA_ERROR_TEXT = 'Không mở được camera';
const mockedCamera = jest.mocked(PoseCamera);

describe('PENG-11: reducer thuần nextDelegateDecision và hằng số', () => {
  it('PENG-11 hằng timeout 4000 ms nhỏ hơn NO_FRAME_TIMEOUT_MS và đúng key pose_delegate_v1', () => {
    expect(POSE_DELEGATE_STORE_KEY).toBe('pose_delegate_v1');
    expect(GPU_PROBE_TIMEOUT_MS).toBe(4000);
    expect(GPU_PROBE_TIMEOUT_MS).toBeLessThan(NO_FRAME_TIMEOUT_MS);
  });

  it('PENG-11 chưa lưu (null): thử GPU, bật probing và ghi gpu_pending', () => {
    const decision = nextDelegateDecision(null, {
      type: 'boot',
      stored: null,
      profile: 'v3',
      override: null,
    });

    expect(decision).toEqual({
      state: { delegate: 'gpu', isProbing: true, canPersist: true, remounts: 0, cameraKey: 0 },
      write: 'gpu_pending',
      remount: false,
      escalate: false,
    });
  });

  it('PENG-11 có kết quả đầu tiên: tắt probing, ghi gpu và không remount; lần sau không ghi lại', () => {
    const booted = nextDelegateDecision(null, { type: 'boot', stored: null, profile: 'v3', override: null });
    const first = nextDelegateDecision(booted.state, { type: 'first_result' });

    expect(first).toEqual({
      state: { delegate: 'gpu', isProbing: false, canPersist: true, remounts: 0, cameraKey: 0 },
      write: 'gpu',
      remount: false,
      escalate: false,
    });

    const second = nextDelegateDecision(first.state, { type: 'first_result' });
    expect(second).toEqual({
      state: first.state,
      write: null,
      remount: false,
      escalate: false,
    });
  });

  it('PENG-11 gặp lỗi khi đang GPU: lùi về cpu, remount với cameraKey tăng 1 và ghi cpu', () => {
    const booted = nextDelegateDecision(null, { type: 'boot', stored: null, profile: 'v3', override: null });
    const failed = nextDelegateDecision(booted.state, { type: 'error' });

    expect(failed).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: true, remounts: 1, cameraKey: 1 },
      write: 'cpu',
      remount: true,
      escalate: false,
    });
  });

  it('PENG-11 quá 4 giây (probe_timeout) khi đang probing: lùi về cpu, remount và ghi cpu; không probing thì bỏ qua', () => {
    const booted = nextDelegateDecision(null, { type: 'boot', stored: null, profile: 'v3', override: null });
    const timedOut = nextDelegateDecision(booted.state, { type: 'probe_timeout' });

    expect(timedOut).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: true, remounts: 1, cameraKey: 1 },
      write: 'cpu',
      remount: true,
      escalate: false,
    });

    const afterConfirmed = nextDelegateDecision(booted.state, { type: 'first_result' });
    const ignored = nextDelegateDecision(afterConfirmed.state, { type: 'probe_timeout' });
    expect(ignored).toEqual({
      state: afterConfirmed.state,
      write: null,
      remount: false,
      escalate: false,
    });
  });

  it('PENG-11 khởi động gặp gpu_pending: dùng cpu, không probing, ghi cpu; cpu/gpu đã lưu xử lý đúng', () => {
    const fromPending = nextDelegateDecision(null, {
      type: 'boot',
      stored: 'gpu_pending',
      profile: 'v3',
      override: null,
    });
    expect(fromPending).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: true, remounts: 0, cameraKey: 0 },
      write: 'cpu',
      remount: false,
      escalate: false,
    });

    const fromCpu = nextDelegateDecision(null, { type: 'boot', stored: 'cpu', profile: 'v3', override: null });
    expect(fromCpu).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: true, remounts: 0, cameraKey: 0 },
      write: null,
      remount: false,
      escalate: false,
    });

    const fromGpu = nextDelegateDecision(null, { type: 'boot', stored: 'gpu', profile: 'v3', override: null });
    expect(fromGpu).toEqual({
      state: { delegate: 'gpu', isProbing: true, canPersist: true, remounts: 0, cameraKey: 0 },
      write: null,
      remount: false,
      escalate: false,
    });
  });

  it('PENG-11 giá trị lạ trong store coi như chưa lưu', () => {
    const invalidValues: unknown[] = ['GPU', '', 'x', 42, undefined, null, true];
    for (const raw of invalidValues) {
      expect(parseStoredDelegate(raw)).toBeNull();
      const decision = nextDelegateDecision(null, { type: 'boot', stored: raw, profile: 'v3', override: null });
      expect(decision).toEqual({
        state: { delegate: 'gpu', isProbing: true, canPersist: true, remounts: 0, cameraKey: 0 },
        write: 'gpu_pending',
        remount: false,
        escalate: false,
      });
    }
  });

  it('PENG-11 profile legacy: dùng cpu và không ghi ở boot lẫn mọi sự kiện sau', () => {
    const booted = nextDelegateDecision(null, {
      type: 'boot',
      stored: 'gpu',
      profile: 'legacy',
      override: null,
    });
    expect(booted).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: false, remounts: 0, cameraKey: 0 },
      write: null,
      remount: false,
      escalate: false,
    });

    const afterResult = nextDelegateDecision(booted.state, { type: 'first_result' });
    expect(afterResult).toEqual({ state: booted.state, write: null, remount: false, escalate: false });

    const afterTimeout = nextDelegateDecision(booted.state, { type: 'probe_timeout' });
    expect(afterTimeout).toEqual({ state: booted.state, write: null, remount: false, escalate: false });

    const afterError = nextDelegateDecision(booted.state, { type: 'error' });
    expect(afterError).toEqual({ state: booted.state, write: null, remount: false, escalate: true });
  });

  it('PENG-11 remount tối đa một lần mỗi session: lỗi lần hai escalate và giữ nguyên cameraKey', () => {
    const booted = nextDelegateDecision(null, { type: 'boot', stored: null, profile: 'v3', override: null });
    const firstErr = nextDelegateDecision(booted.state, { type: 'error' });
    expect(firstErr.remount).toBe(true);
    expect(firstErr.escalate).toBe(false);
    expect(firstErr.state.cameraKey).toBe(1);

    const secondErr = nextDelegateDecision(firstErr.state, { type: 'error' });
    expect(secondErr).toEqual({
      state: firstErr.state,
      write: null,
      remount: false,
      escalate: true,
    });
  });

  it('PENG-11 override delegate cpu/gpu dùng đúng delegate, không ghi store; override gpu vẫn lùi cpu một lần', () => {
    const overrideCpu = nextDelegateDecision(null, {
      type: 'boot',
      stored: 'gpu',
      profile: 'v3',
      override: 'cpu',
    });
    expect(overrideCpu).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: false, remounts: 0, cameraKey: 0 },
      write: null,
      remount: false,
      escalate: false,
    });

    const overrideGpu = nextDelegateDecision(null, {
      type: 'boot',
      stored: 'cpu',
      profile: 'v3',
      override: 'gpu',
    });
    expect(overrideGpu).toEqual({
      state: { delegate: 'gpu', isProbing: true, canPersist: false, remounts: 0, cameraKey: 0 },
      write: null,
      remount: false,
      escalate: false,
    });

    const confirmed = nextDelegateDecision(overrideGpu.state, { type: 'first_result' });
    expect(confirmed.state.isProbing).toBe(false);
    expect(confirmed.write).toBeNull();

    const fallback = nextDelegateDecision(overrideGpu.state, { type: 'probe_timeout' });
    expect(fallback).toEqual({
      state: { delegate: 'cpu', isProbing: false, canPersist: false, remounts: 1, cameraKey: 1 },
      write: null,
      remount: true,
      escalate: false,
    });
  });
});

describe('PENG-11: lớp lưu delegate-store (SecureStore)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('PENG-11 ghi và đọc lại đúng key pose_delegate_v1 cho gpu_pending, gpu, cpu', async () => {
    expect(await loadStoredDelegate()).toBeNull();

    for (const value of ['gpu_pending', 'gpu', 'cpu'] as const) {
      await saveStoredDelegate(value);
      expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith(POSE_DELEGATE_STORE_KEY, value);
      expect(await loadStoredDelegate()).toBe(value);
    }
  });

  it('PENG-11 giá trị lạ trong store đọc về null', async () => {
    await SecureStore.setItemAsync(POSE_DELEGATE_STORE_KEY, 'GPU');
    expect(await loadStoredDelegate()).toBeNull();

    await SecureStore.setItemAsync(POSE_DELEGATE_STORE_KEY, 'unknown_value');
    expect(await loadStoredDelegate()).toBeNull();
  });

  it('PENG-11 lỗi đọc SecureStore trả null và lỗi ghi không throw', async () => {
    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('read fail'));
    expect(await loadStoredDelegate()).toBeNull();

    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('write fail'));
    await expect(saveStoredDelegate('cpu')).resolves.toBeUndefined();
  });
});

describe('PENG-11: hook usePoseDelegate và watchdog 4 giây', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('PENG-11 store rỗng: chọn gpu, ghi gpu_pending; quá 4 giây tự lùi cpu, tăng cameraKey và ghi cpu', async () => {
    const { result } = await renderHook(() =>
      usePoseDelegate({ profile: 'v3', override: null, isCameraRunning: true }),
    );

    expect(result.current.isReady).toBe(true);
    expect(result.current.delegate).toBe('gpu');
    expect(result.current.cameraKey).toBe(0);
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('gpu_pending');

    await act(async () => {
      jest.advanceTimersByTime(GPU_PROBE_TIMEOUT_MS - 1);
    });
    expect(result.current.delegate).toBe('gpu');
    expect(result.current.cameraKey).toBe(0);

    await act(async () => {
      jest.advanceTimersByTime(1);
    });
    expect(result.current.delegate).toBe('cpu');
    expect(result.current.cameraKey).toBe(1);
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('cpu');
  });

  it('PENG-11 reportFirstResult trước 4 giây: ghi gpu và không remount khi hết 4 giây', async () => {
    const { result } = await renderHook(() =>
      usePoseDelegate({ profile: 'v3', override: null, isCameraRunning: true }),
    );
    expect(result.current.delegate).toBe('gpu');

    await act(async () => {
      jest.advanceTimersByTime(1000);
      result.current.reportFirstResult();
    });
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('gpu');

    await act(async () => {
      jest.advanceTimersByTime(GPU_PROBE_TIMEOUT_MS * 2);
    });
    expect(result.current.delegate).toBe('gpu');
    expect(result.current.cameraKey).toBe(0);
  });

  it('PENG-11 reportDetectorError lần đầu trả true (lùi cpu + remount), lần hai trả false', async () => {
    const { result } = await renderHook(() =>
      usePoseDelegate({ profile: 'v3', override: null, isCameraRunning: true }),
    );
    expect(result.current.delegate).toBe('gpu');

    let firstHandled = false;
    await act(async () => {
      firstHandled = result.current.reportDetectorError();
    });
    expect(firstHandled).toBe(true);
    expect(result.current.delegate).toBe('cpu');
    expect(result.current.cameraKey).toBe(1);
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('cpu');

    let secondHandled = true;
    await act(async () => {
      secondHandled = result.current.reportDetectorError();
    });
    expect(secondHandled).toBe(false);
    expect(result.current.delegate).toBe('cpu');
    expect(result.current.cameraKey).toBe(1);
  });

  it('PENG-11 legacy boot đồng bộ sang cpu và không đọc hay ghi SecureStore', async () => {
    const { result } = await renderHook(() =>
      usePoseDelegate({ profile: 'legacy', override: null, isCameraRunning: true }),
    );

    expect(result.current.isReady).toBe(true);
    expect(result.current.delegate).toBe('cpu');
    expect(result.current.cameraKey).toBe(0);
    expect(SecureStore.getItemAsync).not.toHaveBeenCalled();
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('PENG-11 khi camera chưa chạy thì watchdog không đếm và không lùi cpu', async () => {
    const { result } = await renderHook(() =>
      usePoseDelegate({ profile: 'v3', override: null, isCameraRunning: false }),
    );
    expect(result.current.delegate).toBe('gpu');

    await act(async () => {
      jest.advanceTimersByTime(GPU_PROBE_TIMEOUT_MS * 2);
    });
    expect(result.current.delegate).toBe('gpu');
    expect(result.current.cameraKey).toBe(0);
  });
});

describe('PENG-11: parseTrainerTuning và nối dây trong AiTrainerScreen', () => {
  let vibrate: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    resetWorkoutState();
    mockTrainerApi();
    vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
  });

  afterEach(async () => {
    vibrate.mockRestore();
    await cleanupClients();
  });

  it('PENG-11 parseTrainerTuning đọc đúng tham số hợp lệ, bỏ qua giá trị lạ và thiếu', () => {
    expect(parseTrainerTuning({})).toEqual({ profile: 'v3', delegateOverride: null, isPerf: false });
    expect(parseTrainerTuning({ profile: 'legacy', delegate: 'cpu', perf: '1' })).toEqual({
      profile: 'legacy',
      delegateOverride: 'cpu',
      isPerf: true,
    });
    expect(parseTrainerTuning({ profile: 'v3', delegate: 'gpu', perf: '0' })).toEqual({
      profile: 'v3',
      delegateOverride: 'gpu',
      isPerf: false,
    });
    expect(parseTrainerTuning({ profile: 'unknown', delegate: 'GPU', perf: 'true' })).toEqual({
      profile: 'v3',
      delegateOverride: null,
      isPerf: false,
    });
  });

  it('PENG-11 màn hình mặc định (store rỗng): camera dùng gpu, useFormat=true; khung đầu ghi gpu vào store', async () => {
    await renderTrainer();
    await pressStart();

    expect(cameraProps()).toMatchObject({ delegate: 'gpu', useFormat: true });
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('gpu_pending');

    await sendFrame(sq(1000, 170, 170));
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('gpu');
  });

  it('PENG-11 store đã lưu cpu: camera dùng cpu và useFormat=true', async () => {
    await SecureStore.setItemAsync(POSE_DELEGATE_STORE_KEY, 'cpu');
    await renderTrainer();
    await pressStart();

    expect(cameraProps()).toMatchObject({ delegate: 'cpu', useFormat: true });
  });

  it('PENG-11 route profile=legacy: camera dùng cpu, useFormat=false và không ghi SecureStore', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, profile: 'legacy' } });
    await renderTrainer();
    await pressStart();

    expect(cameraProps()).toMatchObject({ delegate: 'cpu', useFormat: false });
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('PENG-11 route delegate=cpu: camera dùng cpu, useFormat=true và không ghi SecureStore', async () => {
    mockTrainerApi({ params: { ...FREE_PARAMS, delegate: 'cpu' } });
    await renderTrainer();
    await pressStart();

    expect(cameraProps()).toMatchObject({ delegate: 'cpu', useFormat: true });
    expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
  });

  it('PENG-11 onDetectorError lần đầu tự lùi cpu không hiện lỗi camera; lần hai hiện "Không mở được camera"', async () => {
    await renderTrainer();
    await pressStart();

    expect(cameraProps().delegate).toBe('gpu');
    const callsBefore = mockedCamera.mock.calls.length;

    await act(async () => {
      cameraProps().onDetectorError?.('gpu init failed');
    });
    expect(screen.queryByText(CAMERA_ERROR_TEXT)).toBeNull();
    expect(mockedCamera.mock.calls.length).toBeGreaterThan(callsBefore);
    expect(cameraProps().delegate).toBe('cpu');
    expect(await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY)).toBe('cpu');

    await act(async () => {
      cameraProps().onDetectorError?.('cpu init failed');
    });
    expect(await screen.findByText(CAMERA_ERROR_TEXT, {}, WAIT)).toBeTruthy();
  });
});
