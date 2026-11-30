import { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { FlatList } from 'react-native';

import { listVideoJobs } from '@/services/video-jobs';

import {
  cleanupClients,
  JOB_DONE,
  JOB_FAILED,
  JOB_QUEUED,
  PAGE,
} from '../test-utils/fe-video-analysis-fixtures';
import { mockVideoApi, renderVideoScreen, WAIT } from '../test-utils/fe-video-analysis-screen';
import { flushPromises, resetWorkoutState } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/video-jobs');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedListVideoJobs = jest.mocked(listVideoJobs);

// Chuỗi kỳ vọng chép nguyên từ spec fe-video-analysis §2.2 ý 6, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const DONE = 'Đã phân tích xong';
const FAILED = 'Phân tích thất bại';
const QUEUED = 'Đang chờ xử lý';
const FAILED_MESSAGE = 'Không phân tích được video này. Hãy thử gửi video khác.';
const PENDING_MESSAGE = 'Kết quả sẽ tự cập nhật khi AI xử lý xong.';
const STATUS_PATTERN = /^(Đã phân tích xong|Phân tích thất bại|Đang chờ xử lý)$/;
const WORKOUT_SESSIONS = { queryKey: ['workout-sessions'] };
const LIST_ID = 'video-jobs-list';

/** Phần tử thẻ của một job (gốc `VideoJobCard` gắn `testID` theo `job.id`). */
function jobCard(id: string) {
  return within(screen.getByTestId(`video-job-${id}`));
}

/** Tiến đồng hồ giả trong `act` để React Query bắn `refetchInterval` và cập nhật màn. */
async function advance(ms: number): Promise<void> {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockVideoApi();
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('VideoJobCard: kết quả theo trạng thái (spec §2.2 ý 6)', () => {
  it('FEVA-11 hiện 3 thẻ đúng thứ tự, kết quả completed, thông điệp failed/queued, không lộ field nội bộ', async () => {
    const done = { ...JOB_DONE, created_at: new Date(2026, 10, 26, 10, 20).toISOString() };
    mockVideoApi({ page: PAGE([done, JOB_FAILED, JOB_QUEUED]) });
    await renderVideoScreen();

    expect(await screen.findByText(DONE, {}, WAIT)).toBeTruthy();
    expect(screen.getAllByText(STATUS_PATTERN).map((node) => node.props.children)).toEqual([DONE, FAILED, QUEUED]);
    const doneCard = jobCard(done.id);
    for (const text of ['85', 'Điểm /100', '90%', 'Đúng form', '3', 'Rep AI đếm']) {
      expect(doneCard.getByText(text)).toBeTruthy();
    }
    expect(doneCard.getByText('Nhận xét: Tempo đều, hạ chậm 3 giây')).toBeTruthy();
    expect(doneCard.getByText('Gửi lúc 26/11/2026 10:20')).toBeTruthy();
    expect(doneCard.queryByText(FAILED_MESSAGE)).toBeNull();
    expect(jobCard(JOB_FAILED.id).getByText(FAILED_MESSAGE)).toBeTruthy();
    expect(jobCard(JOB_FAILED.id).queryByText('Điểm /100')).toBeNull();
    expect(jobCard(JOB_QUEUED.id).getByText(PENDING_MESSAGE)).toBeTruthy();
    expect(screen.queryAllByText(/error_message|worker_id/)).toHaveLength(0);
  });
});

describe('VideoAnalysisScreen: phân trang cursor (spec §2.2 ý 5)', () => {
  it('FEVA-12 onEndReached tải trang 2 với cursor, hiện cả 2 job; trang cuối không gọi thêm', async () => {
    // RNTL 14 (test-renderer chỉ có cây host) đã bỏ `UNSAFE_getByType`; spy `render` của lớp `FlatList`
    // để khẳng định danh sách đúng là `FlatList`, còn `onEndReached` bắn trên phần tử host theo `testID`.
    const flatListRender = jest.spyOn(FlatList.prototype, 'render');
    mockedListVideoJobs.mockResolvedValueOnce(PAGE([JOB_DONE], 'c2')).mockResolvedValueOnce(PAGE([JOB_FAILED]));
    try {
      await renderVideoScreen();
      expect(await screen.findByText(DONE, {}, WAIT)).toBeTruthy();
      expect(flatListRender).toHaveBeenCalled();

      await fireEvent(screen.getByTestId(LIST_ID), 'onEndReached');
      await waitFor(() => expect(mockedListVideoJobs).toHaveBeenCalledTimes(2), WAIT);
      expect(mockedListVideoJobs).toHaveBeenNthCalledWith(2, { set_id: 1024, limit: 20, cursor: 'c2' });
      expect(await screen.findByText(FAILED, {}, WAIT)).toBeTruthy();
      expect(screen.getByText(DONE)).toBeTruthy();

      await fireEvent(screen.getByTestId(LIST_ID), 'onEndReached');
      await flushPromises();
      expect(mockedListVideoJobs).toHaveBeenCalledTimes(2);
    } finally {
      flatListRender.mockRestore();
    }
  });
});

describe('useVideoJobs trong màn: tự theo dõi trạng thái (spec §2.2 ý 7)', () => {
  it('FEVA-13 tải lại sau 5000 ms khi còn job chờ, invalidate workout-sessions 1 lần, rồi ngừng tải lại', async () => {
    jest.useFakeTimers();
    const invalidateSpy = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
    const completed = PAGE([{ ...JOB_QUEUED, status: 'completed', overall_score: 70 }]);
    mockedListVideoJobs.mockResolvedValue(completed);
    mockedListVideoJobs.mockResolvedValueOnce(PAGE([JOB_QUEUED])).mockResolvedValueOnce(completed);
    try {
      await renderVideoScreen();
      expect(await screen.findByText(QUEUED, {}, WAIT)).toBeTruthy();
      expect(mockedListVideoJobs).toHaveBeenCalledTimes(1);

      await advance(4000);
      expect(mockedListVideoJobs).toHaveBeenCalledTimes(1);

      await advance(1000);
      expect(mockedListVideoJobs).toHaveBeenCalledTimes(2);
      expect(await screen.findByText(DONE, {}, WAIT)).toBeTruthy();
      expect(screen.getByText('70')).toBeTruthy();
      const sessionCalls = invalidateSpy.mock.calls.filter(([filters]) => {
        return JSON.stringify(filters) === JSON.stringify(WORKOUT_SESSIONS);
      });
      expect(sessionCalls).toHaveLength(1);
      expect(invalidateSpy).toHaveBeenCalledWith(WORKOUT_SESSIONS);

      await advance(15_000);
      expect(mockedListVideoJobs).toHaveBeenCalledTimes(2);
    } finally {
      invalidateSpy.mockRestore();
    }
  });
});
