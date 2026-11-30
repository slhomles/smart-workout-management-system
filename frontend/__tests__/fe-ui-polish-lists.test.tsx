/**
 * Danh sách phân trang cursor (spec fe-ui-polish §5 UIP-04; frontend-standards §3, §10.6): danh sách là
 * `FlatList` (lưới ảnh nhóm theo tháng là `SectionList`, cùng họ VirtualizedList), cuộn tới cuối gọi trang sau
 * bằng `next_cursor` của server, trang cuối thì không gọi thêm.
 * "Lịch sử buổi tập" dạng danh sách chưa có trong frontend nên không phủ (spec §6 ý 4).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { FlatList, SectionList } from 'react-native';

import ReportsScreen from '@/screens/dashboard/ReportsScreen';
import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import GalleryScreen from '@/screens/progress-gallery/GalleryScreen';
import { getMe } from '@/services/auth';
import { listReports } from '@/services/dashboard';
import { getMedia as getWikiMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { getMedia as getPhotoMedia, listProgressPhotos } from '@/services/progress-gallery';
import { useSession } from '@/store/session';
import type { Me } from '@/types/auth';

import { REPORT_R1, REPORT_R2 } from '../test-utils/fe-dashboard-fixtures';
import {
  BARBELL_ROW_SUMMARY,
  DUMBBELL_ROW_SUMMARY,
  EQUIPMENT_LIST,
  LAT_PULLDOWN_SUMMARY,
  mediaById,
  MUSCLE_GROUPS,
  WIKI_ME,
  WIKI_SESSION_USER,
} from '../test-utils/exercise-wiki-fixtures';
import { cleanupClients, flushPromises, mediaFor, P_SIDE, P_W00, P_W06, page, renderWithClient } from '../test-utils/fe-gallery-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/dashboard');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/progress-gallery');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
// Dùng `createElement` vì factory của `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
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
const mockedSearch = jest.mocked(searchExercises);
const mockedListMuscleGroups = jest.mocked(listMuscleGroups);
const mockedListEquipment = jest.mocked(listEquipment);
const mockedGetWikiMedia = jest.mocked(getWikiMedia);
const mockedListPhotos = jest.mocked(listProgressPhotos);
const mockedGetPhotoMedia = jest.mocked(getPhotoMedia);
const mockedListReports = jest.mocked(listReports);

const WAIT = { timeout: 5000 };
// Persona seed "demo" đủ quyền của cả ba màn (Khám phá, Nhật ký ảnh, Báo cáo đã xuất).
const ALL_ME: Me = {
  ...WIKI_ME,
  permissions: [...WIKI_ME.permissions, 'progress_photo:manage_own', 'report:export_own'],
};

type ListClass = typeof FlatList | typeof SectionList;

/**
 * RNTL 14 chỉ giữ cây host nên không còn `UNSAFE_getByType`: spy `render` của lớp danh sách rồi xem `this.props`
 * của các lần render để khẳng định phần tử mang `testID` đúng là lớp đó.
 */
function spyListRender(listClass: ListClass) {
  return jest.spyOn(listClass.prototype as { render: () => unknown }, 'render');
}

function renderedTestIds(spy: ReturnType<typeof spyListRender>): (string | undefined)[] {
  return spy.mock.contexts.map((ctx) => (ctx as { props: { testID?: string } }).props.testID);
}

function reachEnd(testID: string) {
  return fireEvent(screen.getByTestId(testID), 'endReached');
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn`.
  useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
  mockedGetMe.mockResolvedValue(ALL_ME);
  mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
  mockedListEquipment.mockResolvedValue(EQUIPMENT_LIST);
  mockedGetWikiMedia.mockImplementation(mediaById);
  mockedGetPhotoMedia.mockImplementation(async (id: string) => mediaFor(id));
});

afterEach(async () => {
  jest.restoreAllMocks();
  await cleanupClients();
});

describe('Danh sách phân trang cursor (UIP-04)', () => {
  it('UIP-04 Khám phá: danh sách bài tập là FlatList, cuộn cuối tải trang 2 bằng next_cursor, trang cuối không gọi thêm', async () => {
    const flatListRender = spyListRender(FlatList);
    mockedSearch
      .mockResolvedValueOnce(page([DUMBBELL_ROW_SUMMARY, LAT_PULLDOWN_SUMMARY], 'c2'))
      .mockResolvedValueOnce(page([BARBELL_ROW_SUMMARY]));
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Kéo xô máy', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText('Chèo tạ đòn')).toBeNull();
    expect(renderedTestIds(flatListRender)).toContain('exercise-list');

    await reachEnd('exercise-list');
    expect(await screen.findByText('Chèo tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(mockedSearch.mock.calls.map(([params]) => params)).toEqual([{ limit: 20 }, { limit: 20, cursor: 'c2' }]);

    await reachEnd('exercise-list');
    await flushPromises();
    expect(mockedSearch).toHaveBeenCalledTimes(2);
  });

  it('UIP-04 Khám phá: hàng "Nhóm cơ" và "Thiết bị" từ API là FlatList ngang, đủ phần tử theo thứ tự server', async () => {
    const flatListRender = spyListRender(FlatList);
    mockedSearch.mockResolvedValue(page([DUMBBELL_ROW_SUMMARY]));
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByRole('button', { name: 'Máy kéo xô' }, WAIT)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Chân' }, WAIT)).toBeTruthy();
    const horizontalIds = flatListRender.mock.contexts
      .map((ctx) => (ctx as { props: { testID?: string; horizontal?: boolean } }).props)
      .filter((props) => props.horizontal === true)
      .map((props) => props.testID);
    expect(horizontalIds).toEqual(expect.arrayContaining(['muscle-group-list', 'equipment-list']));
    const muscleLabels = MUSCLE_GROUPS.data.map((group) => group.name);
    const shownMuscles = screen
      .getAllByRole('button')
      .map((node) => node.props.accessibilityLabel as string | undefined)
      .filter((label) => label !== undefined && muscleLabels.includes(label));
    expect(shownMuscles).toEqual(muscleLabels);
  });

  it('UIP-04 Nhật ký ảnh: lưới là SectionList (VirtualizedList), cuộn cuối tải trang 2 bằng next_cursor, trang cuối dừng', async () => {
    const sectionListRender = spyListRender(SectionList);
    mockedListPhotos.mockResolvedValueOnce(page([P_SIDE, P_W06], 'c2')).mockResolvedValueOnce(page([P_W00]));
    await renderWithClient(<GalleryScreen />);

    expect(await screen.findByLabelText('Ảnh 26/11/2026, Mặt bên', {}, WAIT)).toBeTruthy();
    expect(screen.queryByLabelText('Ảnh 15/10/2026, Mặt trước')).toBeNull();
    expect(renderedTestIds(sectionListRender)).toContain('progress-photo-list');

    await reachEnd('progress-photo-list');
    expect(await screen.findByLabelText('Ảnh 15/10/2026, Mặt trước', {}, WAIT)).toBeTruthy();
    expect(mockedListPhotos.mock.calls.map(([params]) => params)).toEqual([{ limit: 30 }, { limit: 30, cursor: 'c2' }]);

    await reachEnd('progress-photo-list');
    await flushPromises();
    expect(mockedListPhotos).toHaveBeenCalledTimes(2);
  });

  it('UIP-04 Báo cáo đã xuất: danh sách là FlatList, cuộn cuối tải trang 2 bằng next_cursor, trang cuối dừng', async () => {
    const flatListRender = spyListRender(FlatList);
    mockedListReports.mockResolvedValueOnce(page([REPORT_R1], 'c2')).mockResolvedValueOnce(page([REPORT_R2]));
    await renderWithClient(<ReportsScreen />);

    expect(await screen.findByTestId('report-r-1', {}, WAIT)).toBeTruthy();
    expect(screen.queryByTestId('report-r-2')).toBeNull();
    expect(renderedTestIds(flatListRender)).toContain('reports-list');

    await reachEnd('reports-list');
    expect(await screen.findByTestId('report-r-2', {}, WAIT)).toBeTruthy();
    await waitFor(() => expect(mockedListReports).toHaveBeenCalledTimes(2));
    expect(mockedListReports.mock.calls[0]?.[0].cursor).toBeUndefined();
    expect(mockedListReports.mock.calls[1]?.[0]).toMatchObject({ cursor: 'c2' });

    await reachEnd('reports-list');
    await flushPromises();
    expect(mockedListReports).toHaveBeenCalledTimes(2);
  });
});
