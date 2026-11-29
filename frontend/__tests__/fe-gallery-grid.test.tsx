/**
 * Lưới ảnh `GalleryScreen` (spec fe-progress-gallery §2.2 "Quyền", "Lưới ảnh", "4 trạng thái"; §5 FEGAL-04..08).
 * Giả API bằng `jest.mock` service, mỗi test bọc `QueryClientProvider` với `retry: false` (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import GalleryScreen from '@/screens/progress-gallery/GalleryScreen';
import { API_BASE_URL } from '@/services/api/client';
import { getMe } from '@/services/auth';
import { getMedia, listProgressPhotos } from '@/services/progress-gallery';
import { useSession } from '@/store/session';
import type { PhotoListParams } from '@/types/progress-gallery';

import {
  apiError,
  cleanupClients,
  EMPTY_PAGE,
  flushPromises,
  GALLERY_DEMO_ME,
  GALLERY_EDITOR_ME,
  GALLERY_OTHER_ME,
  mediaFor,
  networkError,
  neverResolves,
  P_FAIL,
  P_SIDE,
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
// `Image` giả hiện URL nguồn trong testID. Dùng `createElement` vì factory của `jest.mock` không được tham chiếu
// biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy cả suite song song với --coverage,
// test đầu có thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedGetMedia = jest.mocked(getMedia);
const mockedListPhotos = jest.mocked(listProgressPhotos);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const LIST_TEST_ID = 'progress-photo-list';
const CAPTION_W06_METRIC = '26/11/2026 · 70 kg · 18,4% mỡ';

function renderGallery() {
  return renderWithClient(<GalleryScreen />);
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

function monthTitles(): string[] {
  return screen.getAllByText(/^Tháng \d+\/\d{4}$/).map((node) => String(node.props.children));
}

function listParams(): PhotoListParams[] {
  return mockedListPhotos.mock.calls.map(([params]) => params);
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn` (spec §5).
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useComparePair.getState().clear();
  mockedGetMe.mockResolvedValue(GALLERY_DEMO_ME);
  mockedGetMedia.mockImplementation(async (id: string) => mediaFor(id));
});

afterEach(async () => {
  await cleanupClients();
});

describe('GalleryScreen: tải và lỗi', () => {
  it('FEGAL-04 (a) /auth/me đang tải: hiện "Đang tải...", chưa gọi listProgressPhotos', async () => {
    mockedGetMe.mockReturnValue(neverResolves());
    await renderGallery();

    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    await flushPromises();
    expect(mockedListPhotos).not.toHaveBeenCalled();
    expect(screen.getByRole('header', { name: 'Nhật ký ảnh' })).toBeTruthy();
  });

  it('FEGAL-04 (b) danh sách ảnh đang tải: hiện "Đang tải..."', async () => {
    mockedListPhotos.mockReturnValue(neverResolves());
    await renderGallery();

    await waitFor(() => expect(mockedListPhotos).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
  });

  it('FEGAL-04 (c) danh sách lỗi mạng: thông điệp + "Thử lại", bấm thì tải lại và hiện ô ảnh', async () => {
    mockedListPhotos.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(page([P_W06]));
    await renderGallery();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByLabelText('Ảnh 26/11/2026, Mặt trước')).toBeTruthy();
    expect(mockedListPhotos).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEGAL-04 (d) /auth/me lỗi mạng: thông điệp + "Thử lại", bấm thì gọi lại getMe rồi tải ảnh', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(GALLERY_DEMO_ME);
    mockedListPhotos.mockResolvedValue(page([P_W06]));
    await renderGallery();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(mockedListPhotos).not.toHaveBeenCalled();
    await fireEvent.press(button('Thử lại'));

    await waitFor(() => expect(mockedListPhotos).toHaveBeenCalled());
    expect(mockedGetMe).toHaveBeenCalledTimes(2);
    expect(await screen.findByLabelText('Ảnh 26/11/2026, Mặt trước')).toBeTruthy();
  });
});

describe('GalleryScreen: dữ liệu', () => {
  it('FEGAL-05 (a) nhóm theo tháng đúng thứ tự, 4 ô, chú thích, nhãn trạng thái và thumbnail', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06, P_W00, P_FAIL]));
    await renderGallery();

    expect(await screen.findByText('Tháng 11/2026')).toBeTruthy();
    expect(mockedListPhotos.mock.calls[0]?.[0]).toEqual({ limit: 30 });
    expect(monthTitles()).toEqual(['Tháng 11/2026', 'Tháng 10/2026', 'Tháng 9/2026']);

    for (const label of [
      'Ảnh 26/11/2026, Mặt bên',
      'Ảnh 26/11/2026, Mặt trước',
      'Ảnh 15/10/2026, Mặt trước',
      'Ảnh 03/09/2026, Mặt sau',
    ]) {
      expect(screen.getByLabelText(label).props.accessibilityRole).toBe('button');
    }
    expect(screen.getAllByText(CAPTION_W06_METRIC)).toHaveLength(2);
    expect(screen.getByText('15/10/2026 · 72,4 kg · 20% mỡ')).toBeTruthy();
    expect(screen.getByText('03/09/2026 · 53 kg')).toBeTruthy();
    expect(screen.getAllByText('Đang xử lý')).toHaveLength(1);
    expect(screen.getAllByText('Xử lý lỗi')).toHaveLength(1);

    await waitFor(() => expect(mockedGetMedia).toHaveBeenCalledTimes(2));
    const mediaIds = mockedGetMedia.mock.calls.map(([id]) => id);
    expect(mediaIds).toEqual(expect.arrayContaining(['m-w06-th', 'm-w00-th']));
    expect(mediaIds.filter((id) => id.endsWith('-wm') || id.endsWith('-o'))).toEqual([]);
    expect(screen.getAllByLabelText('Chưa có ảnh').length).toBeGreaterThanOrEqual(2);
    const thumbUrl = API_BASE_URL.replace(/\/api\/v1\/?$/, '') + '/api/v1/media/m-w06-th/content';
    expect(await screen.findByTestId('image:' + thumbUrl)).toBeTruthy();
  });

  it('FEGAL-05 (b) unit_system imperial: chú thích đổi sang lb', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_OTHER_ME);
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06, P_W00, P_FAIL]));
    await renderGallery();

    expect((await screen.findAllByText('26/11/2026 · 154,3 lb · 18,4% mỡ')).length).toBeGreaterThan(0);
    expect(mockedListPhotos.mock.calls[0]?.[0]).toEqual({ limit: 30 });
    expect(screen.queryByText(CAPTION_W06_METRIC)).toBeNull();
  });
});

describe('GalleryScreen: lọc góc chụp và rỗng', () => {
  it('FEGAL-06 (a) bấm Chip "Mặt bên": gọi lại với angle side, chip đổi trạng thái chọn', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06]));
    await renderGallery();

    await screen.findByLabelText('Ảnh 26/11/2026, Mặt bên');
    expect(button('Tất cả').props.accessibilityState).toEqual({ selected: true });
    expect(button('Mặt bên').props.accessibilityState).toEqual({ selected: false });

    await fireEvent.press(button('Mặt bên'));

    await waitFor(() => expect(listParams()).toContainEqual({ limit: 30, angle: 'side' }));
    expect(button('Mặt bên').props.accessibilityState).toEqual({ selected: true });
    expect(button('Tất cả').props.accessibilityState).toEqual({ selected: false });
  });

  it('FEGAL-06 (b) trang rỗng: "Chưa có ảnh tiến độ" + "Thêm ảnh mới", không có "So sánh"; chip góc thì thông điệp riêng', async () => {
    mockedListPhotos.mockResolvedValue(EMPTY_PAGE);
    await renderGallery();

    expect(await screen.findByText('Chưa có ảnh tiến độ')).toBeTruthy();
    expect(screen.getByText('Bấm "Thêm ảnh mới" để bắt đầu nhật ký')).toBeTruthy();
    expect(button('Tất cả').props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByLabelText('Thêm ảnh mới')).toBeTruthy();
    expect(screen.queryByLabelText('So sánh')).toBeNull();

    await fireEvent.press(button('Mặt sau'));

    expect(await screen.findByText('Chưa có ảnh ở góc chụp này')).toBeTruthy();
    expect(screen.queryByText('Chưa có ảnh tiến độ')).toBeNull();
    expect(listParams()).toContainEqual({ limit: 30, angle: 'back' });
    expect(screen.getByLabelText('Thêm ảnh mới')).toBeTruthy();
  });
});

describe('GalleryScreen: phân trang', () => {
  it('FEGAL-07 cuộn hết: trang 2 theo cursor "c-2", trang cuối thì không gọi thêm', async () => {
    mockedListPhotos
      .mockResolvedValueOnce(page([P_SIDE, P_W06], 'c-2'))
      .mockResolvedValueOnce(page([P_W00]));
    await renderGallery();

    await screen.findByLabelText('Ảnh 26/11/2026, Mặt bên');
    expect(screen.queryByText('Tháng 10/2026')).toBeNull();

    await fireEvent(screen.getByTestId(LIST_TEST_ID), 'endReached');
    expect(await screen.findByLabelText('Ảnh 15/10/2026, Mặt trước')).toBeTruthy();
    expect(screen.getByText('Tháng 10/2026')).toBeTruthy();

    await fireEvent(screen.getByTestId(LIST_TEST_ID), 'endReached');
    await flushPromises();

    expect(listParams()).toEqual([{ limit: 30 }, { limit: 30, cursor: 'c-2' }]);
  });
});

describe('GalleryScreen: quyền', () => {
  it('FEGAL-08 (a) thiếu progress_photo:manage_own: thông điệp, không gọi API ảnh, không có "Thêm ảnh mới"', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);
    await renderGallery();

    expect(await screen.findByText('Bạn không có quyền xem nhật ký ảnh')).toBeTruthy();
    await flushPromises();
    expect(mockedListPhotos).not.toHaveBeenCalled();
    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Thêm ảnh mới')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Tất cả' })).toBeNull();
  });

  it('FEGAL-08 (b) server trả 403 permission_denied: hiện thông điệp theo mã, không theo message', async () => {
    mockedListPhotos.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderGallery();

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này')).toBeTruthy();
    expect(screen.queryByText('Thông điệp server (permission_denied)')).toBeNull();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
  });
});
