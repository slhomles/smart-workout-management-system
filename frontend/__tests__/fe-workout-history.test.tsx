import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HistorySection } from '@/screens/dashboard/HistorySection';
import SessionDetailScreen from '@/screens/workout/SessionDetailScreen';
import { formatSessionDateTime, formatSessionMeta } from '@/screens/workout/workout-format';
import WorkoutHistoryScreen from '@/screens/workout/WorkoutHistoryScreen';
import WorkoutSummaryScreen from '@/screens/workout/WorkoutSummaryScreen';
import { getMe } from '@/services/auth';
import { getSession, listSessions, predictRecovery } from '@/services/workout';
import type { WeekProgress } from '@/types/dashboard';
import type { WorkoutSession } from '@/types/workout';

import {
  apiError,
  BENCH,
  cleanupClients,
  DEMO_ME,
  exerciseSet,
  INCLINE,
  meWithout,
  networkError,
  page,
  PREDICT_DONE,
  renderWithClient,
  resetWorkoutState,
  sessionExercise,
  toSummary,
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
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedParams = jest.mocked(useLocalSearchParams);
const mockedGetSession = jest.mocked(getSession);
const mockedListSessions = jest.mocked(listSessions);
const mockedPredict = jest.mocked(predictRecovery);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout-history (không dùng lại hằng của code).
const HISTORY_BUTTON = 'Xem lịch sử buổi tập';
const NO_PERMISSION = 'Bạn không có quyền dùng tính năng tập luyện';
const WAIT = { timeout: 5000 };

const DONE_SUMMARY = { ...toSummary(WS_DONE), id: 'ws-done', name: 'Buổi ngực' };
const ABANDONED_SUMMARY = { ...toSummary(WS_DONE), id: 'ws-abandoned', name: null, status: 'abandoned' as const };
const CUR_SUMMARY = toSummary(WS_CUR);

const WS_DETAIL: WorkoutSession = {
  ...WS_DONE,
  id: 'ws-done',
  session_rpe: 8,
  notes: 'Ổn',
  exercises: [
    sessionExercise({
      id: 'se-1',
      exercise: BENCH,
      order_no: 1,
      sets: [exerciseSet({ id: 2, set_no: 2, reps: 8, weight_kg: 60 }), exerciseSet({ id: 1, set_no: 1, reps: 8, weight_kg: 60 })],
    }),
    sessionExercise({ id: 'se-2', exercise: INCLINE, order_no: 2 }),
  ],
};

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedListSessions.mockReset().mockResolvedValue(page([DONE_SUMMARY, ABANDONED_SUMMARY]));
  mockedGetSession.mockReset().mockResolvedValue(WS_DETAIL);
  mockedPredict.mockReset().mockResolvedValue(PREDICT_DONE);
  mockedParams.mockReturnValue({ id: 'ws-done' });
});

afterEach(async () => {
  await cleanupClients();
});

describe('Hàm định dạng lịch sử (spec §2.4)', () => {
  it('FEWH-01 ngày giờ địa phương dd/mm/yyyy HH:mm, meta bỏ vế phút khi null, chuỗi sai giữ nguyên', () => {
    // Dựng mốc bằng giờ địa phương để kết quả không phụ thuộc múi giờ của máy chạy test.
    const iso = new Date(2026, 10, 26, 9, 5).toISOString();
    expect(formatSessionDateTime(iso)).toBe('26/11/2026 09:05');
    expect(formatSessionDateTime('không phải ngày')).toBe('không phải ngày');
    const base = { started_at: iso, completed_set_count: 3 };
    expect(formatSessionMeta({ ...base, duration_minutes: 52.4 })).toBe('26/11/2026 09:05 • 52 phút • 3 hiệp');
    expect(formatSessionMeta({ ...base, duration_minutes: null })).toBe('26/11/2026 09:05 • 3 hiệp');
  });
});

describe('Danh sách lịch sử buổi tập (spec §2.3 "Danh sách")', () => {
  it('FEWH-02 trang đầu không gửi status, cursor; hiện tên, nhãn trạng thái và meta', async () => {
    await renderWithClient(<WorkoutHistoryScreen />);
    expect(await screen.findByText('Buổi ngực', {}, WAIT)).toBeTruthy();
    expect(mockedListSessions).toHaveBeenCalledWith({ limit: 20 });
    // Mỗi nhãn có 2 chỗ: chip lọc và badge của buổi.
    expect(screen.getAllByText('Hoàn thành')).toHaveLength(2);
    expect(screen.getAllByText('Đã huỷ')).toHaveLength(2);
    expect(screen.getByText('Buổi tập')).toBeTruthy();
    expect(screen.getAllByText(formatSessionMeta(DONE_SUMMARY)).length).toBe(2);
  });

  it('FEWH-03 chip lọc gửi đúng status và đánh dấu chip đang chọn', async () => {
    await renderWithClient(<WorkoutHistoryScreen />);
    await screen.findByText('Buổi ngực', {}, WAIT);
    await fireEvent.press(screen.getByRole('button', { name: 'Hoàn thành' }));
    await screen.findByText('Buổi ngực', {}, WAIT);
    expect(mockedListSessions).toHaveBeenLastCalledWith({ status: 'completed', limit: 20 });
    expect(screen.getByRole('button', { name: 'Hoàn thành' }).props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(screen.getByRole('button', { name: 'Đang tập' }));
    await waitFor(() => expect(mockedListSessions).toHaveBeenLastCalledWith({ status: 'in_progress', limit: 20 }), WAIT);
    expect(screen.getByRole('button', { name: 'Tất cả' }).props.accessibilityState).toMatchObject({ selected: false });
  });

  it('FEWH-04 bấm buổi đã xong mở chi tiết, bấm buổi đang tập mở màn đang tập', async () => {
    mockedListSessions.mockResolvedValue(page([DONE_SUMMARY, CUR_SUMMARY]));
    await renderWithClient(<WorkoutHistoryScreen />);
    await fireEvent.press(await screen.findByText('Buổi ngực', {}, WAIT));
    expect(router.push).toHaveBeenCalledWith('/workout/history/ws-done');
    await fireEvent.press(screen.getByText(WS_CUR.name as string));
    expect(router.push).toHaveBeenCalledWith('/workout/session/ws-cur');
  });

  it('FEWH-05 cuộn tới cuối gửi cursor của trang sau và hiện thêm buổi', async () => {
    mockedListSessions
      .mockResolvedValueOnce(page([DONE_SUMMARY], 'c2'))
      .mockResolvedValueOnce(page([{ ...DONE_SUMMARY, id: 'ws-old', name: 'Buổi chân' }]));
    await renderWithClient(<WorkoutHistoryScreen />);
    await screen.findByText('Buổi ngực', {}, WAIT);
    await fireEvent(screen.getByTestId('session-history-list'), 'onEndReached');
    expect(await screen.findByText('Buổi chân', {}, WAIT)).toBeTruthy();
    expect(mockedListSessions).toHaveBeenLastCalledWith({ limit: 20, cursor: 'c2' });
  });

  it('FEWH-06 rỗng theo bộ lọc, lỗi mạng có "Thử lại"', async () => {
    mockedListSessions.mockResolvedValue(page([]));
    await renderWithClient(<WorkoutHistoryScreen />);
    expect(await screen.findByText('Chưa có buổi tập nào', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Đã huỷ' }));
    expect(await screen.findByText('Không có buổi tập ở trạng thái này', {}, WAIT)).toBeTruthy();
  });

  it('FEWH-06 (b) lỗi mạng hiện thông điệp, "Thử lại" tải lại', async () => {
    mockedListSessions.mockReset().mockRejectedValueOnce(networkError()).mockResolvedValue(page([DONE_SUMMARY]));
    await renderWithClient(<WorkoutHistoryScreen />);
    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Buổi ngực', {}, WAIT)).toBeTruthy();
  });

  it('FEWH-07 thiếu workout:manage_own: báo không có quyền, không gọi API buổi tập', async () => {
    mockedGetMe.mockResolvedValue(meWithout('workout:manage_own'));
    await renderWithClient(<WorkoutHistoryScreen />);
    expect(await screen.findByText(NO_PERMISSION, {}, WAIT)).toBeTruthy();
    await cleanupClients();
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText(NO_PERMISSION, {}, WAIT)).toBeTruthy();
    expect(mockedListSessions).not.toHaveBeenCalled();
    expect(mockedGetSession).not.toHaveBeenCalled();
  });
});

describe('Chi tiết buổi trong lịch sử (spec §2.3 "Chi tiết")', () => {
  it('FEWH-08 hiện số liệu, hiệp theo bài, RPE, ghi chú; không dự đoán phục hồi, không có kcal', async () => {
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Hiệp 1: 8 × 60 kg', {}, WAIT)).toBeTruthy();
    expect(screen.getByText(WS_DETAIL.name as string)).toBeTruthy();
    expect(screen.getByText(`Hoàn thành • ${formatSessionDateTime(WS_DETAIL.started_at)}`)).toBeTruthy();
    expect(screen.getByText('52 phút')).toBeTruthy();
    expect(screen.getByText('1.440 kg')).toBeTruthy();
    expect(screen.getByText('Hiệp 2: 8 × 60 kg')).toBeTruthy();
    expect(screen.getByText('Chưa ghi hiệp nào')).toBeTruthy();
    expect(screen.getByText('RPE cả buổi: 8')).toBeTruthy();
    expect(screen.getByText('Ghi chú: Ổn')).toBeTruthy();
    expect(mockedGetSession).toHaveBeenCalledWith('ws-done');
    expect(mockedPredict).not.toHaveBeenCalled();
    expect(screen.queryByText(/kcal/)).toBeNull();
  });

  it('FEWH-09 buổi đang tập chuyển sang màn đang tập; 404 báo không tìm thấy', async () => {
    mockedParams.mockReturnValue({ id: 'ws-cur' });
    mockedGetSession.mockResolvedValue(WS_CUR);
    await renderWithClient(<SessionDetailScreen />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/workout/session/ws-cur'), WAIT);
    await cleanupClients();
    mockedGetSession.mockRejectedValue(apiError(404, 'workout_session_not_found'));
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Không tìm thấy buổi tập', {}, WAIT)).toBeTruthy();
  });
});

describe('Lối vào lịch sử (spec §2.2)', () => {
  it('FEWH-10 (a) màn tổng kết: "Xem lịch sử buổi tập" mở /workout/history', async () => {
    mockedGetSession.mockResolvedValue(WS_DONE);
    await renderWithClient(<WorkoutSummaryScreen />);
    await fireEvent.press(await screen.findByRole('button', { name: HISTORY_BUTTON }, WAIT));
    expect(router.push).toHaveBeenCalledWith('/workout/history');
  });

  it('FEWH-10 (b) tab Báo cáo: có quyền thì có nút mở /workout/history, thiếu quyền thì không', async () => {
    const week: WeekProgress = {
      week_start: '2026-11-23',
      planned_count: 0,
      completed_planned_count: 0,
      skipped_count: 0,
      adherence_pct: null,
      sessions_completed: 1,
    };
    const section = await render(<HistorySection week={week} canOpenReports={false} canOpenSessions />);
    await fireEvent.press(screen.getByRole('button', { name: HISTORY_BUTTON }));
    expect(router.push).toHaveBeenCalledWith('/workout/history');
    await section.rerender(<HistorySection week={week} canOpenReports={false} canOpenSessions={false} />);
    expect(screen.queryByRole('button', { name: HISTORY_BUTTON })).toBeNull();
  });
});
