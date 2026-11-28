import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseDetailScreen from '@/screens/exercise-wiki/ExerciseDetailScreen';
import { getMe } from '@/services/auth';
import { getExercise, getMedia, listAlternatives } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import type { AlternativesParams } from '@/types/exercise-wiki';
import {
  ALT_BARBELL_ROW,
  ALT_LAT_PULLDOWN,
  ALT_SEATED_CABLE_ROW,
  ALTERNATIVES_DUMBBELL_ROW,
  cleanupClients,
  DUMBBELL_ROW_DETAIL,
  mediaById,
  networkError,
  page,
  renderWithClient,
  WIKI_ME,
  WIKI_SESSION_USER,
} from '../test-utils/exercise-wiki-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({ slug: 'dumbbell-row' })),
  Redirect: () => null,
}));
// `Image` giả hiện URL nguồn trong testID (spec §5 "Quy ước chung"). Dùng `createElement` vì factory của
// `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedGetExercise = jest.mocked(getExercise);
const mockedListAlternatives = jest.mocked(listAlternatives);
const mockedGetMedia = jest.mocked(getMedia);
const mockedParams = jest.mocked(useLocalSearchParams);

// Chuỗi kỳ vọng chép nguyên từ spec fe-exercise-wiki §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const EMPTY_ALTERNATIVES = 'Chưa có bài thay thế phù hợp';
const RELOAD_LABEL = 'Tải lại bài thay thế';
const LOAD_MORE_LABEL = 'Xem thêm bài thay thế';
const ALTERNATIVE_NAMES = /^(Chèo tạ đòn|Kéo cáp ngồi|Kéo xô máy)$/;

// `DetailSheet` đọc `useSafeAreaInsets`; trong app, expo-router đã bọc `SafeAreaProvider` ở gốc.
const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderDetail() {
  return renderWithClient(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ExerciseDetailScreen />
    </SafeAreaProvider>,
  );
}

/** Tên bài thay thế đang hiện, theo thứ tự node trong cây. */
function shownAlternativeNames(): unknown[] {
  return screen.getAllByText(ALTERNATIVE_NAMES).map((node) => node.props.children);
}

function isBusySelected(name: string): boolean | undefined {
  return screen.getByRole('button', { name }).props.accessibilityState?.selected;
}

/** Ca FEWIKI-15: có `unavailable_equipment_id` thì backend đã loại bài cần thiết bị đó. */
async function alternativesByBusy(_slug: string, params: AlternativesParams) {
  if (params.unavailable_equipment_id !== undefined) return page([ALT_SEATED_CABLE_ROW, ALT_LAT_PULLDOWN]);
  return ALTERNATIVES_DUMBBELL_ROW;
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedGetExercise, mockedListAlternatives, mockedGetMedia]) mock.mockReset();
  useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
  mockedParams.mockReturnValue({ slug: 'dumbbell-row' });
  mockedGetMe.mockResolvedValue(WIKI_ME);
  mockedGetExercise.mockResolvedValue(DUMBBELL_ROW_DETAIL);
  mockedListAlternatives.mockResolvedValue(ALTERNATIVES_DUMBBELL_ROW);
  mockedGetMedia.mockImplementation(mediaById);
});

afterEach(cleanupClients);

describe('ExerciseDetailScreen: bài thay thế và thiết bị đang bận', () => {
  it('FEWIKI-15 hiện bài thay thế theo thứ tự server, lọc theo thiết bị đang bận và mở bài khi bấm', async () => {
    mockedListAlternatives.mockImplementation(alternativesByBusy);
    await renderDetail();

    expect(await screen.findByText('Kéo xô máy')).toBeTruthy();
    expect(mockedListAlternatives.mock.calls[0]).toStrictEqual(['dumbbell-row', { limit: 10 }]);
    expect(shownAlternativeNames()).toStrictEqual(['Chèo tạ đòn', 'Kéo cáp ngồi', 'Kéo xô máy']);
    expect(screen.getAllByText('Gợi ý')).toHaveLength(2);
    expect(screen.getAllByText('Trùng nhóm cơ 100%')).toHaveLength(2);
    expect(screen.getAllByText('Trùng nhóm cơ 50%')).toHaveLength(1);

    expect(screen.getByText('Thiết bị đang bận:')).toBeTruthy();
    expect(isBusySelected('Tạ đơn')).toBe(false);
    expect(isBusySelected('Ghế phẳng')).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Tạ đơn' }));

    await waitFor(() => expect(screen.queryByText('Chèo tạ đòn')).toBeNull());
    expect(await screen.findByText('Kéo cáp ngồi')).toBeTruthy();
    expect(isBusySelected('Tạ đơn')).toBe(true);
    expect(isBusySelected('Ghế phẳng')).toBe(false);
    expect(mockedListAlternatives.mock.calls.at(-1)).toStrictEqual([
      'dumbbell-row',
      { limit: 10, unavailable_equipment_id: [3] },
    ]);
    expect(shownAlternativeNames()).toStrictEqual(['Kéo cáp ngồi', 'Kéo xô máy']);

    await fireEvent.press(screen.getByText('Kéo cáp ngồi'));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/exercises/seated-cable-row');
  });
});

describe('ExerciseDetailScreen: trạng thái của mục bài thay thế', () => {
  it('FEWIKI-16 (a) không có bài thay thế: hiện "Chưa có bài thay thế phù hợp"', async () => {
    mockedListAlternatives.mockResolvedValue({ data: [], pagination: { next_cursor: null, has_more: false } });
    await renderDetail();

    expect(await screen.findByText(EMPTY_ALTERNATIVES)).toBeTruthy();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.queryByLabelText(LOAD_MORE_LABEL)).toBeNull();
  });

  it('FEWIKI-16 (b) lỗi mạng: báo lỗi trong mục, phần còn lại vẫn hiện, "Tải lại bài thay thế" tải lại', async () => {
    mockedListAlternatives.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(ALTERNATIVES_DUMBBELL_ROW);
    await renderDetail();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeTruthy();
    // Lỗi của mục không biến cả màn thành ErrorState (không có nút "Thử lại" của màn).
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: RELOAD_LABEL }));

    expect(await screen.findByText('Chèo tạ đòn')).toBeTruthy();
    expect(mockedListAlternatives).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEWIKI-16 (c) phân trang cursor: "Xem thêm bài thay thế" lấy trang sau rồi biến mất', async () => {
    mockedListAlternatives
      .mockResolvedValueOnce(page([ALT_BARBELL_ROW], 'a-2'))
      .mockResolvedValueOnce(page([ALT_SEATED_CABLE_ROW]));
    await renderDetail();

    expect(await screen.findByText('Chèo tạ đòn')).toBeTruthy();
    expect(mockedListAlternatives.mock.calls[0]).toStrictEqual(['dumbbell-row', { limit: 10 }]);

    await fireEvent.press(screen.getByRole('button', { name: LOAD_MORE_LABEL }));

    expect(await screen.findByText('Kéo cáp ngồi')).toBeTruthy();
    expect(mockedListAlternatives).toHaveBeenCalledTimes(2);
    expect(mockedListAlternatives.mock.calls[1]).toStrictEqual(['dumbbell-row', { limit: 10, cursor: 'a-2' }]);
    expect(shownAlternativeNames()).toStrictEqual(['Chèo tạ đòn', 'Kéo cáp ngồi']);
    await waitFor(() => expect(screen.queryByRole('button', { name: LOAD_MORE_LABEL })).toBeNull());
  });
});
