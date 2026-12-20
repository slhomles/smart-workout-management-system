import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Vibration } from 'react-native';

import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';

import { makePoseAnalysis, ME_AI, NOBODY, SAVED_SET, sq } from '../test-utils/fe-ai-trainer-fixtures';
import {
  button,
  cameraProps,
  finishSeq,
  mockSessionMode,
  mockTrainerApi,
  pressStart,
  renderSessionSummary,
  renderTrainer,
  runToTracking,
  sendFrame,
  START_LABEL,
  WAIT,
} from '../test-utils/fe-ai-trainer-screen';
import { cleanupClients, meWithout, resetWorkoutState } from '../test-utils/fe-workout-fixtures';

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
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(30_000);

// Chuỗi kỳ vọng chép nguyên từ spec fe-ai-trainer §2.2, §5.
const CONFIRM = 'Bỏ kết quả hiệp này?';
const NOT_READY = 'Lùi lại để toàn thân lọt vào khung hình';
const FREE_NOTICE = 'Kết quả chưa được lưu. Mở AI từ một hiệp trong buổi tập để lưu vào sổ tập.';
const NO_REP = 'Chưa đếm được rep nào, hiệp không được lưu';
const SUMMARY_TEXTS = [
  '3 rep',
  '84,6 % đúng form',
  'Đủ biên độ 66,7 %',
  'Tempo TB: Xuống 0,8 s • Lên 0,7 s',
  'Cong lưng dưới • 1 lần',
  'Xuống chưa đủ sâu • 1 lần',
  FREE_NOTICE,
];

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

describe('Tổng kết chế độ tự do (spec fe-ai-trainer §2.2 "Giai đoạn summary", "Bỏ kết quả")', () => {
  it('AITR-15 Dừng: tắt camera, hiện chỉ số và lỗi gộp, không lưu; "Tập lại" hỏi trước khi bỏ kết quả', async () => {
    // Thông báo "chưa được lưu" chỉ còn khi thiếu `workout:manage_own` (spec fe-ai-free-save §2.1 "Quyền").
    mockTrainerApi({ me: meWithout('workout:manage_own', ME_AI) });
    await renderTrainer();
    await runToTracking();
    await finishSeq();

    expect(cameraProps().isActive).toBe(false);
    for (const text of SUMMARY_TEXTS) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByLabelText('Mức tạ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu hiệp' })).toBeNull();
    expect(createAiSet).not.toHaveBeenCalled();
    expect(createPoseAnalysis).not.toHaveBeenCalled();

    await fireEvent.press(button('Tập lại'));
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    await fireEvent.press(button('Ở lại'));
    expect(screen.queryByText(CONFIRM)).toBeNull();
    expect(screen.getByText('3 rep')).toBeTruthy();
    expect(cameraProps().isActive).toBe(false);

    await fireEvent.press(button('Tập lại'));
    await fireEvent.press(button('Bỏ kết quả'));
    expect(screen.queryByText(CONFIRM)).toBeNull();
    expect(screen.queryByText('3 rep')).toBeNull();
    expect(screen.getByText(NOT_READY)).toBeTruthy();
    expect(cameraProps().isActive).toBe(true);

    // Phiên mới: căn chỉnh lại xong thì số rep bắt đầu từ 0.
    for (const t of [30000, 31000, 32000, 33000]) await sendFrame(sq(t, 170, 170));
    expect(screen.getByText('0')).toBeTruthy();
    expect(button('Dừng')).toBeTruthy();
    expect(createAiSet).not.toHaveBeenCalled();
  });

  it('AITR-15 chế độ tự do có nút "Quay lại" trong tổng kết; bấm thì hỏi trước khi rời màn', async () => {
    await renderTrainer();
    await runToTracking();
    await finishSeq();

    expect(screen.getAllByRole('button', { name: 'Quay lại' })).toHaveLength(2);
    await fireEvent.press(screen.getAllByRole('button', { name: 'Quay lại' })[1]!);
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
    await fireEvent.press(button('Bỏ kết quả'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

describe('Không đếm được rep (spec fe-ai-trainer §2.2 "rep_count = 0", §6 ý 2)', () => {
  it('AITR-20 chỉ báo không lưu và nút "Tập lại"; không có ô mức tạ, không gọi API', async () => {
    mockSessionMode();
    await renderTrainer();
    await runToTracking();
    await sendFrame(NOBODY(10000));
    await sendFrame(sq(10500, 150, 170));
    await fireEvent.press(button('Dừng'));

    expect(screen.getByText(NO_REP)).toBeTruthy();
    expect(button('Tập lại')).toBeTruthy();
    expect(screen.queryByLabelText('Mức tạ')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu hiệp' })).toBeNull();
    expect(screen.queryByText('0 rep')).toBeNull();
    expect(screen.queryByText('Không phát hiện lỗi tư thế')).toBeNull();
    expect(createAiSet).not.toHaveBeenCalled();
    expect(createPoseAnalysis).not.toHaveBeenCalled();
  });
});

describe('Trợ năng và rời màn (spec fe-ai-trainer §2.2 "Bỏ kết quả"; frontend-standards §10.1, §10.2)', () => {
  it('AITR-22 (a) nút icon tìm được bằng nhãn; "Đổi camera" sang camera sau; "Dừng" là button', async () => {
    await renderTrainer();
    await runToTracking();

    expect(screen.getByLabelText('Quay lại')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Đổi camera'));
    expect(cameraProps().facing).toBe('back');
    expect(button('Dừng')).toBeTruthy();
  });

  it('AITR-22 (b) "Quay lại" khi đang tracking: hỏi; "Ở lại" không rời, "Bỏ kết quả" thì rời màn', async () => {
    await renderTrainer();
    await runToTracking();

    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    await fireEvent.press(button('Ở lại'));
    expect(screen.queryByText(CONFIRM)).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
    expect(button('Dừng')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Quay lại'));
    await fireEvent.press(button('Bỏ kết quả'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('AITR-22 (c) ở intro "Quay lại" rời màn ngay, không hỏi; nút bắt đầu là button', async () => {
    await renderTrainer();
    expect(await screen.findByRole('button', { name: START_LABEL }, WAIT)).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(CONFIRM)).toBeNull();
  });

  it('AITR-22 (c) khi đang căn chỉnh "Quay lại" rời màn ngay, không hỏi', async () => {
    await renderTrainer();
    await pressStart();

    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(CONFIRM)).toBeNull();
  });

  it('AITR-22 (d) chế độ hiệp: chưa lưu thì "Quay lại" hỏi; đã lưu hiệp thì rời màn ngay', async () => {
    mockSessionMode();
    jest.mocked(createAiSet).mockResolvedValue(SAVED_SET);
    jest.mocked(createPoseAnalysis).mockResolvedValue(makePoseAnalysis({ set_id: 101 }));
    await renderSessionSummary();

    expect(button('Lưu hiệp')).toBeTruthy();
    expect(button('Tập lại')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(screen.getByText(CONFIRM)).toBeTruthy();
    await fireEvent.press(button('Ở lại'));

    await fireEvent.press(button('Lưu hiệp'));
    expect(await screen.findByText('Đã lưu hiệp 3', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Quay lại'));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(CONFIRM)).toBeNull();
  });
});
