/**
 * Cặp so sánh đã lưu `ComparisonsScreen` (spec fe-progress-gallery §2.2 "Quyền", "Cặp so sánh đã lưu";
 * §5 FEGAL-18, FEGAL-19). Giả API bằng `jest.mock` service, mỗi test bọc `QueryClientProvider` với
 * `retry: false` (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import ComparisonsScreen from '@/screens/progress-gallery/ComparisonsScreen';
import { getMe } from '@/services/auth';
import { listPhotoComparisons } from '@/services/progress-gallery';
import { useSession } from '@/store/session';
import type { ComparisonListParams } from '@/types/progress-gallery';

import {
  apiError,
  C_1,
  C_2,
  cleanupClients,
  EMPTY_PAGE,
  flushPromises,
  GALLERY_DEMO_ME,
  GALLERY_EDITOR_ME,
  GALLERY_OTHER_ME,
  networkError,
  neverResolves,
  P_W00,
  P_W06,
  page,
  renderWithClient,
  SESSION_USER,
} from '../test-utils/fe-gallery-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/progress-gallery');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy song song với --coverage, test đầu có
// thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedListComparisons = jest.mocked(listPhotoComparisons);
const mockedRouter = jest.mocked(router);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const LIST_TEST_ID = 'photo-comparison-list';
const C1_TITLE = '6 tuần giảm mỡ';
const C1_WEIGHTS_METRIC = '72,4 kg → 70 kg';

function renderComparisons() {
  return renderWithClient(<ComparisonsScreen />);
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

function listParams(): ComparisonListParams[] {
  return mockedListComparisons.mock.calls.map(([params]) => params);
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn` (spec §5).
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useComparePair.getState().clear();
  mockedGetMe.mockResolvedValue(GALLERY_DEMO_ME);
});

afterEach(async () => {
  await cleanupClients();
});

describe('ComparisonsScreen: trạng thái', () => {
  it('FEGAL-18 (a) danh sách đang tải: hiện "Đang tải..." và tiêu đề màn', async () => {
    mockedListComparisons.mockReturnValue(neverResolves());
    await renderComparisons();

    await waitFor(() => expect(mockedListComparisons).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Cặp so sánh đã lưu' })).toBeTruthy();
  });

  it('FEGAL-18 (b) lỗi mạng: thông điệp + "Thử lại", bấm thì tải lại và hiện cặp', async () => {
    mockedListComparisons.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(page([C_1]));
    await renderComparisons();

    expect(await screen.findByText('Không kết nối được máy chủ')).toBeTruthy();
    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByText(C1_TITLE)).toBeTruthy();
    expect(mockedListComparisons).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Không kết nối được máy chủ')).toBeNull();
  });

  it('FEGAL-18 (c) trang rỗng: "Chưa có cặp so sánh nào"', async () => {
    mockedListComparisons.mockResolvedValue(EMPTY_PAGE);
    await renderComparisons();

    expect(await screen.findByText('Chưa có cặp so sánh nào')).toBeTruthy();
    expect(screen.queryByTestId(LIST_TEST_ID)).toBeNull();
  });

  it('FEGAL-18 (d) server trả 403 permission_denied: thông điệp theo mã, không theo message', async () => {
    mockedListComparisons.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderComparisons();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeTruthy();
    expect(screen.queryByText('Thông điệp server (permission_denied)')).toBeNull();
  });

  it('FEGAL-18 (e) thiếu PERM (editor): thông điệp, không gọi listPhotoComparisons; "Quay lại" gọi router.back', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);
    await renderComparisons();

    expect(await screen.findByText('Bạn không có quyền xem nhật ký ảnh')).toBeTruthy();
    await flushPromises();
    expect(mockedListComparisons).not.toHaveBeenCalled();

    await fireEvent.press(button('Quay lại'));
    expect(mockedRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('ComparisonsScreen: dữ liệu và phân trang', () => {
  it('FEGAL-19 (a) metric: thẻ c-1, phân trang theo cursor "c-2", thẻ không tiêu đề ở trang 2', async () => {
    mockedListComparisons.mockResolvedValueOnce(page([C_1], 'c-2')).mockResolvedValueOnce(page([C_2]));
    await renderComparisons();

    expect(await screen.findByText(C1_TITLE)).toBeTruthy();
    expect(screen.getByText('15/10/2026 → 26/11/2026')).toBeTruthy();
    expect(screen.getByText(C1_WEIGHTS_METRIC)).toBeTruthy();
    expect(button('Xem so sánh 6 tuần giảm mỡ')).toBeTruthy();
    expect(screen.queryByText('Không có tiêu đề')).toBeNull();

    await fireEvent(screen.getByTestId(LIST_TEST_ID), 'endReached');
    expect(await screen.findByText('Không có tiêu đề')).toBeTruthy();
    expect(screen.getByLabelText('Xem so sánh Không có tiêu đề')).toBeTruthy();
    // c-2 (P-w00 → P-side) có cùng ngày và cân nặng với c-1 nên mỗi dòng xuất hiện ở cả 2 thẻ.
    expect(screen.getAllByText('15/10/2026 → 26/11/2026')).toHaveLength(2);
    expect(screen.getAllByText(C1_WEIGHTS_METRIC)).toHaveLength(2);

    await fireEvent(screen.getByTestId(LIST_TEST_ID), 'endReached');
    await flushPromises();

    expect(listParams()).toEqual([{ limit: 20 }, { limit: 20, cursor: 'c-2' }]);
  });

  it('FEGAL-19 (b) bấm thẻ c-1: store có cặp đã lưu, sang /progress/compare', async () => {
    mockedListComparisons.mockResolvedValueOnce(page([C_1], 'c-2'));
    await renderComparisons();

    await fireEvent.press(await screen.findByLabelText('Xem so sánh 6 tuần giảm mỡ'));

    expect(useComparePair.getState()).toMatchObject({
      before: P_W00,
      after: P_W06,
      comparisonId: 'c-1',
      title: '6 tuần giảm mỡ',
    });
    expect(mockedRouter.push).toHaveBeenCalledTimes(1);
    expect(mockedRouter.push).toHaveBeenCalledWith('/progress/compare');
  });

  it('FEGAL-19 (c) imperial: cân nặng đổi sang lb', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_OTHER_ME);
    mockedListComparisons.mockResolvedValueOnce(page([C_1], 'c-2'));
    await renderComparisons();

    expect(await screen.findByText('159,6 lb → 154,3 lb')).toBeTruthy();
    expect(screen.queryByText(C1_WEIGHTS_METRIC)).toBeNull();
    expect(listParams()).toEqual([{ limit: 20 }]);
  });
});
