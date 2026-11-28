import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import { getMe } from '@/services/auth';
import { getMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import type { Me } from '@/types/auth';
import type { ExerciseSummary } from '@/types/exercise-wiki';
import type { Page } from '@/types/page';
import {
  apiError,
  cleanupClients,
  EMPTY_RESULTS,
  EQUIPMENT_LIST,
  flushPromises,
  LOCAL_T,
  mediaById,
  MUSCLE_GROUPS,
  networkError,
  neverResolves,
  renderWithClient,
  RESULT_PAGE_1,
  T,
  WIKI_ME,
  WIKI_SESSION_USER,
} from '../test-utils/exercise-wiki-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
// `Image` giả hiện URL nguồn trong testID để test đọc được ảnh nào được tải (spec §5 "Quy ước chung").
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
const mockedGetMedia = jest.mocked(getMedia);

// Chuỗi kỳ vọng chép nguyên từ spec fe-exercise-wiki §2.4 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const PERMISSION_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';
const NO_WIKI_ACCESS_MESSAGE = 'Bạn không có quyền xem thư viện bài tập';
const EMPTY_TITLE = 'Không tìm thấy bài tập phù hợp';
const EMPTY_HINT = 'Thử từ khoá khác hoặc bỏ bớt bộ lọc';
const MUSCLE_NAMES = ['Ngực', 'Lưng', 'Vai', 'Tay', 'Bụng', 'Chân'];
const EQUIPMENT_NAMES = ['Tạ đòn', 'Tạ đơn', 'Ghế phẳng', 'Máy kéo xô'];
const LEVEL_NAMES = ['Cơ bản', 'Trung cấp', 'Nâng cao'];
const EXERCISE_NAMES = ['Chèo tạ đơn một tay', 'Kéo xô máy', 'Chèo tạ đòn'];

function button(name: string) {
  return screen.getByRole('button', { name });
}

/** Nhãn truy cập của các nút có tên thuộc `names`, theo thứ tự trên cây giao diện. */
function buttonNamesIn(names: string[]): string[] {
  return screen
    .getAllByRole('button')
    .map((node) => node.props.accessibilityLabel as string | undefined)
    .filter((label): label is string => label !== undefined && names.includes(label));
}

function meWith(permissions: string[]): Me {
  return { ...WIKI_ME, permissions };
}

async function renderExplore() {
  return renderWithClient(<ExploreScreen />);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedSearch, mockedListMuscleGroups, mockedListEquipment, mockedGetMedia]) {
    mock.mockReset();
  }
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn` (spec §5 "Quy ước chung").
  useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
  mockedGetMe.mockResolvedValue(WIKI_ME);
  mockedSearch.mockResolvedValue(RESULT_PAGE_1);
  mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
  mockedListEquipment.mockResolvedValue(EQUIPMENT_LIST);
  mockedGetMedia.mockImplementation(mediaById);
});

afterEach(cleanupClients);

describe('ExploreScreen: quyền và trạng thái me', () => {
  it('FEWIKI-04 (a) GET /auth/me đang tải: hiện "Đang tải...", chưa gọi API thư viện', async () => {
    mockedGetMe.mockReturnValue(neverResolves<Me>());
    await renderExplore();

    await waitFor(() => expect(mockedGetMe).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Khám phá' })).toBeTruthy();
    await flushPromises();
    expect(mockedSearch).not.toHaveBeenCalled();
    expect(mockedListMuscleGroups).not.toHaveBeenCalled();
    expect(mockedListEquipment).not.toHaveBeenCalled();
  });

  it('FEWIKI-04 (b) GET /auth/me lỗi mạng: báo lỗi, "Thử lại" tải lại me rồi tìm bài tập', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(WIKI_ME);
    await renderExplore();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(mockedSearch).not.toHaveBeenCalled();

    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(mockedGetMe).toHaveBeenCalledTimes(2);
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEWIKI-04 (c) thiếu exercise:read: hiện thông điệp không có quyền, không gọi 4 service', async () => {
    mockedGetMe.mockResolvedValue(meWith(['equipment:read', 'muscle_group:read', 'workout:manage_own']));
    await renderExplore();

    expect(await screen.findByText(NO_WIKI_ACCESS_MESSAGE)).toBeTruthy();
    await flushPromises();
    expect(mockedSearch).not.toHaveBeenCalled();
    expect(mockedListMuscleGroups).not.toHaveBeenCalled();
    expect(mockedListEquipment).not.toHaveBeenCalled();
    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Ô tìm kiếm')).toBeNull();
  });

  it('FEWIKI-04 (d) chỉ có exercise:read: ẩn "Nhóm cơ", "Thiết bị", danh sách vẫn hoạt động', async () => {
    mockedGetMe.mockResolvedValue(meWith(['exercise:read']));
    await renderExplore();

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    await flushPromises();
    expect(screen.queryByText('Nhóm cơ')).toBeNull();
    expect(screen.queryByText('Thiết bị')).toBeNull();
    expect(mockedListMuscleGroups).not.toHaveBeenCalled();
    expect(mockedListEquipment).not.toHaveBeenCalled();
    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });
    expect(screen.getByText('Cấp độ tối đa')).toBeTruthy();
    expect(screen.getByLabelText('Ô tìm kiếm')).toBeTruthy();
  });
});

describe('ExploreScreen: tải ban đầu và hiển thị', () => {
  it('FEWIKI-05 gọi API đúng tham số, hiện bộ lọc theo thứ tự server và danh sách kết quả', async () => {
    await renderExplore();

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Lưng' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Tạ đơn' })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());

    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });
    expect(mockedListMuscleGroups).toHaveBeenCalledTimes(1);
    expect(mockedListEquipment).toHaveBeenCalledTimes(1);
    expect(mockedListEquipment).toHaveBeenCalledWith({ limit: 100 });

    expect(screen.getByRole('header', { name: 'Khám phá' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Nhóm cơ' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Thiết bị' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Cấp độ tối đa' })).toBeTruthy();
    expect(screen.getByPlaceholderText('Tìm bài tập, nhóm cơ, thiết bị...')).toBeTruthy();

    expect(buttonNamesIn(MUSCLE_NAMES)).toEqual(MUSCLE_NAMES);
    for (const name of MUSCLE_NAMES) expect(button(name).props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.queryByText('Lưng xô')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Chỉ nhóm cơ chính' })).toBeNull();

    for (const name of [...EQUIPMENT_NAMES, ...LEVEL_NAMES]) {
      expect(button(name).props.accessibilityState).toMatchObject({ selected: false });
    }
    expect(buttonNamesIn(EQUIPMENT_NAMES)).toEqual(EQUIPMENT_NAMES);
    expect(buttonNamesIn(LEVEL_NAMES)).toEqual(LEVEL_NAMES);

    const shownNames = screen.getAllByText(new RegExp(`^(${EXERCISE_NAMES.join('|')})$`)).map((node) => node.props.children);
    expect(shownNames).toEqual(EXERCISE_NAMES);
    // "Trung cấp" có ở LevelChip và ở dòng meta của "Chèo tạ đòn"; "Cơ bản" ở LevelChip và 2 dòng meta.
    expect(screen.getAllByText('Trung cấp')).toHaveLength(2);
    expect(screen.getAllByText('Cơ bản')).toHaveLength(3);
    expect(screen.getAllByLabelText('Độ khó 1/3')).toHaveLength(2);
    expect(screen.getByLabelText('Độ khó 2/3')).toBeTruthy();

    expect(mockedGetMedia.mock.calls).toEqual([[T]]);
    expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy();
    expect(screen.getAllByLabelText('Chưa có ảnh')).toHaveLength(2);
    expect(screen.queryByText('Xoá bộ lọc')).toBeNull();
  });
});

describe('ExploreScreen: 4 trạng thái của danh sách', () => {
  it('FEWIKI-08 (a) danh sách đang tải: hiện "Đang tải...", bộ lọc vẫn hiện', async () => {
    mockedSearch.mockReturnValue(neverResolves<Page<ExerciseSummary>>());
    await renderExplore();

    expect(await screen.findByRole('button', { name: 'Lưng' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Tạ đơn' })).toBeTruthy();
    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(EMPTY_TITLE)).toBeNull();
  });

  it('FEWIKI-08 (b) lỗi mạng: báo lỗi có "Thử lại"; bấm thì hiện kết quả', async () => {
    mockedSearch.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(RESULT_PAGE_1);
    await renderExplore();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(button('Thử lại')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Lưng' })).toBeTruthy();

    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
    expect(mockedSearch).toHaveBeenCalledTimes(2);
    expect(mockedSearch).toHaveBeenNthCalledWith(2, { limit: 20 });
  });

  it('FEWIKI-08 (c) 403 permission_denied: hiện thông điệp riêng, không hiện message của server', async () => {
    mockedSearch.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderExplore();

    expect(await screen.findByText(PERMISSION_MESSAGE)).toBeTruthy();
    expect(screen.queryByText(/Thông điệp server/)).toBeNull();
    expect(button('Thử lại')).toBeTruthy();
  });

  it('FEWIKI-08 (d) không có kết quả: hiện trạng thái rỗng kèm gợi ý', async () => {
    mockedSearch.mockResolvedValue(EMPTY_RESULTS);
    await renderExplore();

    expect(await screen.findByText(EMPTY_TITLE)).toBeTruthy();
    expect(screen.getByText(EMPTY_HINT)).toBeTruthy();
    expect(screen.queryByLabelText('Đang tải...')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

describe('ExploreScreen: điều hướng', () => {
  it('FEWIKI-11 bấm bài tập mở chi tiết theo slug', async () => {
    await renderExplore();

    await fireEvent.press(await screen.findByText('Chèo tạ đơn một tay'));
    await fireEvent.press(screen.getByText('Chèo tạ đòn'));

    expect(jest.mocked(router.push).mock.calls).toEqual([['/exercises/dumbbell-row'], ['/exercises/barbell-row']]);
  });
});
