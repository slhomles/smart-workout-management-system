/**
 * Test đồng hồ giữ plank và nhánh lưu hiệp isometric (spec fe-ai-trainer-ux-v3 §2.5, §5: AIUX-09, AIUX-10).
 * Dữ liệu plank tổng hợp từ `plankC4Landmarks`, không dùng camera thật, không gọi mạng.
 */
import { fireEvent, screen } from '@testing-library/react-native';
import { Vibration } from 'react-native';

import { formatHoldDuration, formatHoldLabel } from '@/screens/ai-trainer/ai-format';
import { buildAiHoldSetRequest, buildPoseAnalysisRequest } from '@/screens/ai-trainer/requests';
import { summaryStats } from '@/screens/ai-trainer/summary-format';
import { DURATION_ERROR } from '@/screens/workout/set-logic';
import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';
import { useActiveWorkout } from '@/store/active-workout';
import type { CreatePoseAnalysisRequest, PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import type { ExerciseSetDetail, PlanExerciseTarget, WorkoutSession } from '@/types/workout';
import { POSE_RULES, type ExerciseRule, type Landmark } from '@/utils/pose';

import { makePoseAnalysis, NOBODY, SQ_DETAIL, WS } from '../test-utils/fe-ai-trainer-fixtures';
import { button, mockTrainerApi, pressStart, renderTrainer, sendFrame, WAIT } from '../test-utils/fe-ai-trainer-screen';
import { plankC4Landmarks } from '../test-utils/fe-pose-engine-v3-data';
import { apiError, cleanupClients, resetWorkoutState } from '../test-utils/fe-workout-fixtures';
import { PLANK } from '../test-utils/fe-workout-plan-data';
import { exerciseSet, sessionExercise } from '../test-utils/fe-workout-session-data';

jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/workout');
jest.mock('@/services/auth');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Camera native và MediaPipe không chạy trong jest: thay nguyên module (spec fe-ai-trainer §5, §6 ý 5).
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(30_000);

const FRAME_SIZE = 1000;
const SAVE_LABEL = 'Lưu hiệp';
const STOP_LABEL = 'Dừng';
const WEIGHT_LABEL = 'Mức tạ';
const PLANK_FREE_PARAMS = { slug: 'plank' };
const PLANK_SESSION_PARAMS = { slug: 'plank', session_id: 'ws-1', session_exercise_id: 'se-plank' };

const PLANK_RULE: ExerciseRule = POSE_RULES.exercises.plank!;

const PLANK_DETAIL: ExerciseDetail = {
  ...SQ_DETAIL,
  id: PLANK.id,
  slug: PLANK.slug,
  name: PLANK.name,
  name_en: 'Plank',
  mistakes: [
    {
      id: 11,
      code: 'PLANK_HIP_SAG',
      title: 'Võng hông',
      description: 'Hông bị võng xuống thấp hơn đường thẳng vai–cổ chân.',
      correction_cue: 'Siết bụng và mông, nâng nhẹ hông ngang vai.',
      at_risk_joint: 'spine',
      is_ai_detectable: true,
      display_order: 1,
    },
    {
      id: 12,
      code: 'PLANK_HIP_PIKE',
      title: 'Đẩy hông quá cao',
      description: 'Hông nhô cao tạo hình chữ V ngược.',
      correction_cue: 'Hạ hông về đường thẳng từ vai tới cổ chân.',
      at_risk_joint: null,
      is_ai_detectable: true,
      display_order: 2,
    },
  ],
};

const PLANK_SESSION: WorkoutSession = {
  ...WS,
  exercises: [
    sessionExercise({
      id: 'se-plank',
      exercise: PLANK,
      order_no: 1,
      sets: [],
    }),
  ],
};

const PLANK_TARGET: PlanExerciseTarget = {
  target_sets: 3,
  target_reps_min: null,
  target_reps_max: null,
  target_duration_seconds: 30,
  target_weight_kg: null,
  rest_seconds: 60,
};

const SAVED_PLANK_SET: ExerciseSetDetail = {
  ...exerciseSet({
    id: 301,
    set_no: 1,
    reps: null,
    weight_kg: null,
    duration_seconds: 12,
    source: 'ai_realtime',
    completed_at: '2026-11-29T03:05:00Z',
  }),
  rep_events: [],
};

const PLANK_LANDMARKS: Landmark[] = plankC4Landmarks().map(([x, y, z, visibility]) => ({ x, y, z, visibility }));

function plankFrame(tMs: number): PoseFrame {
  return { t_ms: tMs, landmarks: PLANK_LANDMARKS, width: FRAME_SIZE, height: FRAME_SIZE };
}

async function alignPlankToTracking(): Promise<void> {
  await pressStart();
  for (const t of [6000, 7000, 8000, 9000]) await sendFrame(plankFrame(t));
}

async function feedPlankSpan(startMs: number, endMs: number, stepMs = 100): Promise<void> {
  for (let t = startMs; t <= endMs; t += stepMs) {
    await sendFrame(plankFrame(t));
  }
}

async function feedInvisibleSpan(startMs: number, endMs: number, stepMs = 500): Promise<void> {
  for (let t = startMs; t <= endMs; t += stepMs) {
    await sendFrame(NOBODY(t));
  }
}

function mockPlankSession(): void {
  mockTrainerApi({
    params: PLANK_SESSION_PARAMS,
    detail: PLANK_DETAIL,
    session: PLANK_SESSION,
    rule: PLANK_RULE,
  });
  useActiveWorkout.setState({ sessionId: 'ws-1', targets: { 'se-plank': PLANK_TARGET } });
}

const mockedCreateAiSet = jest.mocked(createAiSet);
const mockedCreateAnalysis = jest.mocked(createPoseAnalysis);
let vibrate: jest.SpyInstance;

function analysisCallBody(call = 0): CreatePoseAnalysisRequest {
  const body = mockedCreateAnalysis.mock.calls[call]?.[0];
  if (body === undefined) throw new Error(`createPoseAnalysis chưa được gọi lần ${call + 1}`);
  return body;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockTrainerApi({
    params: PLANK_FREE_PARAMS,
    detail: PLANK_DETAIL,
    session: PLANK_SESSION,
    rule: PLANK_RULE,
  });
  mockedCreateAnalysis.mockResolvedValue(
    makePoseAnalysis({ set_id: SAVED_PLANK_SET.id, exercise_id: PLANK.id, detected_rep_count: null }),
  );
  vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
});

afterEach(async () => {
  vibrate.mockRestore();
  await cleanupClients();
});

describe('AIUX-09: Đồng hồ giữ plank (spec fe-ai-trainer-ux-v3 §2.5)', () => {
  it('AIUX-09 định dạng m:ss và nhãn "Giữ m:ss" lấy sàn giây theo t_ms', () => {
    expect(formatHoldDuration(0)).toBe('0:00');
    expect(formatHoldDuration(500)).toBe('0:00');
    expect(formatHoldDuration(999)).toBe('0:00');
    expect(formatHoldDuration(12_000)).toBe('0:12');
    expect(formatHoldDuration(12_950)).toBe('0:12');
    expect(formatHoldDuration(65_000)).toBe('1:05');
    expect(formatHoldLabel(12_000)).toBe('Giữ 0:12');
    expect(formatHoldLabel(65_000)).toBe('Giữ 1:05');
  });

  it('AIUX-09 hiện "Giữ 0:12" theo t_ms khi giữ plank; không thấy người thì đồng hồ dừng; tổng kết hiện thời gian giữ', async () => {
    await renderTrainer();
    await alignPlankToTracking();

    // Khi vừa vào tracking: hiện đồng hồ giữ, không hiện bộ đếm rep.
    expect(screen.getByText('Giữ 0:00')).toBeTruthy();
    expect(screen.queryByText('rep')).toBeNull();
    expect(screen.queryByText('0')).toBeNull();

    // Giữ đều 12 giây (t = 9000 → 21000, mỗi khung cách 100 ms).
    await feedPlankSpan(9100, 21000, 100);
    expect(screen.getByText('Giữ 0:12')).toBeTruthy();
    expect(screen.getByLabelText('Thời gian giữ 0:12')).toBeTruthy();

    // Đoạn không thấy người kéo dài 3 giây (21500 → 24500): đồng hồ dừng ở 0:12.
    await feedInvisibleSpan(21500, 24500, 500);
    expect(screen.getByText('Giữ 0:12')).toBeTruthy();

    // Thấy người lại tại t = 25000: không cộng khoảng hở 3,5 giây vừa rồi, đồng hồ vẫn 0:12.
    await sendFrame(plankFrame(25000));
    expect(screen.getByText('Giữ 0:12')).toBeTruthy();

    // Giữ thêm đúng 1 giây (25100 → 26000) thì mới sang 0:13.
    await feedPlankSpan(25100, 26000, 100);
    expect(screen.getByText('Giữ 0:13')).toBeTruthy();

    // Bấm Dừng: màn tổng kết hiện thời gian giữ và % đúng form, không báo "Chưa đếm được rep nào".
    await fireEvent.press(button(STOP_LABEL));
    expect(screen.getByText('Giữ 0:13')).toBeTruthy();
    expect(screen.getByText('100 % đúng form')).toBeTruthy();
    expect(screen.queryByText('Chưa đếm được rep nào, hiệp không được lưu')).toBeNull();
  });
});

describe('AIUX-10: Lưu hiệp plank isometric (spec fe-ai-trainer-ux-v3 §2.5)', () => {
  it('AIUX-10 hàm dựng request: hiệp plank có duration_seconds và rep_events rỗng; phân tích gửi detected_rep_count null', () => {
    const setBody = buildAiHoldSetRequest(12);
    expect(setBody).toEqual({
      set_type: 'working',
      source: 'ai_realtime',
      duration_seconds: 12,
      rep_events: [],
    });
    expect(Object.keys(setBody)).not.toContain('weight_kg');
    expect(Object.keys(setBody)).not.toContain('reps');

    const result: PoseSessionResult = {
      rep_count: 0,
      rep_events: [],
      tempo: null,
      evaluated_frames: 120,
      violating_frames: 0,
      correct_form_pct: 100,
      issues: [],
      stopped_at_ms: Date.UTC(2026, 10, 29, 3, 5, 0),
    };
    const analysis = buildPoseAnalysisRequest({
      set_id: 301,
      result,
      mistakes: PLANK_DETAIL.mistakes,
      analyzed_at: '2026-11-29T03:05:00.000Z',
      isIsometric: true,
    });
    expect(analysis.detected_rep_count).toBeNull();
    expect(analysis.correct_form_pct).toBe(100);

    // Thống kê tổng kết cho isometric hiện thời gian giữ thay cho số rep.
    expect(summaryStats(result, 12_000).map((s) => `${s.prefix}${s.value}${s.suffix}`)).toEqual([
      'Giữ 0:12',
      '100 % đúng form',
    ]);
  });

  it('AIUX-10 giữ 12 giây rồi lưu: ẩn ô mức tạ, createAiSet đúng body duration_seconds 12, phân tích detected_rep_count null', async () => {
    mockPlankSession();
    mockedCreateAiSet.mockResolvedValue(SAVED_PLANK_SET);
    await renderTrainer();
    await alignPlankToTracking();
    await feedPlankSpan(9100, 21000, 100);

    await fireEvent.press(button(STOP_LABEL));
    expect(screen.getByText('Giữ 0:12')).toBeTruthy();
    expect(screen.queryByLabelText(WEIGHT_LABEL)).toBeNull();

    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText('Đã lưu hiệp 1', {}, WAIT)).toBeTruthy();

    expect(mockedCreateAiSet).toHaveBeenCalledTimes(1);
    expect(mockedCreateAiSet).toHaveBeenCalledWith('ws-1', 'se-plank', {
      set_type: 'working',
      source: 'ai_realtime',
      duration_seconds: 12,
      rep_events: [],
    });
    const sentSet = mockedCreateAiSet.mock.calls[0]?.[2];
    expect(sentSet).toEqual({
      set_type: 'working',
      source: 'ai_realtime',
      duration_seconds: 12,
      rep_events: [],
    });
    expect(Object.keys(sentSet ?? {})).not.toContain('weight_kg');
    expect(Object.keys(sentSet ?? {})).not.toContain('reps');

    expect(mockedCreateAnalysis).toHaveBeenCalledTimes(1);
    expect(mockedCreateAnalysis.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockedCreateAiSet.mock.invocationCallOrder[0]!,
    );
    const analysis = analysisCallBody();
    expect(analysis).toMatchObject({
      set_id: SAVED_PLANK_SET.id,
      model_name: 'mediapipe_blazepose',
      correct_form_pct: 100,
      detected_rep_count: null,
    });
    expect(useActiveWorkout.getState().restEndsAt).not.toBeNull();
  });

  it('AIUX-10 giữ 0,5 giây rồi lưu: báo lỗi tiếng Việt và KHÔNG gọi createAiSet hay createPoseAnalysis', async () => {
    mockPlankSession();
    mockedCreateAiSet.mockResolvedValue(SAVED_PLANK_SET);
    await renderTrainer();
    await alignPlankToTracking();
    // Giữ đúng 500 ms (9000 → 9500).
    await feedPlankSpan(9100, 9500, 100);

    await fireEvent.press(button(STOP_LABEL));
    expect(screen.getByText('Giữ 0:00')).toBeTruthy();
    expect(screen.queryByLabelText(WEIGHT_LABEL)).toBeNull();

    await fireEvent.press(button(SAVE_LABEL));
    expect(screen.getByText(DURATION_ERROR)).toBeTruthy();
    expect(mockedCreateAiSet).not.toHaveBeenCalled();
    expect(mockedCreateAnalysis).not.toHaveBeenCalled();
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();
  });

  it('AIUX-10 lỗi bước 3 khi lưu plank: Thử lại chỉ gửi lại phân tích với detected_rep_count null', async () => {
    mockPlankSession();
    mockedCreateAiSet.mockResolvedValue(SAVED_PLANK_SET);
    mockedCreateAnalysis.mockReset();
    mockedCreateAnalysis
      .mockRejectedValueOnce(apiError(500, 'internal_error', 'Lỗi máy chủ'))
      .mockResolvedValueOnce(makePoseAnalysis({ set_id: SAVED_PLANK_SET.id, detected_rep_count: null }));

    await renderTrainer();
    await alignPlankToTracking();
    await feedPlankSpan(9100, 21000, 100);
    await fireEvent.press(button(STOP_LABEL));

    await fireEvent.press(button(SAVE_LABEL));
    expect(await screen.findByText('Đã lưu hiệp nhưng chưa lưu được phân tích tư thế', {}, WAIT)).toBeTruthy();
    expect(mockedCreateAiSet).toHaveBeenCalledTimes(1);

    await fireEvent.press(button('Thử lại'));
    expect(await screen.findByText('Đã lưu hiệp 1', {}, WAIT)).toBeTruthy();
    expect(mockedCreateAnalysis).toHaveBeenCalledTimes(2);
    expect(mockedCreateAiSet).toHaveBeenCalledTimes(1);
    expect(analysisCallBody(1).detected_rep_count).toBeNull();
    expect(analysisCallBody(1)).toEqual(analysisCallBody(0));
  });
});
