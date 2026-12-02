import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';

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
  mediaById,
  MUSCLE_GROUPS,
  RESULT_PAGE_1,
} from '../test-utils/exercise-wiki-fixtures';
import { EMPTY_PAGE, ME_DEMO, ME_NOAI } from '../test-utils/fe-scan-fixtures';
import {
  cleanupClients,
  DEMO_ME,
  fakeDateOnly,
  meWithout,
  NOW,
  page,
  PLAN_PPL,
  RECOVERY_DEMO,
  renderWithClient,
  resetWorkoutState,
  T1,
  T2,
  WEEK_SCHEDULES,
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
