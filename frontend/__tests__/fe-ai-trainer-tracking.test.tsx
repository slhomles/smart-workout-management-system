import { act, fireEvent, screen } from '@testing-library/react-native';
import { Vibration } from 'react-native';

import { PoseCamera, useCameraAccess } from '@/screens/ai-trainer/camera';
import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';

import { NOBODY, sq } from '../test-utils/fe-ai-trainer-fixtures';
import {
  button,
  cameraProps,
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
// Camera native và MediaPipe không chạy trong jest: thay nguyên module (spec fe-ai-trainer §5, §6 ý 5).
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
// Chỉ `getPoseRules` là giả (trả `TR`, đặt trong `mockTrainerApi`); `canUseAiTrainer` dùng bảng luật thật.
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(20_000);

// Chuỗi kỳ vọng chép nguyên từ spec fe-ai-trainer §2.2, §5.
const NOT_READY = 'Lùi lại để toàn thân lọt vào khung hình';
const READY = 'Đã thấy toàn thân';
const BACK_ROUNDING = 'Cong lưng dưới';
const SHALLOW = 'Xuống chưa đủ sâu';

const mockedCamera = jest.mocked(PoseCamera);
let vibrate: jest.SpyInstance;

/** Số lần `Vibration.vibrate(ms)`. */
function vibrateCount(ms: number): number {
  return vibrate.mock.calls.filter(([pattern]) => pattern === ms).length;
}

/** Vòng đếm ngược của `CountdownRing` (nhãn "Còn {n} giây"). */
function queryRing() {
  return screen.queryByLabelText(/^Còn \d+ giây$/);
}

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

describe('Quyền camera và lỗi camera (spec fe-ai-trainer §2.2 "Giai đoạn camera")', () => {
  it('AITR-12 (a) đang kiểm tra quyền: LoadingState, chưa render PoseCamera', async () => {
    jest.mocked(useCameraAccess).mockReturnValue({ status: 'checking', request: jest.fn(), openSettings: jest.fn() });
    await renderTrainer();
    await pressStart();

    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(mockedCamera).not.toHaveBeenCalled();
  });

  it('AITR-12 (b) bị từ chối: báo cần quyền, "Cấp quyền camera" và "Mở cài đặt" gọi đúng hàm', async () => {
    const request = jest.fn(async () => undefined);
    const openSettings = jest.fn();
    jest.mocked(useCameraAccess).mockReturnValue({ status: 'denied', request, openSettings });
    await renderTrainer();
    await pressStart();

    expect(screen.getByText('Cần quyền camera để AI đếm rep và chỉnh tư thế')).toBeTruthy();
    await fireEvent.press(button('Cấp quyền camera'));
    await fireEvent.press(button('Mở cài đặt'));
    expect(request).toHaveBeenCalledTimes(1);
    expect(openSettings).toHaveBeenCalledTimes(1);
    expect(mockedCamera).not.toHaveBeenCalled();
  });

  it('AITR-12 (c) có quyền: PoseCamera camera trước đang chạy; lỗi camera thì báo, "Thử lại" mở lại camera', async () => {
    await renderTrainer();
    await pressStart();

    expect(cameraProps()).toMatchObject({ facing: 'front', isActive: true });
    await act(async () => {
      cameraProps().onError('x');
    });
    expect(await screen.findByText('Không mở được camera', {}, WAIT)).toBeTruthy();
    const callsBeforeRetry = mockedCamera.mock.calls.length;

    await fireEvent.press(button('Thử lại'));
    expect(mockedCamera.mock.calls.length).toBeGreaterThan(callsBeforeRetry);
    expect(cameraProps()).toMatchObject({ facing: 'front', isActive: true });
    expect(screen.queryByText('Không mở được camera')).toBeNull();
    expect(screen.getByText(NOT_READY)).toBeTruthy();
  });
});

describe('Căn chỉnh và đếm ngược (spec fe-ai-trainer §2.2 "Giai đoạn aligning")', () => {
  it('AITR-13 đếm 3-2-1 khi thấy toàn thân, mất người thì đếm lại, xong thì sang tracking', async () => {
    await renderTrainer();
    await pressStart();

    await sendFrame(NOBODY(5000));
    expect(screen.getByText(NOT_READY)).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
    expect(queryRing()).toBeNull();

    await sendFrame(sq(6000, 170, 170));
    expect(screen.getByText(READY)).toBeTruthy();
    expect(screen.getByText('3')).toBeTruthy();
    await sendFrame(sq(7000, 170, 170));
    expect(screen.getByText('2')).toBeTruthy();
    await sendFrame(sq(8000, 170, 170));
    expect(screen.getByText('1')).toBeTruthy();

    await sendFrame(NOBODY(8500));
    expect(screen.getByText(NOT_READY)).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
    await sendFrame(sq(9000, 170, 170));
    expect(screen.getByText('3')).toBeTruthy();

    await sendFrame(sq(12000, 170, 170));
    expect(screen.getByText('0')).toBeTruthy();
    expect(button('Dừng')).toBeTruthy();
    expect(queryRing()).toBeNull();
    expect(screen.queryByText(READY)).toBeNull();
    expect(screen.queryByText(NOT_READY)).toBeNull();
  });
});

describe('Tracking theo thời gian thực (spec fe-ai-trainer §2.2 "Giai đoạn tracking")', () => {
  it('AITR-14 đếm rep, tempo, banner lỗi và rung theo SEQ F2–F13; không gọi API ghi', async () => {
    await renderTrainer();
    await runToTracking();

    await sendSeq(2, 6);
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('Xuống 1 s • Lên 0,5 s')).toBeTruthy();
    expect(vibrate).toHaveBeenCalledWith(80);
    expect(vibrateCount(300)).toBe(0);

    await sendSeq(7, 7);
    expect(screen.getByText(BACK_ROUNDING)).toBeTruthy();
    expect(vibrateCount(300)).toBe(1);
    await sendSeq(8, 8);
    expect(vibrateCount(300)).toBe(1);
    await sendSeq(9, 9);
    expect(screen.queryByText(BACK_ROUNDING)).toBeNull();
    await sendSeq(10, 10);
    expect(screen.getByText('2')).toBeTruthy();

    await sendSeq(11, 13);
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText(SHALLOW)).toBeTruthy();
    expect(vibrateCount(300)).toBe(2);
    expect(vibrateCount(80)).toBe(3);
    expect(createAiSet).not.toHaveBeenCalled();
    expect(createPoseAnalysis).not.toHaveBeenCalled();
  });

  it('"Đổi camera" đổi sang camera sau; "Dừng" tắt camera và hiện số rep tổng kết', async () => {
    await renderTrainer();
    await runToTracking();
    await sendSeq(2, 6);

    await fireEvent.press(screen.getByLabelText('Đổi camera'));
    expect(cameraProps().facing).toBe('back');
    await fireEvent.press(button('Dừng'));
    expect(cameraProps().isActive).toBe(false);
    expect(screen.getByText('1 rep')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dừng' })).toBeNull();
    // Khung về muộn sau "Dừng" bị bỏ qua.
    await sendSeq(7, 10);
    expect(screen.getByText('1 rep')).toBeTruthy();
    expect(vibrateCount(300)).toBe(0);
  });
});
