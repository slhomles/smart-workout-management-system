import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Vibration } from 'react-native';

import { createAiSet, createPoseAnalysis } from '@/services/ai-trainer';
import { useActiveWorkout } from '@/store/active-workout';
import type { CreateAiSetRequest, CreatePoseAnalysisRequest } from '@/types/ai-trainer';
import type { ExerciseSetDetail } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { kgToLb } from '@/utils/units';

import { makePoseAnalysis, ME_AI, SAVED_SET, SEQ_REP_EVENTS } from '../test-utils/fe-ai-trainer-fixtures';
import { button, mockSessionMode, renderSessionSummary, WAIT } from '../test-utils/fe-ai-trainer-screen';
import {
  apiError,
  cleanupClients,
  deferred,
  flushPromises,
  networkError,
  resetWorkoutState,
} from '../test-utils/fe-workout-fixtures';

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

// Chuỗi kỳ vọng chép nguyên từ spec fe-ai-trainer §2.2, §2.4, §5.
const WEIGHT = 'Mức tạ';
const SAVE = 'Lưu hiệp';
const SAVED = 'Đã lưu hiệp 3';
const ANALYSIS_FAILED = 'Đã lưu hiệp nhưng chưa lưu được phân tích tư thế';
const REST_MS = 120_000;
const SESSION_KEY = { queryKey: ['workout-sessions', 'ws-1'] };
const ANALYSES_KEY = { queryKey: ['ai', 'pose-analyses'] };
// Ba rep của AITR-03 khi đi qua màn: "Chạy tới tracking" đưa khung 9000 vào phiên (spec §5) nên `t0` sớm hơn
// F1 (10000) đúng 1000 ms; mọi field khác giữ nguyên.
const SCREEN_REP_EVENTS = SEQ_REP_EVENTS.map((rep) => ({ ...rep, start_offset_ms: rep.start_offset_ms + 1000 }));

const mockedCreateAiSet = jest.mocked(createAiSet);
const mockedCreateAnalysis = jest.mocked(createPoseAnalysis);
let vibrate: jest.SpyInstance;

function aiSetBody(call = 0): CreateAiSetRequest {
  const body = mockedCreateAiSet.mock.calls[call]?.[2];
  if (body === undefined) throw new Error(`createAiSet chưa được gọi lần ${call + 1}`);
  return body;
}

function analysisBody(call = 0): CreatePoseAnalysisRequest {
  const body = mockedCreateAnalysis.mock.calls[call]?.[0];
  if (body === undefined) throw new Error(`createPoseAnalysis chưa được gọi lần ${call + 1}`);
  return body;
}

function weightSuffix(unit: string) {
  return within(screen.getByTestId(`field-${WEIGHT}`)).getByText(unit);
}

function isSaveDisabled(): boolean | undefined {
  return button(SAVE).props.accessibilityState?.disabled;
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockSessionMode();
  mockedCreateAnalysis.mockResolvedValue(makePoseAnalysis({ set_id: 101 }));
  vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
});

afterEach(async () => {
  vibrate.mockRestore();
  await cleanupClients();
});

describe('Lưu hiệp (spec fe-ai-trainer §2.2 "Lưu hiệp", §6 ý 2, 10)', () => {
  it('AITR-16 bấm 2 lần khi đang chờ: tạo hiệp 1 lần, rồi lưu phân tích, tải lại, bật nghỉ, báo đã lưu', async () => {
    const pending = deferred<ExerciseSetDetail>();
    mockedCreateAiSet.mockReturnValue(pending.promise);
    const { client } = await renderSessionSummary();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    expect(screen.getByLabelText(WEIGHT).props.value).toBe('60');
    expect(weightSuffix('kg')).toBeTruthy();
    await fireEvent.press(button(SAVE));
    await fireEvent.press(button(SAVE));
    await flushPromises();

    expect(isSaveDisabled()).toBe(true);
    expect(mockedCreateAiSet).toHaveBeenCalledTimes(1);
    expect(mockedCreateAiSet).toHaveBeenCalledWith('ws-1', 'se-1', {
      set_type: 'working',
      source: 'ai_realtime',
      weight_kg: 60,
      rep_events: SCREEN_REP_EVENTS,
    });
    expect(mockedCreateAnalysis).not.toHaveBeenCalled();

    pending.resolve(SAVED_SET);
    expect(await screen.findByText(SAVED, {}, WAIT)).toBeTruthy();

    expect(mockedCreateAnalysis).toHaveBeenCalledTimes(1);
    expect(mockedCreateAnalysis.mock.invocationCallOrder[0]).toBeGreaterThan(
      mockedCreateAiSet.mock.invocationCallOrder[0]!,
    );
    const body = analysisBody();
    expect(body).toMatchObject({
      set_id: 101,
      model_name: 'mediapipe_blazepose',
      correct_form_pct: 84.62,
      detected_rep_count: 3,
    });
    expect(body.analyzed_at).toMatch(/Z$/);
    expect(body.issues.map((issue) => issue.mistake_id)).toEqual([1, 4]);
    expect(invalidate).toHaveBeenCalledWith(SESSION_KEY);
    expect(invalidate).toHaveBeenCalledWith(ANALYSES_KEY);
    const restEndsAt = useActiveWorkout.getState().restEndsAt;
    expect(restEndsAt).not.toBeNull();
    expect(Math.abs((restEndsAt ?? 0) - (Date.now() + REST_MS))).toBeLessThan(5000);
    expect(screen.queryByRole('button', { name: SAVE })).toBeNull();

    await fireEvent.press(button('Về buổi tập'));
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

describe('Ô mức tạ (spec fe-ai-trainer §2.2 "Lưu hiệp" bước 1; `parseSetInput` của fe-workout)', () => {
  it('AITR-17 (a) nhập "abc": báo lỗi dưới ô, không gọi API', async () => {
    await renderSessionSummary();

    await fireEvent.changeText(screen.getByLabelText(WEIGHT), 'abc');
    await fireEvent.press(button(SAVE));

    expect(within(screen.getByTestId(`field-${WEIGHT}`)).getByText('Mức tạ phải từ 0 đến 1000 kg')).toBeTruthy();
    expect(mockedCreateAiSet).not.toHaveBeenCalled();
    expect(mockedCreateAnalysis).not.toHaveBeenCalled();
    expect(isSaveDisabled()).toBe(false);
  });

  it('AITR-17 (b) xoá trống ô: body không có key weight_kg', async () => {
    mockedCreateAiSet.mockResolvedValue(SAVED_SET);
    await renderSessionSummary();

    await fireEvent.changeText(screen.getByLabelText(WEIGHT), '');
    await fireEvent.press(button(SAVE));

    await waitFor(() => expect(mockedCreateAiSet).toHaveBeenCalledTimes(1), WAIT);
    expect(aiSetBody()).not.toHaveProperty('weight_kg');
    expect(aiSetBody()).toEqual({ set_type: 'working', source: 'ai_realtime', rep_events: SCREEN_REP_EVENTS });
  });

  it('AITR-17 (c) imperial: ô hiện số lb điền sẵn, suffix "lb"; body gửi kg', async () => {
    mockSessionMode({ me: { ...ME_AI, unit_system: 'imperial' } });
    mockedCreateAnalysis.mockResolvedValue(makePoseAnalysis({ set_id: 101 }));
    mockedCreateAiSet.mockResolvedValue(SAVED_SET);
    await renderSessionSummary();

    expect(screen.getByLabelText(WEIGHT).props.value).toBe(formatNumber(kgToLb(60)));
    expect(weightSuffix('lb')).toBeTruthy();
    await fireEvent.press(button(SAVE));

    await waitFor(() => expect(mockedCreateAiSet).toHaveBeenCalledTimes(1), WAIT);
    expect(aiSetBody().weight_kg).toBeCloseTo(60, 1);
  });
});

// Thông điệp theo bảng spec §2.4, rẽ nhánh theo `error.code` (server gửi message khác, trừ validation_error).
const SET_ERRORS: [string, unknown, string][] = [
  ['(a) 409 session_not_in_progress', apiError(409, 'session_not_in_progress'), 'Buổi tập đã kết thúc, không ghi thêm được'],
  ['(b) 404 session_exercise_not_found', apiError(404, 'session_exercise_not_found'), 'Không tìm thấy bài trong buổi tập'],
  ['(c) 403 permission_denied', apiError(403, 'permission_denied'), 'Bạn không có quyền thực hiện thao tác này'],
  [
    '(d) 422 validation_error',
    apiError(422, 'validation_error', 'Dữ liệu gửi lên không hợp lệ'),
    'Dữ liệu gửi lên không hợp lệ',
  ],
  ['(e) lỗi mạng', networkError(), 'Không kết nối được máy chủ'],
];

describe('Lỗi khi tạo hiệp (spec fe-ai-trainer §2.2 "Lưu hiệp" bước 2, §2.4)', () => {
  it('AITR-18 mỗi lỗi hiện đúng thông điệp, giữ tổng kết, không lưu phân tích, không bật nghỉ; thử lại thành công', async () => {
    for (const [, error] of SET_ERRORS) mockedCreateAiSet.mockRejectedValueOnce(error);
    mockedCreateAiSet.mockResolvedValueOnce(SAVED_SET);
    await renderSessionSummary();

    for (const [caseName, , message] of SET_ERRORS) {
      await fireEvent.press(button(SAVE));
      expect(await screen.findByText(message, {}, WAIT)).toBeTruthy();
      await waitFor(() => expect(isSaveDisabled()).toBe(false), WAIT);
      expect({ caseName, analyses: mockedCreateAnalysis.mock.calls.length }).toEqual({ caseName, analyses: 0 });
      expect(useActiveWorkout.getState().restEndsAt).toBeNull();
      expect(screen.getByText('3 rep')).toBeTruthy();
    }
    expect(mockedCreateAiSet).toHaveBeenCalledTimes(SET_ERRORS.length);

    await fireEvent.press(button(SAVE));
    expect(await screen.findByText(SAVED, {}, WAIT)).toBeTruthy();
    expect(mockedCreateAnalysis).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Không kết nối được máy chủ')).toBeNull();
  });
});

describe('Lỗi khi lưu phân tích (spec fe-ai-trainer §2.2 "Lưu hiệp" bước 3, §6 ý 2)', () => {
  it('AITR-19 báo đã lưu hiệp nhưng chưa lưu phân tích; "Thử lại" chỉ gửi lại phân tích với cùng set_id', async () => {
    mockedCreateAiSet.mockResolvedValue(SAVED_SET);
    mockedCreateAnalysis.mockReset();
    mockedCreateAnalysis
      .mockRejectedValueOnce(apiError(404, 'exercise_set_not_found', 'Không có hiệp'))
      .mockResolvedValueOnce(makePoseAnalysis({ set_id: 101 }));
    const { client } = await renderSessionSummary();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    await fireEvent.press(button(SAVE));
    expect(await screen.findByText(ANALYSIS_FAILED, {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Không có hiệp')).toBeTruthy();
    expect(invalidate).toHaveBeenCalledWith(SESSION_KEY);
    expect(invalidate).not.toHaveBeenCalledWith(ANALYSES_KEY);
    expect(screen.queryByRole('button', { name: SAVE })).toBeNull();
    expect(useActiveWorkout.getState().restEndsAt).not.toBeNull();

    await fireEvent.press(button('Thử lại'));
    expect(await screen.findByText(SAVED, {}, WAIT)).toBeTruthy();
    expect(mockedCreateAnalysis).toHaveBeenCalledTimes(2);
    expect(analysisBody(1).set_id).toBe(101);
    expect(analysisBody(1)).toEqual(analysisBody(0));
    expect(mockedCreateAiSet).toHaveBeenCalledTimes(1);
    expect(invalidate).toHaveBeenCalledWith(ANALYSES_KEY);
  });
});
