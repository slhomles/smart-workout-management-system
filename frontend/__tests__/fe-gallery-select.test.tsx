/**
 * Lưới ảnh: chọn ảnh, thanh so sánh, điều hướng và lối vào `ProgressGalleryEntry`
 * (spec fe-progress-gallery §2.2 "Lưới ảnh" ý 5–6, "ProgressGalleryEntry"; §5 FEGAL-09, FEGAL-10).
 * Giả API bằng `jest.mock` service, mỗi test bọc `QueryClientProvider` với `retry: false` (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import GalleryScreen from '@/screens/progress-gallery/GalleryScreen';
import { ProgressGalleryEntry } from '@/screens/progress-gallery/ProgressGalleryEntry';
import { getMe } from '@/services/auth';
import { getMedia, listProgressPhotos } from '@/services/progress-gallery';
import { useSession } from '@/store/session';

import {
  cleanupClients,
  flushPromises,
  GALLERY_DEMO_ME,
  GALLERY_EDITOR_ME,
  mediaFor,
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
// `Image` giả: factory của `jest.mock` không được tham chiếu biến ngoài nên dùng `createElement`.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy song song với --coverage, test đầu có
// thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedGetMedia = jest.mocked(getMedia);
const mockedListPhotos = jest.mocked(listProgressPhotos);
const mockedRouter = jest.mocked(router);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const TILE_W06 = 'Ảnh 26/11/2026, Mặt trước';
const TILE_W00 = 'Ảnh 15/10/2026, Mặt trước';
const TILE_SIDE = 'Ảnh 26/11/2026, Mặt bên';
const HINT_NONE = 'Chọn 2 ảnh để so sánh';
const SAME_TIME_MESSAGE = 'Hai ảnh phải chụp ở hai thời điểm khác nhau';
const ENTRY_LABEL = 'Nhật ký ảnh';

function button(name: string) {
  return screen.getByRole('button', { name });
}

function isSelected(label: string): boolean | undefined {
  return screen.getByLabelText(label).props.accessibilityState?.selected;
}

async function renderGallery() {
  await renderWithClient(<GalleryScreen />);
  await screen.findByLabelText(TILE_W06);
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

describe('GalleryScreen: chọn ảnh và so sánh', () => {
  it('FEGAL-09 (a) chọn tối đa 2 ảnh, bấm "So sánh": store có cặp Before/After theo thời gian, sang /progress/compare', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06, P_W00]));
    await renderGallery();

    expect(screen.getByText(HINT_NONE)).toBeTruthy();
    expect(button('So sánh')).toBeDisabled();

    await fireEvent.press(screen.getByLabelText(TILE_W06));
    expect(screen.getByText('Đã chọn 1/2')).toBeTruthy();
    expect(isSelected(TILE_W06)).toBe(true);
    expect(button('So sánh')).toBeDisabled();

    await fireEvent.press(screen.getByLabelText(TILE_W00));
    expect(screen.getByText('Đã chọn 2/2')).toBeTruthy();
    expect(button('So sánh')).toBeEnabled();

    await fireEvent.press(screen.getByLabelText(TILE_SIDE));
    expect(screen.getByText('Đã chọn 2/2')).toBeTruthy();
    expect(isSelected(TILE_SIDE)).toBe(false);
    expect(isSelected(TILE_W06)).toBe(true);
    expect(isSelected(TILE_W00)).toBe(true);

    await fireEvent.press(button('So sánh'));

    expect(useComparePair.getState()).toMatchObject({ before: P_W00, after: P_W06, comparisonId: null, title: null });
    expect(mockedRouter.push).toHaveBeenCalledTimes(1);
    expect(mockedRouter.push).toHaveBeenCalledWith('/progress/compare');
    expect(screen.queryByText(SAME_TIME_MESSAGE)).toBeNull();
  });

  it('FEGAL-09 (b) bấm lại ô đã chọn thì bỏ chọn, gợi ý trở về ban đầu', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06, P_W00]));
    await renderGallery();

    await fireEvent.press(screen.getByLabelText(TILE_W06));
    expect(screen.getByText('Đã chọn 1/2')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(TILE_W06));

    expect(screen.getByText(HINT_NONE)).toBeTruthy();
    expect(screen.queryByText('Đã chọn 1/2')).toBeNull();
    expect(isSelected(TILE_W06)).toBe(false);
    expect(button('So sánh')).toBeDisabled();
  });

  it('FEGAL-09 (c) hai ảnh cùng taken_at: báo lỗi, không đổi store, không điều hướng', async () => {
    const duplicate = { ...P_W00, id: 'p-dup', taken_at: P_W06.taken_at };
    mockedListPhotos.mockResolvedValue(page([P_W06, duplicate]));
    await renderGallery();

    await fireEvent.press(screen.getByLabelText(TILE_W06));
    await fireEvent.press(screen.getByLabelText(TILE_W00));
    expect(screen.getByText('Đã chọn 2/2')).toBeTruthy();
    await fireEvent.press(button('So sánh'));

    expect(screen.getByText(SAME_TIME_MESSAGE)).toBeTruthy();
    expect(mockedRouter.push).not.toHaveBeenCalled();
    expect(useComparePair.getState()).toMatchObject({ before: null, after: null, comparisonId: null, title: null });

    // Đổi lựa chọn thì thông điệp cũ không còn đúng nên ẩn đi.
    await fireEvent.press(screen.getByLabelText(TILE_W00));
    expect(screen.queryByText(SAME_TIME_MESSAGE)).toBeNull();
  });
});

describe('GalleryScreen: điều hướng', () => {
  it('FEGAL-10 (a) "Thêm ảnh mới", "Cặp so sánh đã lưu", "Quay lại" điều hướng đúng', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE, P_W06, P_W00, P_FAIL]));
    await renderGallery();

    await fireEvent.press(button('Thêm ảnh mới'));
    await fireEvent.press(button('Cặp so sánh đã lưu'));
    await fireEvent.press(button('Quay lại'));

    expect(mockedRouter.push.mock.calls).toEqual([['/progress/new'], ['/progress/comparisons']]);
    expect(mockedRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('ProgressGalleryEntry', () => {
  it('FEGAL-10 (b) có PERM: hiện thẻ "Nhật ký ảnh", bấm thì mở /progress', async () => {
    await renderWithClient(<ProgressGalleryEntry />);

    const entry = await screen.findByLabelText(ENTRY_LABEL);
    expect(entry.props.accessibilityRole).toBe('button');
    expect(screen.getByText('Ảnh vóc dáng và so sánh Before/After')).toBeTruthy();
    await fireEvent.press(entry);

    expect(mockedRouter.push).toHaveBeenCalledTimes(1);
    expect(mockedRouter.push).toHaveBeenCalledWith('/progress');
  });

  it('FEGAL-10 (c) thiếu PERM (editor): không render thẻ', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);
    await renderWithClient(<ProgressGalleryEntry />);

    await waitFor(() => expect(mockedGetMe).toHaveBeenCalledTimes(1));
    await flushPromises();
    expect(screen.queryByLabelText(ENTRY_LABEL)).toBeNull();
    expect(screen.queryByText('Ảnh vóc dáng và so sánh Before/After')).toBeNull();
  });
});
