import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';

import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import { getMe } from '@/services/auth';
import { getMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import type { ExerciseSearchParams, ExerciseSummary } from '@/types/exercise-wiki';
import type { Page } from '@/types/page';
import {
  apiError,
  cleanupClients,
  EQUIPMENT_LIST,
  exerciseSummary,
  flushPromises,
  mediaById,
  MUSCLE_GROUPS,
  networkError,
  page,
  renderWithClient,
  RESULT_PAGE_1,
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
// `Image` giả hiện URL nguồn trong testID (spec §5 "Quy ước chung"). Dùng `createElement` vì factory của
// `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu nạp lười module React Native; khi cổng chạy cả suite song song với --coverage, test đầu có thể
// vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedSearch = jest.mocked(searchExercises);
const mockedListMuscleGroups = jest.mocked(listMuscleGroups);
const mockedListEquipment = jest.mocked(listEquipment);
const mockedGetMedia = jest.mocked(getMedia);

// Debounce dùng timer thật 300 ms (spec §5 "Quy ước chung"), và khi cổng chạy cả suite song song với --coverage
// lần render/tải đầu có thể chậm vài giây, nên chờ tới 10s (vẫn dưới `jest.setTimeout(20_000)` ở trên).
const WAIT = { timeout: 10_000 };
// Chờ quá `SEARCH_DEBOUNCE_MS = 300` (spec §2.3) để chắc từ khoá đã qua debounce. Số chép từ spec, không import.
const PAST_DEBOUNCE_MS = 500;

// Trang 2 của FEWIKI-09 (spec §5): "Hít xà đơn", `has_more false`.
const PULL_UP_SUMMARY = exerciseSummary({
  id: 30,
  slug: 'pull-up',
  name: 'Hít xà đơn',
  difficulty_code: 'intermediate',
  difficulty_name: 'Trung cấp',
  difficulty_rank: 2,
});
const RESULT_PAGE_1_HAS_MORE: Page<ExerciseSummary> = page(RESULT_PAGE_1.data, 'c-2');
const RESULT_PAGE_2: Page<ExerciseSummary> = page([PULL_UP_SUMMARY]);

function button(name: string) {
  return screen.getByRole('button', { name });
}

function selectedOf(name: string): boolean | undefined {
  return button(name).props.accessibilityState?.selected;
}

function searchCalls(): ExerciseSearchParams[] {
  return mockedSearch.mock.calls.map(([params]) => params);
}

/** Chờ có lần gọi `searchExercises` mới (sau `previousCount` lần) với đúng tham số, kể cả không thừa key. */
async function expectNewSearchCall(previousCount: number, expected: ExerciseSearchParams) {
  await waitFor(() => {
    expect(mockedSearch.mock.calls.length).toBeGreaterThan(previousCount);
    expect(mockedSearch.mock.lastCall?.[0]).toStrictEqual(expected);
  }, WAIT);
}

async function pressAndExpectCall(name: string, expected: ExerciseSearchParams) {
  const previousCount = mockedSearch.mock.calls.length;
  await fireEvent.press(button(name));
  await expectNewSearchCall(previousCount, expected);
}

async function waitPastDebounce() {
  await act(async () => {
    await new Promise((done) => setTimeout(done, PAST_DEBOUNCE_MS));
  });
}

/** Render rồi chờ danh sách và cả hai bộ lọc tải xong. */
async function renderExploreLoaded() {
  await renderWithClient(<ExploreScreen />);
  expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Lưng' }, WAIT)).toBeTruthy();
  expect(await screen.findByRole('button', { name: 'Tạ đơn' }, WAIT)).toBeTruthy();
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

describe('ExploreScreen: tìm kiếm có debounce', () => {
  it('FEWIKI-06 gõ nhanh chỉ gọi API với từ khoá cuối; "Huỷ" xoá từ khoá; chỉ khoảng trắng không gửi q', async () => {
    await renderExploreLoaded();
    const input = screen.getByLabelText('Ô tìm kiếm');

    // (a) gõ "L" rồi ngay sau đó "Lưng xô": debounce bỏ qua "L".
    await fireEvent.changeText(input, 'L');
    await fireEvent.changeText(input, 'Lưng xô');
    await waitFor(() => expect(mockedSearch).toHaveBeenCalledWith({ limit: 20, q: 'Lưng xô' }), WAIT);
    expect(searchCalls().filter((params) => params.q === 'L')).toEqual([]);
    expect(screen.getByRole('button', { name: 'Xoá bộ lọc' })).toBeTruthy();

    // (b) bấm "Huỷ": ô trống, quay về tìm kiếm không từ khoá, "Xoá bộ lọc" biến mất.
    const countBeforeCancel = mockedSearch.mock.calls.length;
    await fireEvent.press(button('Huỷ'));
    expect(screen.getByLabelText('Ô tìm kiếm').props.value).toBe('');
    await expectNewSearchCall(countBeforeCancel, { limit: 20 });
    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xoá bộ lọc' })).toBeNull();
    expect(screen.queryByText('Xoá bộ lọc')).toBeNull();

    // (c) chỉ khoảng trắng: sau trim là rỗng nên không có lần gọi nào mang key `q`.
    const countAfterCancel = mockedSearch.mock.calls.length;
    await fireEvent.changeText(screen.getByLabelText('Ô tìm kiếm'), '   ');
    await waitPastDebounce();
    await flushPromises();
    const callsAfterCancel = searchCalls().slice(countAfterCancel);
    expect(callsAfterCancel.filter((params) => 'q' in params)).toEqual([]);
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeTruthy();
  });
});

describe('ExploreScreen: lọc đa điều kiện', () => {
  it('FEWIKI-07 mỗi lần bật/tắt bộ lọc gọi lại API đúng tham số; "Xoá bộ lọc" đưa về mặc định', async () => {
    await renderExploreLoaded();
    expect(screen.queryByRole('button', { name: 'Chỉ nhóm cơ chính' })).toBeNull();

    // (1) chọn nhóm cơ "Lưng".
    await pressAndExpectCall('Lưng', { limit: 20, muscle_group_id: [2] });
    expect(selectedOf('Lưng')).toBe(true);
    expect(selectedOf('Chỉ nhóm cơ chính')).toBe(false);

    // (2) "Chỉ nhóm cơ chính".
    const withPrimary = { limit: 20, muscle_group_id: [2], is_primary_only: true };
    await pressAndExpectCall('Chỉ nhóm cơ chính', withPrimary);
    expect(selectedOf('Chỉ nhóm cơ chính')).toBe(true);

    // (3), (4) thiết bị sẵn có, sắp tăng dần.
    await pressAndExpectCall('Tạ đơn', { ...withPrimary, available_equipment_id: [3] });
    const withEquipment = { ...withPrimary, available_equipment_id: [3, 10] };
    await pressAndExpectCall('Ghế phẳng', withEquipment);
    expect(selectedOf('Tạ đơn')).toBe(true);
    expect(selectedOf('Ghế phẳng')).toBe(true);

    // (5) cấp độ tối đa "Trung cấp" (hạng 2); (6) bấm lần nữa thì bỏ chọn, không còn key `max_difficulty_rank`.
    await pressAndExpectCall('Trung cấp', { ...withEquipment, max_difficulty_rank: 2 });
    expect(selectedOf('Trung cấp')).toBe(true);
    await pressAndExpectCall('Trung cấp', withEquipment);
    expect(mockedSearch.mock.lastCall?.[0]).not.toHaveProperty('max_difficulty_rank');
    expect(selectedOf('Trung cấp')).toBe(false);

    // (7) "Xoá bộ lọc": về tham số mặc định, bỏ chọn tất cả.
    await pressAndExpectCall('Xoá bộ lọc', { limit: 20 });
    for (const name of ['Lưng', 'Tạ đơn', 'Ghế phẳng']) expect(selectedOf(name)).toBe(false);
    expect(screen.queryByRole('button', { name: 'Chỉ nhóm cơ chính' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xoá bộ lọc' })).toBeNull();
    expect(screen.queryByText('Xoá bộ lọc')).toBeNull();
  });
});

describe('ExploreScreen: phân trang cursor', () => {
  it('FEWIKI-09 cuộn tới cuối tải trang sau giữ bộ lọc; hết trang thì không gọi thêm', async () => {
    mockedSearch.mockImplementation(async (params) => (params.cursor === 'c-2' ? RESULT_PAGE_2 : RESULT_PAGE_1_HAS_MORE));
    await renderExploreLoaded();

    await pressAndExpectCall('Lưng', { limit: 20, muscle_group_id: [2] });
    expect(await screen.findByText('Chèo tạ đòn', {}, WAIT)).toBeTruthy();
    await flushPromises();

    await fireEvent(screen.getByTestId('exercise-list'), 'onEndReached');
    expect(await screen.findByText('Hít xà đơn', {}, WAIT)).toBeTruthy();
    await fireEvent(screen.getByTestId('exercise-list'), 'onEndReached');
    await flushPromises();

    const backCalls = searchCalls().filter((params) => JSON.stringify(params.muscle_group_id) === '[2]');
    expect(backCalls).toHaveLength(2);
    expect(backCalls[0]).not.toHaveProperty('cursor');
    expect(backCalls[1]).toStrictEqual({ limit: 20, muscle_group_id: [2], cursor: 'c-2' });

    const names = ['Chèo tạ đơn một tay', 'Kéo xô máy', 'Chèo tạ đòn', 'Hít xà đơn'];
    const shownNames = screen.getAllByText(new RegExp(`^(${names.join('|')})$`)).map((node) => node.props.children);
    expect(shownNames).toEqual(names);
  });
});

describe('ExploreScreen: lỗi của bộ lọc', () => {
  it('FEWIKI-10 (a) nhóm cơ lỗi mạng: báo lỗi trong mục, danh sách vẫn hiện; "Tải lại nhóm cơ" tải lại', async () => {
    mockedListMuscleGroups.mockReset();
    mockedListMuscleGroups.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(MUSCLE_GROUPS);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Không tải được nhóm cơ', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Lưng' })).toBeNull();

    await fireEvent.press(button('Tải lại nhóm cơ'));

    expect(await screen.findByRole('button', { name: 'Lưng' }, WAIT)).toBeTruthy();
    expect(mockedListMuscleGroups).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Không tải được nhóm cơ')).toBeNull();
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeTruthy();
  });

  it('FEWIKI-10 (b) thiết bị lỗi 403: báo lỗi trong mục, danh sách vẫn hiện; "Tải lại thiết bị" tải lại', async () => {
    mockedListEquipment.mockReset();
    mockedListEquipment.mockRejectedValueOnce(apiError(403, 'permission_denied')).mockResolvedValueOnce(EQUIPMENT_LIST);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Không tải được thiết bị', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tạ đơn' })).toBeNull();

    await fireEvent.press(button('Tải lại thiết bị'));

    expect(await screen.findByRole('button', { name: 'Tạ đơn' }, WAIT)).toBeTruthy();
    expect(mockedListEquipment).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Không tải được thiết bị')).toBeNull();
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeTruthy();
  });
});
