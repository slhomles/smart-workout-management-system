import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import {
  ExerciseResultItem,
  formatExerciseCategory,
  RESULT_THUMB_SIZE,
} from '@/screens/exercise-wiki/ExerciseResultItem';
import { RecentExercisesSection } from '@/screens/exercise-wiki/RecentExercisesSection';
import { getMe } from '@/services/auth';
import { getMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { MAX_RECENT_EXERCISES, useRecentExercises } from '@/store/recent-exercises';
import { useSession } from '@/store/session';
import {
  cleanupClients,
  EQUIPMENT_LIST,
  exerciseSummary,
  LAT_PULLDOWN_SUMMARY,
  LOCAL_T,
  mediaById,
  MUSCLE_GROUPS,
  renderWithClient,
  RESULT_PAGE_1,
  T,
  WIKI_ME,
  WIKI_SESSION_USER,
} from '../test-utils/exercise-wiki-fixtures';
import { EMPTY_PAGE, ME_DEMO, ME_NOAI } from '../test-utils/fe-scan-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedSearch = jest.mocked(searchExercises);
const mockedListMuscleGroups = jest.mocked(listMuscleGroups);
const mockedListEquipment = jest.mocked(listEquipment);
const mockedGetMedia = jest.mocked(getMedia);

const SQUAT_SUMMARY = exerciseSummary(
  {
    id: 1,
    slug: 'barbell-back-squat',
    name: 'Squat gánh tạ đòn',
    difficulty_code: 'intermediate',
    difficulty_name: 'Trung cấp',
    difficulty_rank: 2,
  },
  T,
);

function makeExercise(index: number) {
  return exerciseSummary({
    id: 100 + index,
    slug: `exercise-${index}`,
    name: `Bài tập ${index}`,
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  mockedGetMedia.mockReset();
  mockedGetMedia.mockImplementation(mediaById);
  useRecentExercises.getState().clearRecent();
});

afterEach(cleanupClients);

describe('useRecentExercises', () => {
  it('FEXP-01 thêm bài, dedupe trùng slug lên đầu, giới hạn tối đa 5 bài và clearRecent đưa về rỗng', () => {
    expect(MAX_RECENT_EXERCISES).toBe(5);
    expect(useRecentExercises.getState().items).toEqual([]);

    const ex1 = makeExercise(1);
    const ex2 = makeExercise(2);
    useRecentExercises.getState().addRecent(ex1);
    expect(useRecentExercises.getState().items.map((item) => item.slug)).toEqual(['exercise-1']);

    useRecentExercises.getState().addRecent(ex2);
    useRecentExercises.getState().addRecent(ex1);
    expect(useRecentExercises.getState().items.map((item) => item.slug)).toEqual(['exercise-1', 'exercise-2']);

    for (let i = 1; i <= 7; i += 1) {
      useRecentExercises.getState().addRecent(makeExercise(i));
    }
    const recentSlugs = useRecentExercises.getState().items.map((item) => item.slug);
    expect(recentSlugs).toHaveLength(5);
    expect(recentSlugs).toEqual(['exercise-7', 'exercise-6', 'exercise-5', 'exercise-4', 'exercise-3']);

    useRecentExercises.getState().clearRecent();
    expect(useRecentExercises.getState().items).toEqual([]);
  });
});

describe('ExerciseResultItem', () => {
  it('FEXP-02 bài hỗ trợ AI hiển thị ảnh 64, tên, độ khó, DifficultyBolts, nhãn Sức mạnh và badge AI', async () => {
    expect(RESULT_THUMB_SIZE).toBe(64);
    await renderWithClient(<ExerciseResultItem exercise={SQUAT_SUMMARY} />);

    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());
    const thumbStyle = StyleSheet.flatten(screen.getByTestId('media-thumb').props.style);
    expect(thumbStyle).toMatchObject({ width: 64 });

    expect(screen.getByText('Squat gánh tạ đòn')).toBeTruthy();
    expect(screen.getByText('Trung cấp')).toBeTruthy();
    expect(screen.getByLabelText('Độ khó 2/3')).toBeTruthy();
    expect(screen.getByText('Sức mạnh')).toBeTruthy();
    expect(screen.getByLabelText('Hỗ trợ AI')).toBeTruthy();
    expect(screen.getByText('AI')).toBeTruthy();
  });

  it('FEXP-03 bài không có luật AI không hiện badge AI, vẫn hiện nhãn Sức mạnh và độ khó', async () => {
    await renderWithClient(<ExerciseResultItem exercise={LAT_PULLDOWN_SUMMARY} />);

    const fallbackThumbStyle = StyleSheet.flatten(screen.getByLabelText('Chưa có ảnh').props.style);
    expect(fallbackThumbStyle).toMatchObject({ width: 64 });

    expect(screen.getByText('Kéo xô máy')).toBeTruthy();
    expect(screen.getByText('Cơ bản')).toBeTruthy();
    expect(screen.getByLabelText('Độ khó 1/3')).toBeTruthy();
    expect(screen.getByText('Sức mạnh')).toBeTruthy();
    expect(screen.queryByLabelText('Hỗ trợ AI')).toBeNull();
    expect(screen.queryByText('AI')).toBeNull();
  });

  it('FEXP-04 bấm vào bài gọi addRecent lưu vào store và điều hướng tới /exercises/{slug}', async () => {
    await renderWithClient(<ExerciseResultItem exercise={SQUAT_SUMMARY} />);

    await fireEvent.press(screen.getByText('Squat gánh tạ đòn'));

    expect(useRecentExercises.getState().items).toEqual([SQUAT_SUMMARY]);
    expect(jest.mocked(router.push)).toHaveBeenCalledTimes(1);
    expect(jest.mocked(router.push)).toHaveBeenCalledWith('/exercises/barbell-back-squat');
  });
});

describe('RecentExercisesSection', () => {
  it('FEXP-05 ẩn khi store rỗng hoặc hidden=true; khi có 2 bài hiện tiêu đề, nút Xoá gần đây và đúng thứ tự mới nhất trước', async () => {
    await renderWithClient(<RecentExercisesSection />);
    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();
    expect(screen.queryByText('Xoá gần đây')).toBeNull();

    await cleanupClients();
    useRecentExercises.getState().addRecent(LAT_PULLDOWN_SUMMARY);
    useRecentExercises.getState().addRecent(SQUAT_SUMMARY);

    await renderWithClient(<RecentExercisesSection hidden />);
    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();

    await cleanupClients();
    await renderWithClient(<RecentExercisesSection />);
    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());
    expect(screen.getByTestId('recent-exercises-section')).toBeTruthy();
    expect(screen.getByText('Bài tập gần đây')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xoá gần đây' })).toBeTruthy();

    const titles = screen.getAllByText(/Squat gánh tạ đòn|Kéo xô máy/);
    expect(titles.map((node) => node.props.children)).toEqual(['Squat gánh tạ đòn', 'Kéo xô máy']);
  });

  it('FEXP-06 bấm nút Xoá gần đây gọi clearRecent và ẩn ngay mục Bài tập gần đây', async () => {
    useRecentExercises.getState().addRecent(LAT_PULLDOWN_SUMMARY);
    useRecentExercises.getState().addRecent(SQUAT_SUMMARY);

    await renderWithClient(<RecentExercisesSection />);
    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());
    expect(screen.getByText('Bài tập gần đây')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Xoá gần đây' }));

    expect(useRecentExercises.getState().items).toEqual([]);
    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();
    expect(screen.queryByText('Xoá gần đây')).toBeNull();
    expect(screen.queryByText('Squat gánh tạ đòn')).toBeNull();
    expect(screen.queryByText('Kéo xô máy')).toBeNull();
  });

  it('FEXP-10 bấm 1 bài trong mục Bài tập gần đây điều hướng tới /exercises/{slug}', async () => {
    useRecentExercises.getState().addRecent(LAT_PULLDOWN_SUMMARY);
    useRecentExercises.getState().addRecent(SQUAT_SUMMARY);

    await renderWithClient(<RecentExercisesSection />);
    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());
    await fireEvent.press(screen.getByText('Kéo xô máy'));

    expect(jest.mocked(router.push)).toHaveBeenCalledTimes(1);
    expect(jest.mocked(router.push)).toHaveBeenCalledWith('/exercises/lat-pulldown');
    expect(useRecentExercises.getState().items.map((item) => item.slug)).toEqual([
      'lat-pulldown',
      'barbell-back-squat',
    ]);
  });
});

describe('formatExerciseCategory', () => {
  it('FEXP-11 ánh xạ đủ 6 giá trị loại bài tập sang tiếng Việt ngắn gọn và xử lý giá trị biên không trả undefined', () => {
    expect(formatExerciseCategory('strength')).toBe('Sức mạnh');
    expect(formatExerciseCategory('cardio')).toBe('Cardio');
    expect(formatExerciseCategory('flexibility')).toBe('Giãn cơ');
    expect(formatExerciseCategory('plyometrics')).toBe('Bật nhảy');
    expect(formatExerciseCategory('warmup')).toBe('Khởi động');
    expect(formatExerciseCategory('mobility')).toBe('Linh hoạt');

    // Giá trị enum DB gốc
    expect(formatExerciseCategory('stretching')).toBe('Giãn cơ');
    expect(formatExerciseCategory('plyometric')).toBe('Bật nhảy');

    // Giá trị biên / lạ không trả undefined
    expect(formatExerciseCategory('custom_other')).toBe('custom_other');
    expect(formatExerciseCategory('')).toBe('');
    expect(formatExerciseCategory('toString')).toBe('toString');
    expect(formatExerciseCategory('__proto__')).toBe('__proto__');
  });
});

describe('ExerciseFilters (2 lối tắt gọn)', () => {
  beforeEach(() => {
    for (const mock of [mockedGetMe, mockedSearch, mockedListMuscleGroups, mockedListEquipment]) {
      mock.mockReset();
    }
    useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
    mockedSearch.mockResolvedValue(RESULT_PAGE_1);
    mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
    mockedListEquipment.mockResolvedValue(EMPTY_PAGE);
  });

  it('FEXP-09 (a) đủ ai:use và exercise:read hiện 2 lối tắt ở hàng 2 cột gọn, điều hướng đúng và không tăng lượt gọi API', async () => {
    mockedGetMe.mockResolvedValue(ME_DEMO);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();

    const shortcutsRow = screen.getByTestId('explore-shortcuts-row');
    expect(StyleSheet.flatten(shortcutsRow.props.style)).toMatchObject({ flexDirection: 'row' });

    const scanBtn = screen.getByRole('button', { name: 'Quét thiết bị' });
    const aiBtn = screen.getByRole('button', { name: 'AI Chỉnh tư thế' });
    expect(StyleSheet.flatten(scanBtn.props.style)).toMatchObject({ flex: 1 });
    expect(StyleSheet.flatten(aiBtn.props.style)).toMatchObject({ flex: 1 });

    await fireEvent.press(scanBtn);
    await fireEvent.press(aiBtn);

    expect(jest.mocked(router.push).mock.calls).toEqual([['/equipment-scanner'], ['/ai-trainer']]);
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledTimes(1);
  });

  it('FEXP-09 (b) thiếu ai:use ẩn hàng lối tắt và cả 2 nút, không tăng lượt gọi getMe/searchExercises', async () => {
    mockedGetMe.mockResolvedValue(ME_NOAI);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(screen.queryByTestId('explore-shortcuts-row')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Quét thiết bị' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'AI Chỉnh tư thế' })).toBeNull();
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledTimes(1);
  });
});

type JsonNode = string | number | null | { type: string; props?: Record<string, unknown>; children?: JsonNode[] };

function collectRenderedText(node: JsonNode | JsonNode[] | null): string[] {
  if (node == null) return [];
  if (Array.isArray(node)) return node.flatMap(collectRenderedText);
  if (typeof node !== 'object') return [String(node)];
  const placeholder = typeof node.props?.placeholder === 'string' ? [node.props.placeholder] : [];
  return [...placeholder, ...collectRenderedText(node.children ?? null)];
}

function expectInOrder(labels: readonly string[]): void {
  const rendered = collectRenderedText(screen.toJSON() as JsonNode | JsonNode[] | null);
  let prevIndex = -1;
  for (const label of labels) {
    const index = rendered.findIndex((text, idx) => idx > prevIndex && text === label);
    expect(index).toBeGreaterThan(prevIndex);
    prevIndex = index;
  }
}

describe('ExploreScreen: tích hợp Bài tập gần đây, tiêu đề Tất cả bài tập và tương thích ngược', () => {
  const RECENT_SECOND = makeExercise(2);

  beforeEach(() => {
    for (const mock of [mockedGetMe, mockedSearch, mockedListMuscleGroups, mockedListEquipment]) {
      mock.mockReset();
    }
    useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
    mockedGetMe.mockResolvedValue(ME_DEMO);
    mockedSearch.mockResolvedValue(RESULT_PAGE_1);
    mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
    mockedListEquipment.mockResolvedValue(EQUIPMENT_LIST);
  });

  it('FEXP-07 ẩn mục Bài tập gần đây khi gõ tìm kiếm hoặc chọn chip lọc, hiện lại khi Huỷ hoặc Xoá bộ lọc', async () => {
    useRecentExercises.getState().addRecent(RECENT_SECOND);
    useRecentExercises.getState().addRecent(SQUAT_SUMMARY);

    await renderWithClient(<ExploreScreen />);
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Lưng' })).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('image:' + LOCAL_T).length).toBeGreaterThan(0));

    const initialSection = screen.getByTestId('recent-exercises-section');
    expect(screen.getByText('Bài tập gần đây')).toBeTruthy();
    expect(within(initialSection).getByText('Squat gánh tạ đòn')).toBeTruthy();
    expect(within(initialSection).getByText('Bài tập 2')).toBeTruthy();

    // (a) Gõ từ khoá tìm kiếm -> ẩn ngay; bấm "Huỷ" -> hiện lại.
    await fireEvent.changeText(screen.getByLabelText('Ô tìm kiếm'), 'Chèo');
    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Huỷ' }));
    const afterCancelSection = screen.getByTestId('recent-exercises-section');
    expect(screen.getByText('Bài tập gần đây')).toBeTruthy();
    expect(within(afterCancelSection).getByText('Squat gánh tạ đòn')).toBeTruthy();
    expect(within(afterCancelSection).getByText('Bài tập 2')).toBeTruthy();

    // (b) Chọn 1 chip lọc -> ẩn ngay; bấm "Xoá bộ lọc" -> hiện lại đủ 2 bài.
    await fireEvent.press(screen.getByRole('button', { name: 'Lưng' }));
    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Xoá bộ lọc' }));
    const afterResetSection = screen.getByTestId('recent-exercises-section');
    expect(screen.getByText('Bài tập gần đây')).toBeTruthy();
    expect(within(afterResetSection).getByText('Squat gánh tạ đòn')).toBeTruthy();
    expect(within(afterResetSection).getByText('Bài tập 2')).toBeTruthy();
  });

  it('FEXP-08 có quyền exercise:read hiện tiêu đề Tất cả bài tập phía trên danh sách (và dưới Bài tập gần đây); thiếu quyền thì ẩn', async () => {
    useRecentExercises.getState().addRecent(RECENT_SECOND);
    useRecentExercises.getState().addRecent(SQUAT_SUMMARY);

    await renderWithClient(<ExploreScreen />);
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    await waitFor(() => expect(screen.getAllByTestId('image:' + LOCAL_T).length).toBeGreaterThan(0));
    expect(screen.getByRole('header', { name: 'Tất cả bài tập' })).toBeTruthy();
    expectInOrder(['Bài tập gần đây', 'Tất cả bài tập', 'Chèo tạ đơn một tay']);

    await cleanupClients();
    useRecentExercises.getState().clearRecent();
    mockedGetMe.mockResolvedValue({ ...WIKI_ME, permissions: ['equipment:read', 'muscle_group:read'] });
    mockedSearch.mockClear();

    await renderWithClient(<ExploreScreen />);
    expect(await screen.findByText('Bạn không có quyền xem thư viện bài tập')).toBeTruthy();
    expect(screen.queryByRole('header', { name: 'Tất cả bài tập' })).toBeNull();
    expect(screen.queryByText('Tất cả bài tập')).toBeNull();
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('FEXP-12 tương thích ngược với các ràng buộc của FEWIKI-05, FEWIKI-11, FESCAN-05 và AIHUB-07', async () => {
    expect(useRecentExercises.getState().items).toEqual([]);

    await renderWithClient(<ExploreScreen />);
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Lưng' })).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Tạ đơn' })).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());

    expect(screen.queryByTestId('recent-exercises-section')).toBeNull();
    expect(screen.queryByText('Bài tập gần đây')).toBeNull();

    // Tiêu đề bộ lọc cũ và thứ tự 2 lối tắt + mô tả trước ô tìm kiếm.
    expect(screen.getByRole('header', { name: 'Nhóm cơ' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Thiết bị' })).toBeTruthy();
    expect(screen.getByRole('header', { name: 'Cấp độ tối đa' })).toBeTruthy();
    expect(screen.getByText('Chụp máy tập để biết cách dùng và bài tập phù hợp')).toBeTruthy();
    expect(screen.getByText('Chọn bài tập để camera AI đếm rep và chỉnh form')).toBeTruthy();
    expectInOrder([
      'Quét thiết bị',
      'AI Chỉnh tư thế',
      'Tìm bài tập, nhóm cơ, thiết bị...',
      'Tất cả bài tập',
      'Chèo tạ đơn một tay',
    ]);

    // Không làm trùng tên bài hay lệch số lượng nhãn độ khó của FEWIKI-05.
    const exerciseNames = ['Chèo tạ đơn một tay', 'Kéo xô máy', 'Chèo tạ đòn'];
    const shownNames = screen
      .getAllByText(new RegExp(`^(${exerciseNames.join('|')})$`))
      .map((node) => node.props.children);
    expect(shownNames).toEqual(exerciseNames);
    expect(screen.getAllByText('Cơ bản')).toHaveLength(3);
    expect(screen.getAllByText('Trung cấp')).toHaveLength(2);

    // Bấm 2 bài khác nhau liên tiếp điều hướng đúng slug (FEWIKI-11).
    await fireEvent.press(screen.getByText('Chèo tạ đơn một tay'));
    await fireEvent.press(screen.getByText('Chèo tạ đòn'));
    expect(jest.mocked(router.push).mock.calls).toEqual([['/exercises/dumbbell-row'], ['/exercises/barbell-row']]);
  });
});
