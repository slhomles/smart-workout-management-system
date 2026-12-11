/**
 * Test tích hợp phản hồi AI trên màn `AiTrainerScreen` (spec fe-ai-trainer-ux-v3 §2.2, §2.3, §5: AIUX-04, AIUX-05).
 * Giả lập `expo-speech` và `expo-keep-awake` trong file test bằng `jest.doMock` + `jest.isolateModules`
 * (theo mẫu `__tests__/fe-ai-trainer-ux-v3-adapters.test.ts`, không sửa `jest.setup.ts`).
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Vibration } from 'react-native';

import * as keepAwakeModule from '@/screens/ai-trainer/feedback/keep-awake';
import { TRAINER_KEEP_AWAKE_TAG, type KeepAwakeAdapter } from '@/screens/ai-trainer/feedback/keep-awake';
import * as speechModule from '@/screens/ai-trainer/feedback/speech';
import type { SpeechAdapter } from '@/screens/ai-trainer/feedback/speech';
import { AI_TRAINER_MUTED_KEY } from '@/screens/ai-trainer/feedback/useMutePreference';
import type { ExerciseRule } from '@/utils/pose';

import { sq, TR } from '../test-utils/fe-ai-trainer-fixtures';
import {
  button,
  mockTrainerApi,
  pressStart,
  renderTrainer,
  runToTracking,
  sendFrame,
  sendSeq,
  WAIT,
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

const BACK_ROUNDING = 'Cong lưng dưới';
const KNEE_VALGUS = 'Gối chụm vào trong';
const NO_VI_VOICE_RE = /tiếng Việt/i;

const mockSpeech = {
  speak: jest.fn(),
  stop: jest.fn(() => Promise.resolve()),
  getAvailableVoicesAsync: jest.fn(async () => [{ language: 'vi-VN' }]),
};
const mockKeepAwake = {
  activateKeepAwakeAsync: jest.fn(async () => undefined),
  deactivateKeepAwake: jest.fn(async () => undefined),
};

/** Luật test có đồng thời 1 lỗi `critical` (hip < 40) và 1 lỗi `warning` (hip < 100) để kiểm tra banner 1 lỗi. */
const DUAL_RULE: ExerciseRule = {
  ...TR,
  checks: [
    ...TR.checks,
    {
      mistake_code: 'SQUAT_KNEE_VALGUS',
      joint: ['shoulder', 'hip', 'knee'],
      min_deg: 100,
      max_deg: null,
      phases: ['eccentric', 'bottom', 'concentric'],
      severity: 'warning',
    },
  ],
};

function createIsolatedSpeech(factory: () => unknown): SpeechAdapter {
  let adapter!: SpeechAdapter;
  jest.isolateModules(() => {
    jest.doMock('expo-speech', factory);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lại module trong jest.isolateModules để test nhánh require native.
    const mod = require('@/screens/ai-trainer/feedback/speech') as typeof speechModule;
    adapter = mod.createSpeechAdapter();
  });
  return adapter;
}

function createIsolatedKeepAwake(factory: () => unknown): KeepAwakeAdapter {
  let adapter!: KeepAwakeAdapter;
  jest.isolateModules(() => {
    jest.doMock('expo-keep-awake', factory);
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lại module trong jest.isolateModules để test nhánh require native.
    const mod = require('@/screens/ai-trainer/feedback/keep-awake') as typeof keepAwakeModule;
    adapter = mod.createKeepAwakeAdapter();
  });
  return adapter;
}

let vibrate: jest.SpyInstance;
let speechAdapterSpy: jest.SpyInstance;
let keepAwakeAdapterSpy: jest.SpyInstance;

function vibrateCount(ms: number): number {
  return vibrate.mock.calls.filter(([pattern]) => pattern === ms).length;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockTrainerApi();
  mockSpeech.getAvailableVoicesAsync.mockResolvedValue([{ language: 'vi-VN' }]);
  speechAdapterSpy = jest
    .spyOn(speechModule, 'createSpeechAdapter')
    .mockImplementation(() => createIsolatedSpeech(() => mockSpeech));
  keepAwakeAdapterSpy = jest
    .spyOn(keepAwakeModule, 'createKeepAwakeAdapter')
    .mockImplementation(() => createIsolatedKeepAwake(() => mockKeepAwake));
  vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
});

afterEach(async () => {
  speechAdapterSpy.mockRestore();
  keepAwakeAdapterSpy.mockRestore();
  vibrate.mockRestore();
  await cleanupClients();
});

describe('Phản hồi giọng nói, tắt tiếng và banner một lời nhắc (spec fe-ai-trainer-ux-v3 §2.2, §2.3, §5)', () => {
  it('AIUX-04 bấm "Tắt tiếng" không gọi speak, có label & accessibilityState và khôi phục qua SecureStore khi mount lại', async () => {
    const firstView = await renderTrainer();
    await runToTracking();

    // Đếm ngược 3-2-1 và "Bắt đầu" đã gọi Speech.speak với ngôn ngữ vi-VN.
    expect(mockSpeech.speak).toHaveBeenCalledWith(
      'Bắt đầu',
      expect.objectContaining({ language: 'vi-VN' }),
    );

    const muteBtn = screen.getByRole('button', { name: 'Tắt tiếng' });
    expect(muteBtn.props.accessibilityState).toEqual(expect.objectContaining({ checked: false }));

    await fireEvent.press(muteBtn);

    expect(mockSpeech.stop).toHaveBeenCalled();
    expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith(AI_TRAINER_MUTED_KEY, 'true');
    const unmuteBtn = screen.getByRole('button', { name: 'Bật tiếng' });
    expect(unmuteBtn.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }));

    // Khi đang tắt tiếng: có lỗi vẫn hiện banner và rung, nhưng KHÔNG gọi speak.
    mockSpeech.speak.mockClear();
    await sendSeq(2, 7);
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    expect(vibrateCount(300)).toBe(1);
    expect(mockSpeech.speak).not.toHaveBeenCalled();

    // Unmount rồi mount lại: khôi phục trạng thái tắt tiếng từ SecureStore giả.
    await firstView.unmount();
    await cleanupClients();
    mockSpeech.speak.mockClear();

    await renderTrainer();
    await pressStart();

    const restoredBtn = await screen.findByRole('button', { name: 'Bật tiếng' }, WAIT);
    expect(restoredBtn.props.accessibilityState).toEqual(expect.objectContaining({ checked: true }));

    for (const t of [6000, 7000, 8000, 9000]) await sendFrame(sq(t, 170, 170));
    await sendSeq(2, 7);
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    expect(mockSpeech.speak).not.toHaveBeenCalled();

    // Bật tiếng lại: scheduler không bị kẹt trạng thái đang nói, lời nhắc rep tiếp theo được phát.
    await fireEvent.press(restoredBtn);
    expect(screen.getByRole('button', { name: 'Tắt tiếng' }).props.accessibilityState).toEqual(
      expect.objectContaining({ checked: false }),
    );
    expect(SecureStore.setItemAsync).toHaveBeenLastCalledWith(AI_TRAINER_MUTED_KEY, 'false');

    await sendSeq(8, 10);
    expect(mockSpeech.speak).toHaveBeenCalledWith('2', expect.objectContaining({ language: 'vi-VN' }));
  });

  it('chỉ hiện một lỗi ưu tiên cao nhất trên banner và cập nhật sau BANNER_MIN_MS dù khung bị throttle', async () => {
    mockTrainerApi({ rule: DUAL_RULE });
    await renderTrainer();
    await runToTracking();

    // Khung có đồng thời critical (hip = 35 < 40) và warning (hip = 35 < 100) -> chỉ hiện critical.
    await sendFrame(sq(10000, 150, 35));
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    expect(screen.queryByText(KNEE_VALGUS)).toBeNull();

    // Critical hết nhưng warning còn (hip = 60: >= 40 và < 100), mới qua 500 ms (< 1200 ms) -> giữ critical.
    await sendFrame(sq(10500, 140, 60));
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    expect(screen.queryByText(KNEE_VALGUS)).toBeNull();

    // Khung 11200 ms bị publish-gate throttle sau khung 11160 ms (cùng tập lỗi), nhưng banner vẫn đổi sang warning.
    await sendFrame(sq(11160, 140, 60));
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    await sendFrame(sq(11200, 140, 60));
    expect(screen.getByText(KNEE_VALGUS)).toBeTruthy();
    expect(screen.queryByText(BACK_ROUNDING)).toBeNull();
  });

  it('nói tiếp số rep xếp hàng sau callback onDone và báo nhẹ khi thiếu giọng vi-VN (rung vẫn hoạt động)', async () => {
    mockSpeech.getAvailableVoicesAsync.mockResolvedValueOnce([{ language: 'en-US' }]);
    await renderTrainer();
    await runToTracking();

    // Thông báo thiếu giọng tiếng Việt hiện nhẹ trên overlay; chỉ hỏi danh sách giọng 1 lần.
    await waitFor(() => {
      expect(screen.getByText(NO_VI_VOICE_RE)).toBeTruthy();
    });
    expect(mockSpeech.getAvailableVoicesAsync).toHaveBeenCalledTimes(1);

    // Cho lời nhắc "Bắt đầu" kết thúc, rồi gửi F2–F7 (F7 có lỗi critical -> gọi speak với callback onDone).
    const startCallbacks = mockSpeech.speak.mock.calls.at(-1)?.[1] as { onDone?: () => void } | undefined;
    await act(async () => {
      startCallbacks?.onDone?.();
    });

    await sendSeq(2, 7);
    expect(vibrateCount(300)).toBe(1);
    const mistakeCall = mockSpeech.speak.mock.calls.at(-1);
    expect(mistakeCall?.[0]).toBe('Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.');
    const mistakeCallbacks = mistakeCall?.[1] as { onDone?: () => void } | undefined;

    // Rep 2 xong trong lúc lời nhắc lỗi đang phát -> chưa nói ngay; onDone chạy -> nhả số "2".
    mockSpeech.speak.mockClear();
    await sendSeq(8, 10);
    expect(mockSpeech.speak).not.toHaveBeenCalled();

    await act(async () => {
      mistakeCallbacks?.onDone?.();
    });
    expect(mockSpeech.speak).toHaveBeenCalledWith('2', expect.objectContaining({ language: 'vi-VN' }));
  });
});

describe('Keep-awake và an toàn khi adapter native lỗi (spec fe-ai-trainer-ux-v3 §2.2, §5)', () => {
  it('AIUX-05 keep-awake bật khi vào camera, tắt khi sang tổng kết và tắt khi unmount', async () => {
    const view1 = await renderTrainer();
    // Ở intro chưa bật keep-awake.
    await screen.findByRole('button', { name: 'Bắt đầu tập với AI' }, WAIT);
    expect(mockKeepAwake.activateKeepAwakeAsync).not.toHaveBeenCalled();

    // Vào camera -> bật keep-awake với tag ai-trainer.
    await runToTracking();
    expect(mockKeepAwake.activateKeepAwakeAsync).toHaveBeenCalledWith(TRAINER_KEEP_AWAKE_TAG);
    expect(mockKeepAwake.deactivateKeepAwake).not.toHaveBeenCalled();

    // Bấm "Dừng" sang tổng kết -> tắt keep-awake và dừng giọng nói.
    await fireEvent.press(button('Dừng'));
    expect(mockKeepAwake.deactivateKeepAwake).toHaveBeenCalledWith(TRAINER_KEEP_AWAKE_TAG);
    expect(mockSpeech.stop).toHaveBeenCalled();

    await view1.unmount();
    await cleanupClients();

    // Phiên thứ hai: vào camera rồi unmount trực tiếp (không bấm "Dừng") -> vẫn tắt keep-awake.
    mockKeepAwake.activateKeepAwakeAsync.mockClear();
    mockKeepAwake.deactivateKeepAwake.mockClear();

    const view2 = await renderTrainer();
    await pressStart();
    expect(mockKeepAwake.activateKeepAwakeAsync).toHaveBeenCalledWith(TRAINER_KEEP_AWAKE_TAG);
    expect(mockKeepAwake.deactivateKeepAwake).not.toHaveBeenCalled();

    await view2.unmount();
    expect(mockKeepAwake.deactivateKeepAwake).toHaveBeenCalledWith(TRAINER_KEEP_AWAKE_TAG);
  });

  it('AIUX-05 require expo-speech và expo-keep-awake ném lỗi: màn không crash và nút tắt tiếng ẩn', async () => {
    const unavailableSpeech = createIsolatedSpeech(() => {
      throw new Error('native speech missing');
    });
    const unavailableKeepAwake = createIsolatedKeepAwake(() => {
      throw new Error('native keep-awake missing');
    });

    expect(unavailableSpeech.isAvailable).toBe(false);
    expect(unavailableKeepAwake.isAvailable).toBe(false);

    speechAdapterSpy.mockReturnValue(unavailableSpeech);
    keepAwakeAdapterSpy.mockReturnValue(unavailableKeepAwake);

    const view = await renderTrainer();
    await runToTracking();

    // Adapter speech không khả dụng -> ẩn nút tắt tiếng hoàn toàn.
    expect(screen.queryByLabelText('Tắt tiếng')).toBeNull();
    expect(screen.queryByLabelText('Bật tiếng')).toBeNull();

    // Vẫn nhận khung, hiện banner một lỗi, đếm rep và chuyển tổng kết bình thường.
    await sendSeq(2, 7);
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    await sendSeq(8, 13);
    expect(screen.getByText('3')).toBeTruthy();

    await fireEvent.press(button('Dừng'));
    expect(screen.getByText('3 rep')).toBeTruthy();

    await view.unmount();
  });
});
