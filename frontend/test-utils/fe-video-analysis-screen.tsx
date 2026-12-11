/**
 * Helper dựng sẵn cho test màn `VideoAnalysisScreen` (spec fe-video-analysis §5 FEVA-07 → FEVA-15).
 * Tách khỏi `fe-video-analysis-fixtures.tsx` để test hàm thuần không phải nạp màn hình và `expo-router`.
 * File test PHẢI tự `jest.mock('@/services/auth')`, `jest.mock('@/services/video-jobs')` và mock `expo-router`;
 * helper dùng lại các mock đó qua `jest.mocked`. Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test.
 */
import { useLocalSearchParams } from 'expo-router';

import VideoAnalysisScreen from '@/screens/workout/video/VideoAnalysisScreen';
import { getMe } from '@/services/auth';
import { getVideoJobDetail, listVideoJobs } from '@/services/video-jobs';
import type { Me } from '@/types/auth';
import type { Page } from '@/types/page';
import type { VideoJob, VideoJobDetail } from '@/types/video-jobs';

import { JOB_DONE, JOB_DONE_DETAIL, ME_AI, PAGE, SCREEN_PARAMS } from './fe-video-analysis-fixtures';
import { renderWithClient, type WorkoutRender } from './fe-workout-fixtures';

export const WAIT = { timeout: 5000 };

type VideoApi = {
  me?: Me;
  /** Trang trả về cho mọi lần gọi `listVideoJobs`; test tự đặt `…Once` khi cần nhiều kết quả khác nhau. */
  page?: Page<VideoJob>;
  detail?: VideoJobDetail;
  params?: Record<string, string | string[]>;
};

/**
 * Xoá hàng đợi `…Once` của test trước (`clearAllMocks` không xoá) rồi đặt mặc định: params chuẩn,
 * `getMe → ME_AI`, `listVideoJobs → PAGE([JOB_DONE])`, `getVideoJobDetail → JOB_DONE_DETAIL`.
 */
export function mockVideoApi({
  me = ME_AI,
  page = PAGE([JOB_DONE]),
  detail = JOB_DONE_DETAIL,
  params = SCREEN_PARAMS,
}: VideoApi = {}): void {
  jest.mocked(useLocalSearchParams).mockReturnValue(params);
  jest.mocked(getMe).mockReset().mockResolvedValue(me);
  jest.mocked(listVideoJobs).mockReset().mockResolvedValue(page);
  jest.mocked(getVideoJobDetail).mockReset().mockResolvedValue(detail);
}

export function renderVideoScreen(): Promise<WorkoutRender> {
  return renderWithClient(<VideoAnalysisScreen />);
}
