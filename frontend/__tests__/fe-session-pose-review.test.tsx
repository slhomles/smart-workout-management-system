import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useLocalSearchParams } from 'expo-router';

import { poseReview } from '@/screens/workout/pose-review';
import SessionDetailScreen from '@/screens/workout/SessionDetailScreen';
import { listPoseAnalyses } from '@/services/ai-trainer';
import { getMe } from '@/services/auth';
import { getExercise } from '@/services/exercise-wiki';
import { getSession } from '@/services/workout';
import type { PoseAnalysis, PostureIssue } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import type { WorkoutSession } from '@/types/workout';

import { SQ_DETAIL } from '../test-utils/fe-ai-trainer-fixtures';
import {
  BENCH,
  cleanupClients,
  DEMO_ME,
  exerciseSet,
  meWithout,
  networkError,
  page,
  renderWithClient,
  resetWorkoutState,
  sessionExercise,
  WS_DONE,
} from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedParams = jest.mocked(useLocalSearchParams);
const mockedGetSession = jest.mocked(getSession);
const mockedListPose = jest.mocked(listPoseAnalyses);
const mockedGetExercise = jest.mocked(getExercise);
const WAIT = { timeout: 5000 };

function mistake(id: number, title: string, cue: string): ExerciseMistake {
  return {
    id,
    code: `M_${id}`,
    title,
    description: null,
    correction_cue: cue,
    at_risk_joint: null,
    is_ai_detectable: true,
    display_order: id,
  };
}

const MISTAKES = [mistake(7, 'Võng hông', 'Siết bụng'), mistake(8, 'Biên độ ngắn', '')];

function issue(id: number, mistakeId: number, repNo: number | null): PostureIssue {
  return { id, mistake_id: mistakeId, rep_no: repNo, offset_ms: id * 1000, frame_index: null, severity: 'warning', measured_angle_deg: null };
}

// Spec SPR-01: mistake 7 ở rep 1–4; mistake 8 ở rep 2, 3 và một lần không gắn rep.
const ISSUES = [
  issue(1, 7, 1),
  issue(2, 7, 2),
  issue(3, 8, 2),
  issue(4, 7, 3),
  issue(5, 8, 3),
  issue(6, 7, 4),
  issue(7, 8, null),
];

function analysis(input: Partial<PoseAnalysis> = {}): PoseAnalysis {
  return {
    id: 'pa-1',
    set_id: 501,
    session_id: 'ws-ai',
    exercise_id: BENCH.id,
    exercise_name: BENCH.name,
    mode: 'realtime_edge',
    model_name: 'mediapipe_blazepose',
    model_version: '0.10.14',
    overall_score: null,
    correct_form_pct: 64.3,
    detected_rep_count: 6,
    feedback_summary: null,
    keypoints_media_id: null,
    video_job_status: null,
    result_video_media_id: null,
    issue_count: ISSUES.length,
    critical_issue_count: 0,
    analyzed_at: '2026-12-20T15:09:00Z',
    created_at: '2026-12-20T15:09:00Z',
    issues: ISSUES,
    ...input,
  };
}

const AI_SETS = [
  exerciseSet({ id: 501, set_no: 1, reps: 6, source: 'ai_realtime' }),
  exerciseSet({ id: 502, set_no: 2, reps: 8, weight_kg: 60 }),
];
const WS_AI: WorkoutSession = {
  ...WS_DONE,
  id: 'ws-ai',
  name: 'Tập với AI',
  exercises: [sessionExercise({ id: 'se-ai', exercise: BENCH, order_no: 1, sets: AI_SETS })],
};

const SUMMARY = 'Đúng form 64,3 % • 2/6 rep đạt • 7 lỗi';

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedParams.mockReturnValue({ id: 'ws-ai' });
  mockedGetSession.mockReset().mockResolvedValue(WS_AI);
  mockedListPose.mockReset().mockResolvedValue(page([analysis()]));
  mockedGetExercise.mockReset().mockResolvedValue({ ...SQ_DETAIL, id: BENCH.id, slug: BENCH.slug, mistakes: MISTAKES });
});

afterEach(async () => {
  await cleanupClients();
});

describe('poseReview (spec §2.2)', () => {
  it('SPR-01 gán lỗi theo rep, đếm rep đạt, gộp lỗi theo mistake_id', () => {
    const review = poseReview(analysis(), 6, MISTAKES);
    expect(review.repRows.map((row) => row.label)).toEqual([
      'Rep 1: có lỗi',
      'Rep 2: có lỗi',
      'Rep 3: có lỗi',
      'Rep 4: có lỗi',
      'Rep 5: đạt',
      'Rep 6: đạt',
    ]);
    expect(review.okRepCount).toBe(2);
    expect(review.repCount).toBe(6);
    expect(review.tallies).toEqual([
      { code: 'M_7', title: 'Võng hông', count: 4, correctionCue: 'Siết bụng' },
      { code: 'M_8', title: 'Biên độ ngắn', count: 3, correctionCue: null },
    ]);
  });

  it('SPR-02 lấy số rep của hiệp khi AI không đếm; bài giữ không có rows; lỗi không rõ tên', () => {
    const fromSet = poseReview(analysis({ detected_rep_count: null, issues: [] }), 8, MISTAKES);
    expect(fromSet.repCount).toBe(8);
    expect(fromSet.okRepCount).toBe(8);
    expect(fromSet.tallies).toEqual([]);
    const hold = poseReview(analysis({ detected_rep_count: null, issues: [issue(1, 9, null)] }), null, []);
    expect(hold.repCount).toBeNull();
    expect(hold.okRepCount).toBeNull();
    expect(hold.repRows).toEqual([]);
    expect(hold.tallies).toEqual([{ code: 'mistake-9', title: 'Lỗi tư thế', count: 1, correctionCue: null }]);
  });
});

describe('Chi tiết buổi tập: phân tích tư thế (spec §2.1)', () => {
  it('SPR-03 hiệp AI hiện tóm tắt; mở chi tiết thấy form từng rep và lỗi kèm cách sửa', async () => {
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText(SUMMARY, {}, WAIT)).toBeTruthy();
    expect(mockedListPose).toHaveBeenCalledTimes(1);
    expect(mockedListPose).toHaveBeenCalledWith({ set_id: 501, limit: 1 });
    await waitFor(() => expect(mockedGetExercise).toHaveBeenCalledWith(BENCH.slug), WAIT);
    expect(mockedGetExercise).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Hiệp 2: 8 × 60 kg')).toBeTruthy();
    expect(screen.queryByText('Rep 1: có lỗi')).toBeNull();

    fireEvent.press(screen.getByRole('button', { name: 'Xem chi tiết' }));
    expect(await screen.findByText('Rep 1: có lỗi', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Rep 5: đạt')).toBeTruthy();
    expect(await screen.findByText('Võng hông • 4 lần', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Cách sửa: Siết bụng')).toBeTruthy();
    expect(screen.getByText('Biên độ ngắn • 3 lần')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ẩn chi tiết' }).props.accessibilityState).toEqual({ expanded: true });
  });

  it('SPR-04 chưa có phân tích; lỗi mạng rồi "Thử lại"', async () => {
    mockedListPose.mockResolvedValue(page([]));
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Hiệp này chưa có phân tích tư thế', {}, WAIT)).toBeTruthy();
    await cleanupClients();

    mockedListPose.mockReset().mockRejectedValueOnce(networkError()).mockResolvedValue(page([analysis()]));
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Không tải được phân tích tư thế', {}, WAIT)).toBeTruthy();
    fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText(SUMMARY, {}, WAIT)).toBeTruthy();
    expect(mockedListPose).toHaveBeenCalledTimes(2);
  });

  it('SPR-05 thiếu ai:use hoặc chỉ có hiệp thủ công: không gọi API phân tích', async () => {
    mockedGetMe.mockResolvedValue(meWithout('ai:use'));
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Hiệp 1: 6 rep', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(/phân tích tư thế/)).toBeNull();
    await cleanupClients();

    mockedGetMe.mockResolvedValue(DEMO_ME);
    const manualSets = [exerciseSet({ id: 502, set_no: 1, reps: 8, weight_kg: 60 })];
    mockedGetSession.mockResolvedValue({
      ...WS_AI,
      exercises: [sessionExercise({ id: 'se-ai', exercise: BENCH, order_no: 1, sets: manualSets })],
    });
    await renderWithClient(<SessionDetailScreen />);
    expect(await screen.findByText('Hiệp 1: 8 × 60 kg', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(/phân tích tư thế/)).toBeNull();
    expect(mockedListPose).not.toHaveBeenCalled();
    expect(mockedGetExercise).not.toHaveBeenCalled();
  });
});
