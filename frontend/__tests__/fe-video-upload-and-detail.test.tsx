import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';

import ExerciseVideoScreen from '@/screens/ai-trainer/ExerciseVideoScreen';
import { IntroView, UPLOAD_VIDEO_LABEL } from '@/screens/ai-trainer/IntroView';
import { getMe } from '@/services/auth';
import { getExercise, getMedia } from '@/services/exercise-wiki';
import { createVideoJob, getVideoJobDetail, listVideoJobs, uploadVideoMedia } from '@/services/video-jobs';
import type { ExerciseDetail } from '@/types/exercise-wiki';

import {
  cleanupClients,
  JOB_DONE,
  JOB_DONE_DETAIL,
  JOB_QUEUED,
  ME_AI,
  PAGE,
  renderWithClient,
} from '../test-utils/fe-video-analysis-fixtures';
import { mockVideoApi, renderVideoScreen, WAIT } from '../test-utils/fe-video-analysis-screen';
import { resetWorkoutState } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/video-jobs');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/ai-trainer', () => ({
  listPoseAnalyses: jest.fn().mockResolvedValue({ data: [], pagination: { next_cursor: null, has_more: false } }),
}));
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));

jest.setTimeout(20_000);

const SQUAT_DETAIL: ExerciseDetail = {
  id: 10,
  slug: 'barbell-back-squat',
  name: 'Squat với tạ đòn',
  name_en: 'Barbell Back Squat',
  description: null,
  category: 'strength',
  mechanic: 'compound',
  force_type: 'push',
  is_unilateral: false,
  met_value: 6,
  difficulty: { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  supports_ai_tracking: true,
  muscles: [],
  equipment: [],
  instructions: [],
  mistakes: [],
  media: [],
};

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockVideoApi();
  jest.mocked(getMedia).mockResolvedValue({
    id: 'f8b3d0e2-4a59-4c6f-8d17-2e3f4a5b6c7d',
    mime_type: 'video/mp4',
    size_bytes: 1024,
    width_px: 1280,
    height_px: 720,
    duration_ms: 10000,
    url: 'https://s3.test/result.mp4',
    url_expires_at: '2026-11-26T03:35:00Z',
    created_at: '2026-11-26T03:21:00Z',
  });
});

afterEach(cleanupClients);

describe('VideoAnalysisScreen: upload video và hiển thị chi tiết Tempo + Lỗi tư thế + Video', () => {
  it('chọn video MP4 và gửi AI phân tích cho hiệp hiện tại', async () => {
    mockVideoApi({ page: PAGE([]) });
    jest.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [
        {
          uri: 'file:///tmp/squat.mp4',
          fileName: 'squat.mp4',
          mimeType: 'video/mp4',
          fileSize: 2 * 1024 * 1024,
          width: 1280,
          height: 720,
        },
      ],
    } as never);
    jest.mocked(uploadVideoMedia).mockResolvedValue({
      id: '11111111-1111-4111-8111-111111111111',
      mime_type: 'video/mp4',
      size_bytes: 2 * 1024 * 1024,
      width_px: null,
      height_px: null,
      duration_ms: null,
      url: '/api/v1/media/11111111-1111-4111-8111-111111111111/content',
      url_expires_at: null,
      created_at: '2026-11-26T03:20:00Z',
    });
    jest.mocked(createVideoJob).mockResolvedValue(JOB_QUEUED);

    await renderVideoScreen();
    await fireEvent.press(await screen.findByRole('button', { name: 'Chọn video quay sẵn' }, WAIT));

    expect(await screen.findByText('squat.mp4', {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Gửi AI phân tích' }));

    await waitFor(() => expect(createVideoJob).toHaveBeenCalledTimes(1), WAIT);
    expect(createVideoJob).toHaveBeenCalledWith({
      set_id: 1024,
      source_video_media_id: '11111111-1111-4111-8111-111111111111',
    });
    expect(await screen.findByText(/Đã gửi video thành công/, {}, WAIT)).toBeTruthy();
  });

  it('hiển thị đầy đủ video khung xương, bảng Tempo từng rep và lỗi tư thế cho job completed mới nhất', async () => {
    mockVideoApi({ page: PAGE([JOB_DONE]), detail: JOB_DONE_DETAIL });

    await renderVideoScreen();

    expect(await screen.findByTestId('video-result-player', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('Tempo & từng rep', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('2,1 – 0,2 – 1 – 0,3s')).toBeTruthy();
    expect(screen.getByText('50%')).toBeTruthy();
    expect(screen.getByText('Cong lưng dưới khi xuống sâu')).toBeTruthy();
    expect(screen.getByText('00:05 • Rep 2 • Góc 35,5°')).toBeTruthy();
    expect(getVideoJobDetail).toHaveBeenCalledWith(JOB_DONE.id);
  });
});

describe('AI Chỉnh tư thế: lối vào tải video quay sẵn độc lập', () => {
  it('IntroView có nút điều hướng sang /ai-trainer/video/{slug}', async () => {
    await renderWithClient(<IntroView detail={SQUAT_DETAIL} target={null} onStart={jest.fn()} />);
    await fireEvent.press(screen.getByRole('button', { name: UPLOAD_VIDEO_LABEL }));
    expect(router.push).toHaveBeenCalledWith('/ai-trainer/video/barbell-back-squat');
  });

  it('ExerciseVideoScreen tải danh sách job theo exercise_id và gửi job độc lập', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ slug: 'barbell-back-squat' });
    jest.mocked(getMe).mockResolvedValue(ME_AI);
    jest.mocked(getExercise).mockResolvedValue(SQUAT_DETAIL);
    jest.mocked(listVideoJobs).mockResolvedValue(PAGE([]));

    await renderWithClient(<ExerciseVideoScreen />);

    expect(await screen.findByText('Squat với tạ đòn', {}, WAIT)).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Chọn video quay sẵn' }, WAIT)).toBeTruthy();
    expect(listVideoJobs).toHaveBeenCalledWith({ exercise_id: 10, limit: 20 });
  });
});
