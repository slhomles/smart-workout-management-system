import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import RouteScreen from '@/app/workout/video/[setId]';
import VideoAnalysisScreen from '@/screens/workout/video/VideoAnalysisScreen';
import { getMe } from '@/services/auth';
import { listVideoJobs } from '@/services/video-jobs';

import {
  apiError,
  cleanupClients,
  JOB_DONE,
  ME_NO_AI,
  networkError,
  neverResolves,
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

const mockedGetMe = jest.mocked(getMe);
const mockedListVideoJobs = jest.mocked(listVideoJobs);

// Chuỗi kỳ vọng chép nguyên từ spec fe-video-analysis §2.2, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const TITLE = 'PHÂN TÍCH VIDEO';
const SUBTITLE = 'Squat với tạ đòn • Hiệp 1';
const LOADING = 'Đang tải...';
const EMPTY_JOBS = 'Chưa có lần phân tích nào cho hiệp này';
const RETRY = 'Thử lại';
const UPLOAD_TITLE = 'Tải video mới';
const PICK_VIDEO_LABEL = 'Chọn video từ máy';
const SUBMIT_UPLOAD_LABEL = 'Gửi AI phân tích';
const NO_AI = 'Bạn không có quyền dùng tính năng phân tích video';
const PERMISSION_DENIED = 'Bạn không có quyền thực hiện thao tác này';
const NETWORK = 'Không kết nối được máy chủ';
const SET_NOT_FOUND = 'Không tìm thấy hiệp tập';
const BACK = 'Quay lại';

/** Tên đọc được của một nút: `accessibilityLabel` hoặc chữ bên trong. */
function buttonNames(): string[] {
  return screen.queryAllByRole('button').map((node) => {
    const label: unknown = node.props.accessibilityLabel;
    return typeof label === 'string' ? label : String(node.props.children ?? '');
  });
}

// tsconfig chỉ nạp kiểu `jest` (không có @types/node), nên khai báo kiểu tối thiểu cho `fs`/`path` cần dùng.
type FsModule = { readFileSync: (file: string, encoding: 'utf8') => string };
type PathModule = { join: (...parts: string[]) => string; dirname: (file: string) => string };

/** Nội dung file route, tìm theo vị trí của chính file test này. */
function routeSource(): string {
  const { readFileSync } = jest.requireActual<FsModule>('fs');
  const { dirname, join } = jest.requireActual<PathModule>('path');
  const testPath = expect.getState().testPath ?? '';
  return readFileSync(join(dirname(testPath), '../src/app/workout/video/[setId].tsx'), 'utf8');
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockVideoApi();
});

afterEach(cleanupClients);

describe('VideoAnalysisScreen: đầu màn, trạng thái danh sách (spec §2.2 ý 1, 4, 5)', () => {
  it('FEVA-07 hiện tiêu đề, dòng phụ; nút "Quay lại" gọi router.back; listVideoJobs gọi 1 lần với set_id số', async () => {
    await renderVideoScreen();

    expect(await screen.findByText('Đã phân tích xong', {}, WAIT)).toBeTruthy();
    expect(screen.getByText(TITLE)).toBeTruthy();
    expect(screen.getByText(SUBTITLE)).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(BACK));
    expect(router.back).toHaveBeenCalledTimes(1);
    expect(mockedListVideoJobs).toHaveBeenCalledTimes(1);
    expect(mockedListVideoJobs).toHaveBeenCalledWith({ set_id: 1024, limit: 20 });
    // toStrictEqual: set_id là số và trang đầu không có key `cursor` (chuỗi mờ chỉ lấy từ next_cursor).
    expect(mockedListVideoJobs.mock.calls[0]?.[0]).toStrictEqual({ set_id: 1024, limit: 20 });
  });

  it('FEVA-08 listVideoJobs đang chờ: có "Đang tải...", không có trạng thái rỗng và nút "Thử lại"', async () => {
    mockedListVideoJobs.mockReturnValue(neverResolves());
    await renderVideoScreen();

    await waitFor(() => expect(mockedListVideoJobs).toHaveBeenCalledTimes(1), WAIT);
    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expect(screen.queryByText(EMPTY_JOBS)).toBeNull();
    expect(screen.queryByRole('button', { name: RETRY })).toBeNull();
  });

  it('FEVA-09 (a) lỗi 503 hiện message server và "Thử lại"; bấm thì tải lại và hiện job', async () => {
    mockedListVideoJobs
      .mockRejectedValueOnce(apiError(503, 'service_unavailable', [], 'Hệ thống tạm thời không khả dụng'))
      .mockResolvedValueOnce(PAGE([JOB_DONE]));
    await renderVideoScreen();

    expect(await screen.findByText('Hệ thống tạm thời không khả dụng', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: RETRY }));

    expect(await screen.findByText('Đã phân tích xong', {}, WAIT)).toBeTruthy();
    expect(mockedListVideoJobs).toHaveBeenCalledTimes(2);
  });

  it('FEVA-09 (b) permission_denied hiện thông điệp thiếu quyền thao tác', async () => {
    mockedListVideoJobs.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderVideoScreen();

    expect(await screen.findByText(PERMISSION_DENIED, {}, WAIT)).toBeTruthy();
    expect(screen.getByRole('button', { name: RETRY })).toBeTruthy();
  });

  it('FEVA-09 (c) lỗi mạng hiện "Không kết nối được máy chủ"', async () => {
    mockedListVideoJobs.mockRejectedValue(networkError());
    await renderVideoScreen();

    expect(await screen.findByText(NETWORK, {}, WAIT)).toBeTruthy();
    expect(screen.getByRole('button', { name: RETRY })).toBeTruthy();
  });

  it('FEVA-10 rỗng: hiện trạng thái rỗng, mục "Tải video mới" có nút chọn video và nút gửi bị khoá khi chưa chọn', async () => {
    mockVideoApi({ page: PAGE([]) });
    await renderVideoScreen();

    expect(await screen.findByText(EMPTY_JOBS, {}, WAIT)).toBeTruthy();
    expect(screen.getByText(UPLOAD_TITLE)).toBeTruthy();
    expect(screen.getByRole('button', { name: PICK_VIDEO_LABEL })).toBeTruthy();
    const submitBtn = screen.getByRole('button', { name: SUBMIT_UPLOAD_LABEL });
    expect(submitBtn.props.accessibilityState?.disabled).toBe(true);
    expect(buttonNames()).toContain(PICK_VIDEO_LABEL);
  });
});

describe('VideoAnalysisScreen: quyền và useMe (spec §2.2 ý 3)', () => {
  it('FEVA-14 (a) thiếu ai:use: hiện thông điệp, không gọi listVideoJobs, không có mục "Tải video mới"', async () => {
    mockVideoApi({ me: ME_NO_AI });
    await renderVideoScreen();

    expect(await screen.findByText(NO_AI, {}, WAIT)).toBeTruthy();
    await flushPromises();
    expect(mockedListVideoJobs).not.toHaveBeenCalled();
    expect(screen.queryByText(UPLOAD_TITLE)).toBeNull();
    expect(screen.getByText(TITLE)).toBeTruthy();
  });

  it('FEVA-14 (b) getMe đang chờ: "Đang tải...", không gọi listVideoJobs', async () => {
    mockedGetMe.mockReturnValue(neverResolves());
    await renderVideoScreen();

    await waitFor(() => expect(mockedGetMe).toHaveBeenCalled(), WAIT);
    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expect(screen.getByText(TITLE)).toBeTruthy();
    await flushPromises();
    expect(mockedListVideoJobs).not.toHaveBeenCalled();
  });

  it('FEVA-14 (c) getMe lỗi mạng: thông điệp mạng và "Thử lại", không gọi listVideoJobs', async () => {
    mockedGetMe.mockRejectedValue(networkError());
    await renderVideoScreen();

    expect(await screen.findByText(NETWORK, {}, WAIT)).toBeTruthy();
    expect(screen.getByRole('button', { name: RETRY })).toBeTruthy();
    expect(mockedListVideoJobs).not.toHaveBeenCalled();
  });
});

describe('VideoAnalysisScreen: tham số hiệp sai (spec §2.2 ý 2)', () => {
  it.each([
    ['setId "abc"', { setId: 'abc' }],
    ['setId "0"', { setId: '0' }],
    ['không có setId', {}],
  ])('FEVA-15 %s: "Không tìm thấy hiệp tập", nút "Quay lại" gọi router.back, không gọi API video', async (_name, params) => {
    jest.mocked(useLocalSearchParams).mockReturnValue(params);
    await renderVideoScreen();

    expect(await screen.findByText(SET_NOT_FOUND, {}, WAIT)).toBeTruthy();
    // Chờ `getMe` xong: kể cả khi đã có `ai:use`, tham số sai vẫn không được gọi API video.
    await waitFor(() => expect(mockedGetMe).toHaveBeenCalled(), WAIT);
    await flushPromises();
    expect(mockedListVideoJobs).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: BACK }));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

describe('Route /workout/video/[setId] (spec §2.1)', () => {
  it('FEVA-18 route chỉ re-export default của VideoAnalysisScreen', () => {
    expect(RouteScreen).toBe(VideoAnalysisScreen);
    const code = routeSource()
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split(/\r?\n/)
      .map((line) => line.replace(/\/\/.*$/, '').trim())
      .filter((line) => line !== '');
    expect(code).toEqual(["export { default } from '@/screens/workout/video/VideoAnalysisScreen';"]);
  });
});
