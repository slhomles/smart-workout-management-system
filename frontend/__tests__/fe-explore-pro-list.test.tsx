import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet } from 'react-native';

import {
  ExerciseResultItem,
  formatExerciseCategory,
  RESULT_THUMB_SIZE,
} from '@/screens/exercise-wiki/ExerciseResultItem';
import { RecentExercisesSection } from '@/screens/exercise-wiki/RecentExercisesSection';
import { getMedia } from '@/services/exercise-wiki';
import { MAX_RECENT_EXERCISES, useRecentExercises } from '@/store/recent-exercises';
import {
  cleanupClients,
  exerciseSummary,
  LAT_PULLDOWN_SUMMARY,
  LOCAL_T,
  mediaById,
  renderWithClient,
  T,
} from '../test-utils/exercise-wiki-fixtures';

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
