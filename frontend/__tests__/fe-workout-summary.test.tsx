import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import WorkoutSummaryScreen from '@/screens/workout/WorkoutSummaryScreen';
import { getMe } from '@/services/auth';
import { getSession, predictRecovery } from '@/services/workout';

import {
  apiError,
  cleanupClients,
  DEMO_ME,
  fakeDateOnly,
  flushPromises,
  neverResolves,
  NOW_Z,
  OTHER_ME,
  PREDICT_DONE,
  PREDICT_EMPTY,
  renderWithClient,
  resetWorkoutState,
  WS_CUR,
  WS_DONE,
} from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test; mock trong file test theo spec §5 (không sửa jest.setup.ts).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedParams = jest.mocked(useLocalSearchParams);
const mockedGetSession = jest.mocked(getSession);
const mockedPredict = jest.mocked(predictRecovery);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const CHEST_LINE = 'Ngực: hồi phục sau khoảng 60 giờ';
const PREDICT_FAILED = 'Chưa cập nhật được trạng thái phục hồi';
const WAIT = { timeout: 5000 };

function renderSummary() {
  return renderWithClient(<WorkoutSummaryScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  // NOW_Z cho mọi test: số giờ hồi phục tính theo mốc UTC, không phụ thuộc múi giờ máy (spec §5).
  fakeDateOnly(NOW_Z);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedParams.mockReturnValue({ id: 'ws-cur' });
  mockedGetSession.mockReset().mockResolvedValue(WS_DONE);
  // `mockReset` xoá cả hàng đợi `…Once` còn thừa của test trước (`clearAllMocks` không xoá).
  mockedPredict.mockReset().mockResolvedValue(PREDICT_DONE);
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Tổng kết buổi tập (spec §2.2 "Tổng kết")', () => {
  it('FEWO-23 (a) hiện số liệu, gọi dự đoán đúng 1 lần kể cả khi render lại, hiện phục hồi và invalidate ["recovery"]', async () => {
    const { client, rerender } = await renderSummary();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    expect(await screen.findByText('Hoàn thành!', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Push – Ngực/Vai/Tay sau')).toBeTruthy();
    expect(screen.getByText('52 phút')).toBeTruthy();
    expect(screen.getByText('1.440 kg')).toBeTruthy();
    expect(screen.getByText('3 hiệp')).toBeTruthy();
    expect(screen.getByText('24 rep')).toBeTruthy();
    expect(screen.queryByText(/250/)).toBeNull();

    await rerender(<WorkoutSummaryScreen />);

    expect(await screen.findByText(CHEST_LINE, {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Phục hồi cơ')).toBeTruthy();
    expect(screen.getByText('Tay sau: hồi phục sau khoảng 36 giờ')).toBeTruthy();
    expect(screen.getByText('Vai trước: hồi phục sau khoảng 30 giờ')).toBeTruthy();
    expect(mockedPredict).toHaveBeenCalledTimes(1);
    expect(mockedPredict).toHaveBeenCalledWith('ws-cur');
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['recovery'] }), WAIT);
    expect(mockedGetSession).toHaveBeenCalledWith('ws-cur');
    expect(screen.queryByText(/250/)).toBeNull();
  });

  it('FEWO-23 (b) me imperial: khối lượng "3.174,7 lb"; "Về trang chủ" gọi router.replace("/")', async () => {
    mockedGetMe.mockResolvedValue(OTHER_ME);
    await renderSummary();

    expect(await screen.findByText('3.174,7 lb', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText('1.440 kg')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Về trang chủ' }));

    expect(router.replace).toHaveBeenCalledWith('/');
  });
});

describe('Tổng kết: lỗi và trạng thái (spec §2.2 "Tổng kết", §2.4)', () => {
  it('FEWO-24 (a) đang tải buổi tập: có "Đang tải..."', async () => {
    mockedGetSession.mockReturnValue(neverResolves());
    await renderSummary();
    // Cho `/auth/me` trả về trong act: màn vẫn chờ buổi tập.
    await flushPromises();

    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(mockedPredict).not.toHaveBeenCalled();
  });

  it('FEWO-24 (a) 404 workout_session_not_found: "Không tìm thấy buổi tập", "Về trang chủ" về "/"', async () => {
    mockedGetSession.mockRejectedValue(apiError(404, 'workout_session_not_found'));
    await renderSummary();

    expect(await screen.findByText('Không tìm thấy buổi tập', {}, WAIT)).toBeTruthy();
    expect(mockedPredict).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Về trang chủ' }));
    expect(router.replace).toHaveBeenCalledWith('/');
  });

  it('FEWO-24 (b) dự đoán lỗi 503: thông điệp và "Thử lại", chưa invalidate; bấm thì gọi lần 2 và hiện kết quả', async () => {
    mockedPredict.mockRejectedValueOnce(apiError(503, 'service_unavailable')).mockResolvedValueOnce(PREDICT_DONE);
    const { client } = await renderSummary();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    expect(await screen.findByText(PREDICT_FAILED, {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Hoàn thành!')).toBeTruthy();
    expect(mockedPredict).toHaveBeenCalledTimes(1);
    expect(invalidate).not.toHaveBeenCalledWith({ queryKey: ['recovery'] });

    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText(CHEST_LINE, {}, WAIT)).toBeTruthy();
    expect(mockedPredict).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(PREDICT_FAILED)).toBeNull();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['recovery'] }), WAIT);
  });

  it('FEWO-24 (c) dự đoán rỗng: "Buổi tập chưa có hiệp tính tải phục hồi"', async () => {
    mockedPredict.mockResolvedValue(PREDICT_EMPTY);
    await renderSummary();

    expect(await screen.findByText('Buổi tập chưa có hiệp tính tải phục hồi', {}, WAIT)).toBeTruthy();
    expect(mockedPredict).toHaveBeenCalledTimes(1);
  });

  it('FEWO-24 (d) buổi abandoned: "Buổi tập đã huỷ", không gọi predictRecovery', async () => {
    mockedGetSession.mockResolvedValue({ ...WS_DONE, status: 'abandoned' });
    await renderSummary();

    expect(await screen.findByText('Buổi tập đã huỷ', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Push – Ngực/Vai/Tay sau')).toBeTruthy();
    expect(screen.queryByText('Phục hồi cơ')).toBeNull();
    expect(mockedPredict).not.toHaveBeenCalled();
  });

  it('FEWO-24 (e) buổi in_progress: chuyển sang "/workout/session/ws-cur", không gọi predictRecovery', async () => {
    mockedGetSession.mockResolvedValue(WS_CUR);
    await renderSummary();

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/session/ws-cur'), WAIT);
    expect(screen.queryByText('Hoàn thành!')).toBeNull();
    expect(mockedPredict).not.toHaveBeenCalled();
  });
});
