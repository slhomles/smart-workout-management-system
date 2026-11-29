/**
 * Màn So sánh `CompareScreen`: hiển thị cặp ảnh, lưu cặp so sánh, lỗi và cặp đã lưu
 * (spec fe-progress-gallery §2.2 "So sánh", §2.4; §5 FEGAL-16, FEGAL-17).
 * Giả API bằng `jest.mock` service, mỗi test bọc `QueryClientProvider` với `retry: false` (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import CompareScreen from '@/screens/progress-gallery/CompareScreen';
import { getMe } from '@/services/auth';
import { createPhotoComparison, getMedia } from '@/services/progress-gallery';
import { useSession } from '@/store/session';
import type { PhotoComparison } from '@/types/progress-gallery';

import {
  apiError,
  C_1,
  C_2,
  cleanupClients,
  deferred,
  flushPromises,
  GALLERY_DEMO_ME,
  mediaFor,
  networkError,
  P_SIDE,
  P_W00,
  P_W06,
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
// `Image` giả giữ `accessibilityLabel` và lộ `uri` qua testID; factory không được tham chiếu biến ngoài.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source, accessibilityLabel }: { source: { uri: string }; accessibilityLabel?: string }) =>
      createElement(View, { testID: 'image:' + source.uri, accessibilityLabel }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy song song với --coverage, test đầu có
// thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedGetMedia = jest.mocked(getMedia);
const mockedCreate = jest.mocked(createPhotoComparison);
const mockedRouter = jest.mocked(router);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const SAVE = 'Lưu cặp so sánh';
const TITLE = 'Tiêu đề';
const SLIDER = 'Thanh trượt so sánh';
const SAVED = 'Đã lưu cặp so sánh';
const C1_TITLE = '6 tuần giảm mỡ';
const W00_CAPTION = '15/10/2026 · 72,4 kg · 20% mỡ';
const W06_CAPTION = '26/11/2026 · 70 kg · 18,4% mỡ';

function setUnsavedPair(before = P_W00, after = P_W06) {
  useComparePair.getState().setPair({ before, after, comparisonId: null, title: null });
}

async function renderCompare() {
  const client = await renderWithClient(<CompareScreen />);
  await screen.findByText('So sánh Before/After');
  return client;
}

/** Màn có cặp ảnh: chờ tới khi thanh trượt hiện (sau khi `me` về). */
async function renderPair() {
  const client = await renderCompare();
  await screen.findByLabelText(SLIDER);
  return client;
}

function mediaIds(): string[] {
  return mockedGetMedia.mock.calls.map(([id]) => id);
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn` (spec §5).
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useComparePair.getState().clear();
  mockedGetMe.mockResolvedValue(GALLERY_DEMO_ME);
  mockedGetMedia.mockImplementation((id) => Promise.resolve(mediaFor(id)));
});

afterEach(async () => {
  await cleanupClients();
});

describe('CompareScreen: hiển thị và lưu cặp', () => {
  it('FEGAL-16 (a) store rỗng: hiện trạng thái rỗng, "Quay lại" gọi router.back, không gọi getMedia', async () => {
    await renderCompare();

    expect(await screen.findByText('Chưa chọn ảnh để so sánh')).toBeTruthy();
    expect(screen.queryByLabelText(SLIDER)).toBeNull();
    expect(screen.queryByLabelText(SAVE)).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }));

    expect(mockedRouter.back).toHaveBeenCalledTimes(1);
    await flushPromises();
    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('FEGAL-16 (b) hiện chú thích, thanh trượt, ảnh watermark; bấm lưu 2 lần chỉ gửi 1 lần; lưu xong ẩn form', async () => {
    setUnsavedPair();
    const client = await renderPair();
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const created = deferred<PhotoComparison>();
    mockedCreate.mockReturnValue(created.promise);

    expect(screen.getByText(W00_CAPTION)).toBeTruthy();
    expect(screen.getByText(W06_CAPTION)).toBeTruthy();
    expect(screen.getByLabelText(SLIDER)).toBeTruthy();
    await waitFor(() => expect(mockedGetMedia).toHaveBeenCalledTimes(2));
    expect(mediaIds().sort()).toEqual(['m-w00-wm', 'm-w06-wm']);
    expect(screen.queryByText(SAVED)).toBeNull();

    await fireEvent.changeText(screen.getByLabelText(TITLE), C1_TITLE);
    await fireEvent.press(screen.getByLabelText(SAVE));
    await fireEvent.press(screen.getByLabelText(SAVE));

    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedCreate.mock.calls[0]?.[0]).toEqual({
      before_photo_id: 'p-w00',
      after_photo_id: 'p-w06',
      title: C1_TITLE,
    });

    created.resolve(C_1);

    expect(await screen.findByText(SAVED)).toBeTruthy();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
    expect(screen.queryByLabelText(TITLE)).toBeNull();
    expect(screen.getByText(C1_TITLE)).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['photo-comparisons'] });
    expect(useComparePair.getState()).toMatchObject({
      before: P_W00,
      after: P_W06,
      comparisonId: 'c-1',
      title: C1_TITLE,
    });
    expect(mockedCreate).toHaveBeenCalledTimes(1);
  });

  it('FEGAL-16 (c) ảnh chưa có watermark dùng ảnh gốc; tiêu đề trống thì không gửi key title', async () => {
    setUnsavedPair(P_W06, P_SIDE);
    await renderPair();
    mockedCreate.mockResolvedValue({ ...C_2, id: 'c-3', before: P_W06 });

    await waitFor(() => expect(mockedGetMedia).toHaveBeenCalledTimes(2));
    expect(mediaIds().sort()).toEqual(['m-side-o', 'm-w06-wm']);

    await fireEvent.press(screen.getByLabelText(SAVE));

    expect(await screen.findByText(SAVED)).toBeTruthy();
    expect(mockedCreate).toHaveBeenCalledTimes(1);
    expect(mockedCreate.mock.calls[0]?.[0]).toEqual({ before_photo_id: 'p-w06', after_photo_id: 'p-side' });
    expect(mockedCreate.mock.calls[0]?.[0]).not.toHaveProperty('title');
    expect(useComparePair.getState().comparisonId).toBe('c-3');
    expect(useComparePair.getState().title).toBeNull();
  });
});

describe('CompareScreen: lỗi và cặp đã lưu', () => {
  const INVALID_MESSAGE = 'Dữ liệu gửi lên không hợp lệ';
  const CASES: { name: string; error: Error; expected: string; isTitleField?: boolean }[] = [
    { name: '(1) 409 conflict', error: apiError(409, 'conflict'), expected: 'Cặp ảnh này đã được lưu trước đó' },
    {
      name: '(2) 422 field title',
      error: apiError(422, 'validation_error', [{ field: 'title', message: 'Tiêu đề quá dài', code: 'string_too_long' }], INVALID_MESSAGE),
      expected: 'Tiêu đề quá dài',
      isTitleField: true,
    },
    {
      name: '(3) 422 field after_photo_id',
      error: apiError(422, 'validation_error', [{ field: 'after_photo_id', message: 'Ảnh không dùng được', code: 'value_error' }], INVALID_MESSAGE),
      expected: INVALID_MESSAGE,
    },
    { name: '(4) lỗi mạng', error: networkError(), expected: 'Không kết nối được máy chủ' },
  ];

  it('FEGAL-17 (1)–(5) lần lượt các lỗi: đúng thông điệp, form vẫn bấm lại được; tiêu đề 101 ký tự không gọi API', async () => {
    setUnsavedPair();
    await renderPair();

    for (const [index, item] of CASES.entries()) {
      mockedCreate.mockRejectedValueOnce(item.error);
      await fireEvent.press(screen.getByLabelText(SAVE));

      expect(await screen.findByText(item.expected)).toBeTruthy();
      const titleField = within(screen.getByTestId('field-Tiêu đề'));
      if (item.isTitleField) expect(titleField.getByText(item.expected)).toBeTruthy();
      else expect(titleField.queryByText(item.expected)).toBeNull();
      expect(mockedCreate).toHaveBeenCalledTimes(index + 1);
      expect(screen.getByLabelText(SAVE)).toBeTruthy();
      expect(screen.queryByText(SAVED)).toBeNull();
      expect(useComparePair.getState().comparisonId).toBeNull();
    }
    // Ca (3) không lộ `details[].message` thô của field không có ô.
    expect(screen.queryByText('Ảnh không dùng được')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText(TITLE), 'b'.repeat(101));
    await fireEvent.press(screen.getByLabelText(SAVE));
    await flushPromises();

    expect(within(screen.getByTestId('field-Tiêu đề')).getByText('Tiêu đề tối đa 100 ký tự')).toBeTruthy();
    expect(mockedCreate).toHaveBeenCalledTimes(CASES.length);
    expect(useComparePair.getState().comparisonId).toBeNull();
  });

  it('FEGAL-17 lỗi của lần lưu trước bị xoá khi lưu lại', async () => {
    setUnsavedPair();
    await renderPair();
    const [conflictCase, networkCase] = [CASES[0], CASES[3]];
    if (!conflictCase || !networkCase) throw new Error('thiếu ca lỗi');

    mockedCreate.mockRejectedValueOnce(conflictCase.error);
    await fireEvent.press(screen.getByLabelText(SAVE));
    expect(await screen.findByText(conflictCase.expected)).toBeTruthy();

    mockedCreate.mockRejectedValueOnce(networkCase.error);
    await fireEvent.press(screen.getByLabelText(SAVE));
    expect(await screen.findByText(networkCase.expected)).toBeTruthy();
    expect(screen.queryByText(conflictCase.expected)).toBeNull();
  });

  it('FEGAL-17 (6) cặp đã lưu: hiện tiêu đề, không có ô "Tiêu đề" và nút lưu', async () => {
    useComparePair.getState().setPair({ before: P_W00, after: P_W06, comparisonId: 'c-1', title: C1_TITLE });
    await renderPair();

    expect(screen.getByText(C1_TITLE)).toBeTruthy();
    expect(screen.getByText(W00_CAPTION)).toBeTruthy();
    expect(screen.getByText(W06_CAPTION)).toBeTruthy();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
    expect(screen.queryByLabelText(TITLE)).toBeNull();
    expect(mockedCreate).not.toHaveBeenCalled();
  });
});
