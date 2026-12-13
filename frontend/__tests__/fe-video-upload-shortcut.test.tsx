/**
 * Kiểm thử phím tắt "Phân tích video đã quay" (`/video-analysis`), thẻ trên Trang chủ (`VideoAnalysisEntryCard`),
 * khối tải video (`VideoUploadPanel`) và nút xem video khung xương (`VideoResultPreview`).
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { Linking } from 'react-native';

import VideoAnalysisRoute from '@/app/video-analysis/index';
import QuickVideoAnalysisScreen from '@/screens/workout/video/QuickVideoAnalysisScreen';
import { VideoAnalysisEntryCard } from '@/screens/workout/video/VideoAnalysisEntryCard';
import { VideoResultPreview } from '@/screens/workout/video/VideoResultPreview';
import { getMe } from '@/services/auth';
import { searchExercises } from '@/services/exercise-wiki';
import { getVideoMedia, listVideoJobs, uploadVideoJob } from '@/services/video-jobs';

import { exerciseSummary } from '../test-utils/exercise-wiki-fixtures';
import {
  cleanupClients,
  JOB_DONE,
  JOB_QUEUED,
  ME_AI,
  ME_NO_AI,
  PAGE,
  renderWithClient,
} from '../test-utils/fe-video-analysis-fixtures';
import { flushPromises, meWithout, resetWorkoutState } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/video-jobs');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));

jest.setTimeout(20_000);

const WAIT = { timeout: 5000 };
const mockedGetMe = jest.mocked(getMe);
const mockedSearchExercises = jest.mocked(searchExercises);
const mockedListVideoJobs = jest.mocked(listVideoJobs);
const mockedUploadVideoJob = jest.mocked(uploadVideoJob);
const mockedGetVideoMedia = jest.mocked(getVideoMedia);
const mockedPicker = jest.mocked(ImagePicker);

const SQUAT_EXERCISE = {
  ...exerciseSummary({
    id: 10,
    slug: 'barbell-back-squat',
    name: 'Squat với tạ đòn',
    difficulty_code: 'intermediate',
    difficulty_name: 'Trung bình',
    difficulty_rank: 2,
  }),
  name_en: 'Barbell Back Squat',
};

const PUSHUP_EXERCISE = {
  ...exerciseSummary({
    id: 11,
    slug: 'push-up',
    name: 'Hít đất cơ bản',
    difficulty_code: 'beginner',
    difficulty_name: 'Người bắt đầu',
    difficulty_rank: 1,
  }),
  name_en: 'Push-up',
};

type PickResult = Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>;
type CamPermission = Awaited<ReturnType<typeof ImagePicker.requestCameraPermissionsAsync>>;

function pickedAsset(asset: object): PickResult {
  return { canceled: false, assets: [asset] } as unknown as PickResult;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(ME_AI);
  mockedSearchExercises.mockResolvedValue({
    data: [SQUAT_EXERCISE, PUSHUP_EXERCISE],
    pagination: { next_cursor: null, has_more: false },
  });
  mockedListVideoJobs.mockResolvedValue(PAGE([JOB_DONE]));
  mockedUploadVideoJob.mockResolvedValue(JOB_QUEUED);
});

afterEach(cleanupClients);

describe('VideoAnalysisEntryCard: phím tắt trên Trang chủ', () => {
  it('ẩn khi thiếu quyền ai:use hoặc exercise:read', async () => {
    await renderWithClient(<VideoAnalysisEntryCard me={ME_NO_AI} />);
    expect(screen.queryByTestId('video-analysis-entry-card')).toBeNull();
    await cleanupClients();

    await renderWithClient(<VideoAnalysisEntryCard me={meWithout('exercise:read', ME_AI)} />);
    expect(screen.queryByTestId('video-analysis-entry-card')).toBeNull();
  });

  it('hiện khi đủ quyền và bấm điều hướng sang /video-analysis', async () => {
    await renderWithClient(<VideoAnalysisEntryCard me={ME_AI} />);
    const card = screen.getByTestId('video-analysis-entry-card');
    expect(screen.getByText('Phân tích video đã quay')).toBeTruthy();

    await fireEvent.press(card);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/video-analysis');
  });

  it('route /video-analysis/index re-export đúng QuickVideoAnalysisScreen', () => {
    expect(VideoAnalysisRoute).toBe(QuickVideoAnalysisScreen);
  });
});

describe('QuickVideoAnalysisScreen: chọn bài tập, chọn video, tải lên và xem lịch sử', () => {
  it('thiếu quyền ai:use: hiện thông điệp chặn và không gọi API video', async () => {
    mockedGetMe.mockResolvedValue(ME_NO_AI);
    await renderWithClient(<QuickVideoAnalysisScreen />);

    expect(await screen.findByText('Bạn không có quyền dùng tính năng phân tích video', {}, WAIT)).toBeTruthy();
    await flushPromises();
    expect(mockedListVideoJobs).not.toHaveBeenCalled();
  });

  it('luồng đủ: chọn bài tập, chọn video từ máy, gửi phân tích và hiện thông báo hàng đợi', async () => {
    mockedPicker.launchImageLibraryAsync.mockResolvedValueOnce(
      pickedAsset({
        uri: 'file:///tmp/squat.mp4',
        fileName: 'squat.mp4',
        mimeType: 'video/mp4',
        fileSize: 12 * 1024 * 1024,
      }),
    );

    await renderWithClient(<QuickVideoAnalysisScreen />);

    // Hiện lịch sử sẵn có kèm tên bài tập và chip bài tập AI.
    expect(await screen.findByText('Đã phân tích xong', {}, WAIT)).toBeTruthy();
    const squatChip = await screen.findByRole('button', { name: 'Squat với tạ đòn' }, WAIT);
    await fireEvent.press(squatChip);
    expect(screen.getByText(/Bài tập đã chọn: Squat với tạ đòn/)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn video từ máy' }));
    expect(await screen.findByText('squat.mp4', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('12.0 MB')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Gửi AI phân tích' }));

    await waitFor(() => expect(mockedUploadVideoJob).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedUploadVideoJob).toHaveBeenCalledWith({
      setId: undefined,
      exerciseId: 10,
      file: {
        uri: 'file:///tmp/squat.mp4',
        name: 'squat.mp4',
        type: 'video/mp4',
        fileSize: 12 * 1024 * 1024,
        duration: undefined,
      },
    });
    expect(
      await screen.findByText('Đã gửi video vào hàng đợi AI YOLOv8-Pose. Kết quả sẽ tự cập nhật bên dưới.', {}, WAIT),
    ).toBeTruthy();
  });

  it('báo lỗi tức thì khi video vượt 100 MB hoặc bị từ chối quyền camera', async () => {
    mockedPicker.launchImageLibraryAsync.mockResolvedValueOnce(
      pickedAsset({
        uri: 'file:///tmp/huge.mp4',
        fileName: 'huge.mp4',
        mimeType: 'video/mp4',
        fileSize: 101 * 1024 * 1024,
      }),
    );
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValueOnce({ granted: false } as CamPermission);

    await renderWithClient(<QuickVideoAnalysisScreen />);
    await screen.findByRole('button', { name: 'Squat với tạ đòn' }, WAIT);

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn video từ máy' }));
    expect(
      await screen.findByText('Video vượt quá giới hạn tối đa 100 MB. Hãy chọn đoạn ngắn hơn.', {}, WAIT),
    ).toBeTruthy();
    expect(mockedUploadVideoJob).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Quay video mới' }));
    expect(await screen.findByText('Cần quyền truy cập camera để quay video tập luyện.', {}, WAIT)).toBeTruthy();
  });
});

describe('VideoResultPreview: xem video khung xương theo yêu cầu', () => {
  it('mở presigned URL trên native khi người dùng bấm nút xem', async () => {
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce();
    mockedGetVideoMedia.mockResolvedValueOnce({
      id: 'media-1',
      url: 'https://storage.example/result.mp4',
      mime_type: 'video/mp4',
    });

    await renderWithClient(<VideoResultPreview mediaId="media-1" />);
    expect(mockedGetVideoMedia).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Xem video khung xương' }));
    await waitFor(() => expect(openSpy).toHaveBeenCalledWith('https://storage.example/result.mp4'), WAIT);
    openSpy.mockRestore();
  });
});
