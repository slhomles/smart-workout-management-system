import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Platform } from 'react-native';

import AiTrainerLayout from '@/app/ai-trainer/_layout';
import AiTrainerSlugRoute from '@/app/ai-trainer/[slug]';
import AiTrainerHubRoute from '@/app/ai-trainer/index';
import AiTrainerHubScreen from '@/screens/ai-trainer/AiTrainerHubScreen';
import AiTrainerScreen from '@/screens/ai-trainer/AiTrainerScreen';

import {
  AI_CATALOG_PAGE_LIMIT,
  filterAiHubItems,
  formatAiMeta,
  formatModeBadge,
  MAX_AI_CATALOG_PAGES,
  normalizeSearchText,
  toAiHubItems,
  type AiHubExerciseItem,
} from '@/screens/ai-trainer/hub-logic';
import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import HomeScreen from '@/screens/home/HomeScreen';
import { getMe } from '@/services/auth';
import { getMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import {
  listMuscleRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
} from '@/services/workout';
import type { ExerciseSummary } from '@/types/exercise-wiki';
import { getPoseRules } from '@/utils/pose';

import {
  exerciseSummary,
  LAT_PULLDOWN_SUMMARY,
  mediaById,
  MUSCLE_GROUPS,
  RESULT_PAGE_1,
} from '../test-utils/exercise-wiki-fixtures';
import { EMPTY_PAGE, ME_DEMO, ME_NOAI } from '../test-utils/fe-scan-fixtures';
import {
  cleanupClients,
  DEMO_ME,
  fakeDateOnly,
  flushPromises,
  meWithout,
  networkError,
  NOW,
  page,
  PLAN_PPL,
  RECOVERY_DEMO,
  renderWithClient,
  resetWorkoutState,
  T1,
  T2,
  toSummary,
  WEEK_SCHEDULES,
  WS_CUR,
} from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});
// Camera native và MediaPipe không chạy trong jest khi nạp route `/ai-trainer/[slug]` (giống fe-ai-trainer-intro.test.tsx).
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedListSessions = jest.mocked(listSessions);
const mockedListSchedules = jest.mocked(listSchedules);
const mockedListWorkoutPlans = jest.mocked(listWorkoutPlans);
const mockedListPlanTemplates = jest.mocked(listPlanTemplates);
const mockedListMuscleRecovery = jest.mocked(listMuscleRecovery);
const mockedSearch = jest.mocked(searchExercises);
const mockedListMuscleGroups = jest.mocked(listMuscleGroups);
const mockedListEquipment = jest.mocked(listEquipment);
const mockedGetMedia = jest.mocked(getMedia);

const AI_CARD_LABEL = 'AI Chỉnh tư thế';
const AI_CARD_DESCRIPTION = 'Chọn bài tập để camera AI đếm rep và chỉnh form';
const SCAN_TILE_LABEL = 'Quét thiết bị';
const AI_TRAINER_ROUTE = '/ai-trainer';
const LOADING_LABEL = 'Đang tải...';
const WAIT = { timeout: 5000 };

const SQUAT_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 1,
    slug: 'barbell-back-squat',
    name: 'Squat với tạ đòn',
    difficulty_code: 'intermediate',
    difficulty_name: 'Trung bình',
    difficulty_rank: 2,
  }),
  name_en: 'Barbell Back Squat',
};

const PUSH_UP_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 2,
    slug: 'push-up',
    name: 'Hít đất',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  name_en: 'Push-up',
};

const PLANK_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 3,
    slug: 'plank',
    name: 'Plank',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  name_en: 'Plank',
};

const PLANK_DUPLICATE_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 99,
    slug: 'plank',
    name: 'Plank bản trùng',
    difficulty_code: 'advanced',
    difficulty_name: 'Nâng cao',
    difficulty_rank: 3,
  }),
  name_en: 'Plank Duplicate',
};

const TREADMILL_SUMMARY: ExerciseSummary = {
  ...exerciseSummary({
    id: 4,
    slug: 'treadmill-run',
    name: 'Chạy máy',
    difficulty_code: 'beginner',
    difficulty_name: 'Cơ bản',
    difficulty_rank: 1,
  }),
  category: 'cardio',
  name_en: 'Treadmill Run',
};

function buildSampleItems(): AiHubExerciseItem[] {
  return toAiHubItems([SQUAT_SUMMARY, PUSH_UP_SUMMARY, PLANK_SUMMARY]);
}

function buildFrontItem(base: AiHubExerciseItem): AiHubExerciseItem {
  return {
    ...base,
    exercise: {
      ...base.exercise,
      id: 104,
      slug: 'push-up-front',
      difficulty_code: 'intermediate',
      difficulty_name: 'Trung bình',
      difficulty_rank: 2,
    },
    rule: { ...base.rule, view: 'front' },
    view: 'front',
  };
}

describe('hub-logic (spec fe-ai-trainer-hub §2.2)', () => {
  it('AIHUB-01 toAiHubItems chỉ giữ bài có luật AI, loại trùng theo slug và giữ đúng thứ tự', () => {
    expect(AI_CATALOG_PAGE_LIMIT).toBe(100);
    expect(MAX_AI_CATALOG_PAGES).toBe(10);
    expect(toAiHubItems([])).toEqual([]);

    const items = toAiHubItems([
      SQUAT_SUMMARY,
      TREADMILL_SUMMARY,
      PLANK_SUMMARY,
      PLANK_DUPLICATE_SUMMARY,
    ]);

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.exercise.slug)).toEqual(['barbell-back-squat', 'plank']);

    expect(items[0]).toEqual({
      exercise: SQUAT_SUMMARY,
      rule: getPoseRules('barbell-back-squat'),
      mode: 'reps',
      view: 'side',
    });

    expect(items[1]).toEqual({
      exercise: PLANK_SUMMARY,
      rule: getPoseRules('plank'),
      mode: 'isometric',
      view: 'side',
    });
    expect(items[1]?.exercise.id).toBe(PLANK_SUMMARY.id);
  });

  it('AIHUB-02 filterAiHubItems tìm kiếm không dấu, không phân biệt hoa thường theo name, name_en và slug', () => {
    expect(normalizeSearchText('  Hít ĐẤT ')).toBe('hit dat');
    expect(normalizeSearchText('Đẩy')).toBe('day');
    expect(normalizeSearchText('   ')).toBe('');

    const items = buildSampleItems();
    const slugsOf = (query: string) =>
      filterAiHubItems(items, query, 'all').map((item) => item.exercise.slug);

    expect(slugsOf('hit dat')).toEqual(['push-up']);
    expect(slugsOf('  hit dat  ')).toEqual(['push-up']);
    expect(slugsOf('SQUAT')).toEqual(['barbell-back-squat']);
    expect(slugsOf('plank')).toEqual(['plank']);
    expect(slugsOf('back-squat')).toEqual(['barbell-back-squat']);
    expect(slugsOf('barbell back')).toEqual(['barbell-back-squat']);
    expect(slugsOf('khong-khop')).toEqual([]);
    expect(slugsOf('')).toEqual(['barbell-back-squat', 'push-up', 'plank']);
    expect(slugsOf('   ')).toEqual(['barbell-back-squat', 'push-up', 'plank']);

    const nullNameEnItems = toAiHubItems([{ ...PUSH_UP_SUMMARY, name_en: null }]);
    expect(filterAiHubItems(nullNameEnItems, 'hit dat', 'all')).toHaveLength(1);
    expect(filterAiHubItems(nullNameEnItems, 'push-up', 'all')).toHaveLength(1);
  });

  it('AIHUB-03 filterAiHubItems lọc đúng theo chip reps, isometric, side, front và all', () => {
    const baseItems = buildSampleItems();
    const pushUpItem = baseItems[1];
    expect(pushUpItem).toBeDefined();
    if (!pushUpItem) return;

    const frontItem = buildFrontItem(pushUpItem);
    const items = [...baseItems, frontItem];
    const slugsFor = (query: string, filter: Parameters<typeof filterAiHubItems>[2]) =>
      filterAiHubItems(items, query, filter).map((item) => item.exercise.slug);

    expect(slugsFor('', 'reps')).toEqual(['barbell-back-squat', 'push-up', 'push-up-front']);
    expect(slugsFor('', 'isometric')).toEqual(['plank']);
    expect(slugsFor('', 'side')).toEqual(['barbell-back-squat', 'push-up', 'plank']);
    expect(slugsFor('', 'front')).toEqual(['push-up-front']);
    expect(slugsFor('', 'all')).toEqual([
      'barbell-back-squat',
      'push-up',
      'plank',
      'push-up-front',
    ]);
    expect(slugsFor('hit dat', 'front')).toEqual(['push-up-front']);
    expect(slugsFor('squat', 'isometric')).toEqual([]);
  });

  it('AIHUB-04 formatModeBadge và formatAiMeta định dạng đúng nhãn chế độ và góc quay tiếng Việt', () => {
    expect(formatModeBadge('reps')).toBe('Đếm rep');
    expect(formatModeBadge('isometric')).toBe('Giữ tĩnh');

    const [squatItem, pushUpItem, plankItem] = buildSampleItems();
    expect(squatItem).toBeDefined();
    expect(pushUpItem).toBeDefined();
    expect(plankItem).toBeDefined();
    if (!squatItem || !pushUpItem || !plankItem) return;

    const frontItem = buildFrontItem(pushUpItem);

    expect(formatAiMeta(squatItem)).toBe('Trung bình · Quay ngang');
    expect(formatAiMeta(frontItem)).toBe('Trung bình · Chính diện');
    expect(formatAiMeta(plankItem)).toBe('Cơ bản · Quay ngang');
  });
});

async function waitForHomeLoaded(): Promise<void> {
  await screen.findByText('Mục tiêu tuần', {}, WAIT);
  await waitFor(() => expect(screen.queryAllByLabelText(LOADING_LABEL)).toHaveLength(0), WAIT);
}

describe('AiTrainerEntryCard trên HomeScreen (spec fe-ai-trainer-hub §2.4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fakeDateOnly(NOW);
    resetWorkoutState();
    mockedGetMe.mockResolvedValue(DEMO_ME);
    mockedListSessions.mockResolvedValue(page([]));
    mockedListSchedules.mockResolvedValue(WEEK_SCHEDULES);
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
    mockedListPlanTemplates.mockResolvedValue(page([T1, T2]));
    mockedListMuscleRecovery.mockResolvedValue(RECOVERY_DEMO);
  });

  afterEach(async () => {
    await cleanupClients();
    jest.useRealTimers();
  });

  it('AIHUB-05 đủ quyền hiện thẻ AI Chỉnh tư thế trước Mục tiêu tuần, bấm mở /ai-trainer và không tăng lượt gọi getMe', async () => {
    await renderWithClient(<HomeScreen />);
    await waitForHomeLoaded();

    const card = await screen.findByRole('button', { name: AI_CARD_LABEL });
    expect(screen.getByText(AI_CARD_DESCRIPTION)).toBeTruthy();

    const renderedTree = JSON.stringify(screen.toJSON());
    expect(renderedTree.indexOf(AI_CARD_LABEL)).toBeGreaterThan(-1);
    expect(renderedTree.indexOf('Mục tiêu tuần')).toBeGreaterThan(renderedTree.indexOf(AI_CARD_LABEL));

    await fireEvent.press(card);

    expect(jest.mocked(router.push).mock.calls).toEqual([[AI_TRAINER_ROUTE]]);
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
  });

  it('AIHUB-06 (a) thiếu ai:use không render nút AI Chỉnh tư thế trên HomeScreen', async () => {
    mockedGetMe.mockResolvedValue(meWithout('ai:use'));
    await renderWithClient(<HomeScreen />);
    await waitForHomeLoaded();

    expect(screen.queryByRole('button', { name: AI_CARD_LABEL })).toBeNull();
    expect(screen.queryByText(AI_CARD_DESCRIPTION)).toBeNull();
  });

  it('AIHUB-06 (b) thiếu exercise:read không render nút AI Chỉnh tư thế trên HomeScreen', async () => {
    mockedGetMe.mockResolvedValue(meWithout('exercise:read'));
    await renderWithClient(<HomeScreen />);
    await waitForHomeLoaded();

    expect(screen.queryByRole('button', { name: AI_CARD_LABEL })).toBeNull();
    expect(screen.queryByText(AI_CARD_DESCRIPTION)).toBeNull();
  });
});

describe('AiTrainerEntryCard trên ExploreScreen (spec fe-ai-trainer-hub §2.4)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetWorkoutState();
    mockedSearch.mockResolvedValue(RESULT_PAGE_1);
    mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
    mockedListEquipment.mockResolvedValue(EMPTY_PAGE);
    mockedGetMedia.mockImplementation(mediaById);
  });

  afterEach(async () => {
    await cleanupClients();
  });

  it('AIHUB-07 (a) đủ ai:use và exercise:read hiện cả Quét thiết bị và AI Chỉnh tư thế, bấm mở /ai-trainer', async () => {
    mockedGetMe.mockResolvedValue(ME_DEMO);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.getByRole('button', { name: SCAN_TILE_LABEL })).toBeTruthy();

    const aiCard = screen.getByRole('button', { name: AI_CARD_LABEL });
    expect(screen.getByText(AI_CARD_DESCRIPTION)).toBeTruthy();

    await fireEvent.press(aiCard);

    expect(jest.mocked(router.push).mock.calls).toEqual([[AI_TRAINER_ROUTE]]);
    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
  });

  it('AIHUB-07 (b) thiếu ai:use ẩn cả Quét thiết bị và AI Chỉnh tư thế, searchExercises vẫn gọi 1 lần', async () => {
    mockedGetMe.mockResolvedValue(ME_NOAI);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: SCAN_TILE_LABEL })).toBeNull();
    expect(screen.queryByRole('button', { name: AI_CARD_LABEL })).toBeNull();
    expect(screen.queryByLabelText(SCAN_TILE_LABEL)).toBeNull();
    expect(screen.queryByLabelText(AI_CARD_LABEL)).toBeNull();
    expect(screen.queryByText(AI_CARD_DESCRIPTION)).toBeNull();
    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
  });
});

describe('AiTrainerHubScreen (spec fe-ai-trainer-hub §2.3, §2.5)', () => {
  let platformRestore: { restore: () => void } | null = null;

  beforeEach(() => {
    jest.clearAllMocks();
    resetWorkoutState();
    mockedGetMe.mockResolvedValue(DEMO_ME);
    mockedGetMedia.mockImplementation(mediaById);
  });

  afterEach(async () => {
    platformRestore?.restore();
    platformRestore = null;
    await cleanupClients();
  });

  it('AIHUB-08 (a) thiếu ai:use hiện EmptyState khoá, không gọi searchExercises và nút Quay lại gọi router.back', async () => {
    mockedGetMe.mockResolvedValue(meWithout('ai:use'));
    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Bạn không có quyền dùng AI chỉnh tư thế', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('AI Chỉnh tư thế')).toBeTruthy();
    expect(mockedSearch).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }));
    expect(jest.mocked(router.back)).toHaveBeenCalledTimes(1);
  });

  it('AIHUB-08 (b) có ai:use nhưng thiếu exercise:read hiện EmptyState khoá thư viện và không gọi searchExercises', async () => {
    mockedGetMe.mockResolvedValue(meWithout('exercise:read'));
    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Bạn không có quyền xem thư viện bài tập', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText('Bạn không có quyền dùng AI chỉnh tư thế')).toBeNull();
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('AIHUB-09 (a) tự tải đủ 2 trang searchExercises, chỉ hiện bài có luật AI và bấm vào điều hướng đúng slug', async () => {
    mockedSearch
      .mockResolvedValueOnce(page([SQUAT_SUMMARY, TREADMILL_SUMMARY], 'cursor-2'))
      .mockResolvedValueOnce(page([PLANK_SUMMARY, LAT_PULLDOWN_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Plank', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText('Chạy máy')).toBeNull();
    expect(screen.queryByText('Kéo xô máy')).toBeNull();

    expect(mockedSearch).toHaveBeenCalledTimes(2);
    expect(mockedSearch).toHaveBeenNthCalledWith(1, { limit: 100 });
    expect(mockedSearch).toHaveBeenNthCalledWith(2, { limit: 100, cursor: 'cursor-2' });
    expect(screen.getByText('Trung bình · Quay ngang')).toBeTruthy();

    await fireEvent.press(screen.getByText('Squat với tạ đòn'));
    expect(jest.mocked(router.push).mock.calls).toEqual([['/ai-trainer/barbell-back-squat']]);
  });

  it('AIHUB-09 (b) dừng phân trang ở trần 10 trang và loại trùng theo slug', async () => {
    mockedSearch.mockResolvedValue(page([SQUAT_SUMMARY], 'next'));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(mockedSearch).toHaveBeenCalledTimes(10);
    expect(screen.getAllByText('Squat với tạ đòn')).toHaveLength(1);
  });

  it('AIHUB-10 (a) tìm kiếm không dấu, lọc chip Giữ tĩnh, hiện trạng thái rỗng và Xoá bộ lọc khôi phục danh sách', async () => {
    mockedSearch.mockResolvedValue(page([SQUAT_SUMMARY, PUSH_UP_SUMMARY, PLANK_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Hít đất')).toBeTruthy();
    expect(screen.getByText('Plank')).toBeTruthy();

    const searchInput = screen.getByPlaceholderText('Tìm bài tập hỗ trợ AI...');
    await fireEvent.changeText(searchInput, 'hit dat');

    expect(screen.getByText('Hít đất')).toBeTruthy();
    expect(screen.queryByText('Squat với tạ đòn')).toBeNull();
    expect(screen.queryByText('Plank')).toBeNull();

    await fireEvent.changeText(searchInput, '');
    await fireEvent.press(screen.getByRole('button', { name: 'Giữ tĩnh' }));

    expect(screen.getByRole('button', { name: 'Giữ tĩnh' }).props.accessibilityState).toEqual({ selected: true });
    expect(screen.getByText('Plank')).toBeTruthy();
    expect(screen.queryByText('Squat với tạ đòn')).toBeNull();
    expect(screen.queryByText('Hít đất')).toBeNull();

    await fireEvent.changeText(searchInput, 'khong ton tai');

    expect(screen.getByText('Không tìm thấy bài tập AI phù hợp')).toBeTruthy();
    expect(screen.queryByText('Squat với tạ đòn')).toBeNull();
    expect(screen.queryByText('Hít đất')).toBeNull();
    expect(screen.queryByText('Plank')).toBeNull();

    await fireEvent.press(screen.getByRole('button', { name: 'Xoá bộ lọc' }));

    expect(screen.getByText('Squat với tạ đòn')).toBeTruthy();
    expect(screen.getByText('Hít đất')).toBeTruthy();
    expect(screen.getByText('Plank')).toBeTruthy();
    expect(screen.getByPlaceholderText('Tìm bài tập hỗ trợ AI...').props.value).toBe('');
    expect(screen.getByRole('button', { name: 'Tất cả' }).props.accessibilityState).toEqual({ selected: true });
    expect(mockedSearch).toHaveBeenCalledTimes(1);
  });

  it('AIHUB-10 (b) danh sách gốc không có bài hỗ trợ AI hiện EmptyState gốc và không hiện Xoá bộ lọc', async () => {
    mockedSearch.mockResolvedValue(page([TREADMILL_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Chưa có bài tập hỗ trợ AI', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Xoá bộ lọc' })).toBeNull();
  });

  it('AIHUB-11 (a) searchExercises lỗi mạng hiện ErrorState, bấm Thử lại gọi lại API và hiện danh sách', async () => {
    mockedSearch.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(page([SQUAT_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(mockedSearch).toHaveBeenCalledTimes(2);
  });

  it('AIHUB-11 (b) trên web hiện banner ai-hub-web-notice đúng nội dung', async () => {
    platformRestore = jest.replaceProperty(Platform, 'OS', 'web');
    mockedSearch.mockResolvedValue(page([SQUAT_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.getByTestId('ai-hub-web-notice')).toBeTruthy();
    expect(
      screen.getByText(
        'Camera AI realtime chỉ hỗ trợ trên ứng dụng điện thoại. Trên web bạn vẫn xem được hướng dẫn bài và dùng Phân tích video trong buổi tập.',
      ),
    ).toBeTruthy();
  });

  it('AIHUB-11 (c) trên native (ios và android) ẩn banner ai-hub-web-notice', async () => {
    mockedSearch.mockResolvedValue(page([SQUAT_SUMMARY]));

    await renderWithClient(<AiTrainerHubScreen />);
    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.queryByTestId('ai-hub-web-notice')).toBeNull();

    await cleanupClients();
    platformRestore = jest.replaceProperty(Platform, 'OS', 'android');

    await renderWithClient(<AiTrainerHubScreen />);
    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(screen.queryByTestId('ai-hub-web-notice')).toBeNull();
  });
});

describe('Tương thích ngược (spec fe-ai-trainer-hub §3, §5 AIHUB-12)', () => {
  function serializeTree(): string {
    const seen = new WeakSet<object>();
    const testJsonSymbol = Symbol.for('react.test.json');
    // Bỏ qua React element/context ($$typeof khác react.test.json) và Fiber nội bộ (stateNode)
    // gắn trong props của FlatList (như ListHeaderComponent._owner) để chỉ serialize cây host đã render.
    return JSON.stringify(screen.toJSON(), (_key: string, value: unknown) => {
      if (typeof value !== 'object' || value === null) {
        return value;
      }
      if ('stateNode' in value || ('$$typeof' in value && value.$$typeof !== testJsonSymbol) || seen.has(value)) {
        return undefined;
      }
      seen.add(value);
      return value;
    });
  }

  function expectInOrder(labels: readonly string[]): void {
    const renderedTree = serializeTree();
    let prevIndex = -1;
    for (const label of labels) {
      const index = renderedTree.indexOf(label);
      expect(index).toBeGreaterThan(-1);
      expect(index).toBeGreaterThan(prevIndex);
      prevIndex = index;
    }
  }

  beforeEach(() => {
    jest.clearAllMocks();
    fakeDateOnly(NOW);
    resetWorkoutState();
    mockedGetMe.mockResolvedValue(DEMO_ME);
    mockedListSessions.mockResolvedValue(page([]));
    mockedListSchedules.mockResolvedValue(WEEK_SCHEDULES);
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
    mockedListPlanTemplates.mockResolvedValue(page([T1, T2]));
    mockedListMuscleRecovery.mockResolvedValue(RECOVERY_DEMO);
    mockedSearch.mockResolvedValue(RESULT_PAGE_1);
    mockedListMuscleGroups.mockResolvedValue(MUSCLE_GROUPS);
    mockedListEquipment.mockResolvedValue(EMPTY_PAGE);
    mockedGetMedia.mockImplementation(mediaById);
  });

  afterEach(async () => {
    await cleanupClients();
    jest.useRealTimers();
  });

  it('AIHUB-12 (a) trang chủ giữ nguyên thứ tự các mục cũ, thẻ AI chỉ chen giữa thẻ buổi dở và Mục tiêu tuần', async () => {
    mockedListSessions.mockResolvedValue(page([toSummary(WS_CUR)]));
    await renderWithClient(<HomeScreen />);
    await waitForHomeLoaded();
    expect(await screen.findByText('Buổi tập đang dở', {}, WAIT)).toBeTruthy();

    expectInOrder([
      'Buổi tập đang dở',
      'AI Chỉnh tư thế',
      'Mục tiêu tuần',
      'Giáo án của tôi',
      'Giáo án mẫu',
      'Trạng thái phục hồi',
    ]);

    await fireEvent.press(screen.getByRole('button', { name: 'Tiếp tục' }));
    expect(jest.mocked(router.push).mock.calls).toEqual([['/workout/session/ws-cur']]);
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('AIHUB-12 (b) trang chủ thiếu workout:manage_own vẫn chỉ hiện EmptyState khoá cũ, thẻ AI không lọt ra ngoài cổng quyền', async () => {
    mockedGetMe.mockResolvedValue(meWithout('workout:manage_own'));
    await renderWithClient(<HomeScreen />);

    expect(await screen.findByText('Bạn không có quyền dùng tính năng tập luyện', {}, WAIT)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'AI Chỉnh tư thế' })).toBeNull();
    expect(screen.queryByText(AI_CARD_DESCRIPTION)).toBeNull();
    for (const title of ['Mục tiêu tuần', 'Giáo án của tôi', 'Giáo án mẫu', 'Trạng thái phục hồi']) {
      expect(screen.queryByText(title)).toBeNull();
    }

    await flushPromises();
    expect(mockedListSessions).not.toHaveBeenCalled();
    expect(mockedListSchedules).not.toHaveBeenCalled();
    expect(mockedListWorkoutPlans).not.toHaveBeenCalled();
    expect(mockedListPlanTemplates).not.toHaveBeenCalled();
    expect(mockedListMuscleRecovery).not.toHaveBeenCalled();
    expect(mockedSearch).not.toHaveBeenCalled();
  });

  it('AIHUB-12 (c) Khám phá giữ nguyên thứ tự tile quét → thẻ AI → ô tìm kiếm cũ và lượt gọi API cũ', async () => {
    mockedGetMe.mockResolvedValue(ME_DEMO);
    await renderWithClient(<ExploreScreen />);

    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(screen.getByPlaceholderText('Tìm bài tập, nhóm cơ, thiết bị...')).toBeTruthy();

    expectInOrder([
      'Quét thiết bị',
      'AI Chỉnh tư thế',
      'Tìm bài tập, nhóm cơ, thiết bị...',
    ]);

    expect(mockedSearch).toHaveBeenCalledTimes(1);
    expect(mockedSearch).toHaveBeenCalledWith({ limit: 20 });
    expect(mockedSearch).not.toHaveBeenCalledWith({ limit: 100 });
    expect(mockedGetMe).toHaveBeenCalledTimes(1);
  });

  it('AIHUB-12 (d) route /ai-trainer mới không thay thế route /ai-trainer/<slug> cũ', () => {
    expect(AiTrainerHubRoute).toBe(AiTrainerHubScreen);
    expect(AiTrainerSlugRoute).toBe(AiTrainerScreen);
    expect(AiTrainerScreen).not.toBe(AiTrainerHubScreen);
    expect(typeof AiTrainerLayout).toBe('function');
  });
});
