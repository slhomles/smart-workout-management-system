import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';

import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import { getMe } from '@/services/auth';
import { getMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import { MUSCLE_GROUPS, RESULT_PAGE_1, mediaById } from '../test-utils/exercise-wiki-fixtures';
import { cleanupClients, EMPTY_PAGE, ME_DEMO, ME_NOAI, renderWithClient, SESSION_USER } from '../test-utils/fe-scan-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
// `Image` giả hiện URL nguồn trong testID (spec fe-equipment-scanner §5 "Quy ước chung").
// Dùng `createElement` vì factory của `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu nạp lười module React Native; cổng chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedSearch = jest.mocked(searchExercises);
const mockedListMuscleGroups = jest.mocked(listMuscleGroups);
const mockedListEquipment = jest.mocked(listEquipment);
const mockedGetMedia = jest.mocked(getMedia);

// Chuỗi kỳ vọng chép nguyên từ spec §2.2, §2.4 (không dùng lại chuỗi của code để bắt lỗi chính tả).
const TILE_LABEL = 'Quét thiết bị';
const TILE_HINT = 'Chụp máy tập để biết cách dùng và bài tập phù hợp';

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedSearch, mockedListMuscleGroups, mockedListEquipment, mockedGetMedia]) {
    mock.mockReset();
  }
  // `useMe` tắt khi `signedOut` nên cần phiên `signedIn` (spec §5 "Quy ước chung").
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  mockedSearch.mockResolvedValue(RESULT_PAGE_1);
  mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
  mockedListEquipment.mockResolvedValue(EMPTY_PAGE);
  mockedGetMedia.mockImplementation(mediaById);
});

afterEach(cleanupClients);

describe('Tab Khám phá: ô "Quét thiết bị"', () => {
  it('FESCAN-05 (a) có ai:use: hiện ô ở đầu tab, bấm thì mở /equipment-scanner', async () => {
    mockedGetMe.mockResolvedValue(ME_DEMO);
    await renderWithClient(<ExploreScreen />);

    const tile = await screen.findByRole('button', { name: TILE_LABEL });
    expect(screen.getByText(TILE_HINT)).toBeTruthy();
    expect(screen.getByLabelText('Ô tìm kiếm')).toBeTruthy();
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });

    await fireEvent.press(tile);

    expect(jest.mocked(router.push).mock.calls).toEqual([['/equipment-scanner']]);
  });

  it('FESCAN-05 (b) thiếu ai:use: không có ô "Quét thiết bị", danh sách vẫn tải', async () => {
    mockedGetMe.mockResolvedValue(ME_NOAI);
    await renderWithClient(<ExploreScreen />);

    // Chờ danh sách và ô tìm kiếm hiện để chắc `me` đã tải xong, tránh pass vì màn còn đang tải.
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(screen.getByLabelText('Ô tìm kiếm')).toBeTruthy();
    expect(screen.queryByLabelText(TILE_LABEL)).toBeNull();
    expect(screen.queryByText(TILE_HINT)).toBeNull();
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });
  });
});
