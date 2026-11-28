import {
  buildSetRows,
  countPendingSets,
  DEFAULT_SET_COUNT,
  findPreviousSets,
  isDurationTarget,
  nextPending,
  parseSetInput,
  prefillFor,
  PREVIOUS_LOOKBACK,
  READY_SECONDS,
  type SetRow,
} from '@/screens/workout/set-logic';
import {
  formatPlanExerciseMeta,
  formatRepRange,
  formatSetValue,
  formatTargetSet,
  hoursUntil,
  secondsLeft,
  todayKey,
  weekRange,
} from '@/screens/workout/workout-format';
import { useActiveWorkout } from '@/store/active-workout';
import type { WorkoutSession } from '@/types/workout';

import {
  BENCH,
  exerciseSet,
  INCLINE,
  NOW,
  NOW_Z,
  PE_1,
  PLANK_TARGET,
  sessionExercise,
  TARGETS,
  toTarget,
  WS_CUR,
  WS_PREV,
  WS_PREV_SETS,
} from '../test-utils/fe-workout-fixtures';

// Persona demo theo seed (spec fe-workout §5), không phải dữ liệu người dùng thật.
const PE_1_TARGET = toTarget(PE_1);
const LOGGED_SET_1 = exerciseSet({ id: 101, set_no: 1, reps: 8, weight_kg: 62.5 });

function setValue(input: { reps?: number | null; weight_kg?: number | null; duration_seconds?: number | null; distance_m?: number | null }) {
  return { reps: null, weight_kg: null, duration_seconds: null, distance_m: null, ...input };
}

function rowsA(): SetRow[] {
  return buildSetRows({ targetSets: 4, logged: [LOGGED_SET_1], previous: WS_PREV_SETS });
}

function rowsB(): SetRow[] {
  return buildSetRows({ targetSets: null, logged: [], previous: [] });
}

describe('workout-format: định dạng (spec fe-workout §2.3)', () => {
  it('FEWO-01 formatRepRange dùng en dash, gộp min = max, thiếu max hoặc thiếu cả hai', () => {
    expect(formatRepRange(6, 8)).toBe('6–8');
    expect(formatRepRange(5, 5)).toBe('5');
    expect(formatRepRange(10, null)).toBe('10');
    expect(formatRepRange(null, null)).toBe('');
  });

  it('FEWO-01 formatPlanExerciseMeta ghép hiệp × rep/giây × tạ • nghỉ theo đơn vị', () => {
    expect(formatPlanExerciseMeta(PE_1, 'metric')).toBe('4 hiệp × 6–8 rep • nghỉ 02:30');
    expect(formatPlanExerciseMeta({ ...PE_1, target_weight_kg: 60 }, 'metric')).toBe('4 hiệp × 6–8 rep × 60 kg • nghỉ 02:30');
    expect(formatPlanExerciseMeta({ ...PE_1, target_weight_kg: 60 }, 'imperial')).toBe(
      '4 hiệp × 6–8 rep × 132,3 lb • nghỉ 02:30',
    );
    expect(formatPlanExerciseMeta(PLANK_TARGET, 'metric')).toBe('3 hiệp × 30 giây • nghỉ 01:00');
    expect(formatPlanExerciseMeta({ ...PE_1, rest_seconds: null }, 'metric')).toBe('4 hiệp × 6–8 rep');
  });

  it('FEWO-01 formatPlanExerciseMeta: unit_system null coi như metric', () => {
    expect(formatPlanExerciseMeta({ ...PE_1, target_weight_kg: 60 }, null)).toBe('4 hiệp × 6–8 rep × 60 kg • nghỉ 02:30');
  });

  it('FEWO-01 formatTargetSet: rep, giây, có tạ và không có mục tiêu', () => {
    expect(formatTargetSet(PE_1_TARGET, 'metric')).toBe('6–8 rep');
    expect(formatTargetSet(PLANK_TARGET, 'metric')).toBe('30 giây');
    expect(formatTargetSet({ ...PE_1_TARGET, target_weight_kg: 60 }, 'metric')).toBe('6–8 rep × 60 kg');
    expect(formatTargetSet(null, 'metric')).toBe('—');
    expect(formatTargetSet(undefined, 'metric')).toBe('—');
  });

  it('FEWO-01 formatSetValue: rep × tạ theo đơn vị, chỉ rep, giây, mét, null', () => {
    expect(formatSetValue(setValue({ reps: 8, weight_kg: 60 }), 'metric')).toBe('8 × 60 kg');
    expect(formatSetValue(setValue({ reps: 8, weight_kg: 60 }), 'imperial')).toBe('8 × 132,3 lb');
    expect(formatSetValue(setValue({ reps: 12, weight_kg: null }), 'metric')).toBe('12 rep');
    expect(formatSetValue(setValue({ reps: null, duration_seconds: 30 }), 'metric')).toBe('30 giây');
    expect(formatSetValue(setValue({ reps: null, distance_m: 5000 }), 'metric')).toBe('5.000 m');
    expect(formatSetValue(null, 'metric')).toBe('—');
    expect(formatSetValue(setValue({}), 'metric')).toBe('—');
  });
});

describe('workout-format: thời gian (spec fe-workout §2.3)', () => {
  it('FEWO-02 todayKey lấy ngày theo giờ máy, không lệch sang ngày UTC', () => {
    expect(todayKey(new Date(2026, 10, 26, 23, 30))).toBe('2026-11-26');
    expect(todayKey(new Date(2026, 0, 5, 0, 1))).toBe('2026-01-05');
  });

  it('FEWO-02 weekRange trả Thứ Hai → Chủ nhật, kể cả qua tháng và năm', () => {
    expect(weekRange(new Date(2026, 10, 29, 9))).toEqual({ from: '2026-11-23', to: '2026-11-29' });
    expect(weekRange(new Date(2026, 10, 30, 0, 5))).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(weekRange(new Date(2027, 0, 1, 12))).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(weekRange(NOW)).toEqual({ from: '2026-11-23', to: '2026-11-29' });
  });

  it('FEWO-02 secondsLeft làm tròn lên và không âm', () => {
    expect(secondsLeft(10_000, 0)).toBe(10);
    expect(secondsLeft(10_000, 9_001)).toBe(1);
    expect(secondsLeft(0, 5_000)).toBe(0);
    expect(secondsLeft(10_000, 10_000)).toBe(0);
  });

  it('FEWO-02 hoursUntil làm tròn lên số giờ và không âm', () => {
    expect(hoursUntil('2026-11-28T15:00:00Z', NOW_Z)).toBe(60);
    expect(hoursUntil('2026-11-26T03:30:00Z', NOW_Z)).toBe(1);
    expect(hoursUntil('2026-11-25T00:00:00Z', NOW_Z)).toBe(0);
  });
});

describe('set-logic (spec fe-workout §2.3)', () => {
  it('FEWO-02 hằng số mặc định theo spec §6 ý 7', () => {
    expect(DEFAULT_SET_COUNT).toBe(3);
    expect(PREVIOUS_LOOKBACK).toBe(5);
    expect(READY_SECONDS).toBe(10);
  });

  it('FEWO-02 buildSetRows (a) theo mục tiêu 4 hiệp, ghép hôm nay và lần trước theo vị trí', () => {
    const rows = rowsA();
    expect(rows.map((row) => row.set_no)).toEqual([1, 2, 3, 4]);
    expect(rows[0]).toStrictEqual({ set_no: 1, logged: LOGGED_SET_1, previous: WS_PREV_SETS[0] });
    expect(rows[1]?.logged).toBeNull();
    expect(rows[2]?.previous).toStrictEqual(WS_PREV_SETS[2]);
    expect(rows[3]).toStrictEqual({ set_no: 4, logged: null, previous: null });
  });

  it('FEWO-02 buildSetRows (b) không có mục tiêu dùng DEFAULT_SET_COUNT, (c) số hiệp đã ghi vượt mục tiêu, (d) thêm hàng', () => {
    expect(rowsB()).toStrictEqual([
      { set_no: 1, logged: null, previous: null },
      { set_no: 2, logged: null, previous: null },
      { set_no: 3, logged: null, previous: null },
    ]);
    const three = WS_PREV_SETS;
    expect(buildSetRows({ targetSets: 2, logged: three, previous: [] })).toHaveLength(3);
    expect(buildSetRows({ targetSets: 4, logged: [LOGGED_SET_1], previous: WS_PREV_SETS, extraRows: 1 })).toHaveLength(5);
  });

  it('FEWO-02 buildSetRows sắp hiệp theo set_no trước khi ghép', () => {
    const reversed = [...WS_PREV_SETS].reverse();
    const rows = buildSetRows({ targetSets: 3, logged: reversed, previous: reversed });
    expect(rows.map((row) => row.logged?.id)).toEqual([91, 92, 93]);
    expect(rows.map((row) => row.previous?.set_no)).toEqual([1, 2, 3]);
  });

  it('FEWO-02 isDurationTarget chỉ đúng khi có số giây và không có rep', () => {
    expect(isDurationTarget(PLANK_TARGET)).toBe(true);
    expect(isDurationTarget(PE_1_TARGET)).toBe(false);
    expect(isDurationTarget({ ...PLANK_TARGET, target_reps_min: 10 })).toBe(false);
    expect(isDurationTarget(null)).toBe(false);
    expect(isDurationTarget(undefined)).toBe(false);
  });

  it('FEWO-02 prefillFor ưu tiên lần trước, rồi target_reps_max, rồi để trống', () => {
    const [rowA1, , , rowA4] = rowsA();
    const [rowB1] = rowsB();
    expect(prefillFor(rowA1 as SetRow, PE_1_TARGET)).toStrictEqual({ reps: 8, weight_kg: 60, duration_seconds: null });
    expect(prefillFor(rowA4 as SetRow, PE_1_TARGET)).toStrictEqual({ reps: 8, weight_kg: null, duration_seconds: null });
    expect(prefillFor(rowB1 as SetRow, null)).toStrictEqual({ reps: null, weight_kg: null, duration_seconds: null });
  });

  it('FEWO-02 prefillFor dùng target_reps_min khi thiếu max, và số giây của bài theo thời gian', () => {
    const [rowB1] = rowsB();
    expect(prefillFor(rowB1 as SetRow, { ...PE_1_TARGET, target_reps_max: null, target_weight_kg: 40 })).toStrictEqual({
      reps: 6,
      weight_kg: 40,
      duration_seconds: null,
    });
    expect(prefillFor(rowB1 as SetRow, PLANK_TARGET)).toStrictEqual({ reps: null, weight_kg: null, duration_seconds: 30 });
  });

  it('FEWO-02 parseSetInput tạo body hợp lệ theo đơn vị, ô tạ trống thì không có key weight_kg', () => {
    expect(parseSetInput({ reps: '8', weight: '62,5', unit: 'metric' })).toStrictEqual({
      body: { set_type: 'working', reps: 8, weight_kg: 62.5, source: 'manual' },
    });
    const noWeight = parseSetInput({ reps: '8', weight: '', unit: 'metric' });
    expect(noWeight).toStrictEqual({ body: { set_type: 'working', reps: 8, source: 'manual' } });
    expect('body' in noWeight && 'weight_kg' in noWeight.body).toBe(false);
    expect(parseSetInput({ reps: '8', weight: '   ', unit: 'metric' })).toStrictEqual({
      body: { set_type: 'working', reps: 8, source: 'manual' },
    });
    expect(parseSetInput({ reps: '8', weight: '135', unit: 'imperial' })).toStrictEqual({
      body: { set_type: 'working', reps: 8, weight_kg: 61.23, source: 'manual' },
    });
    expect(parseSetInput({ isDuration: true, duration: '45' })).toStrictEqual({
      body: { set_type: 'working', duration_seconds: 45, source: 'manual' },
    });
  });

  it('FEWO-02 parseSetInput báo lỗi rep, mức tạ, số giây sai', () => {
    const repsError = { error: 'Số rep phải là số nguyên từ 1 đến 1000' };
    expect(parseSetInput({ reps: '0', weight: '60', unit: 'metric' })).toStrictEqual(repsError);
    expect(parseSetInput({ reps: 'abc', weight: '60', unit: 'metric' })).toStrictEqual(repsError);
    expect(parseSetInput({ reps: '8,5', weight: '60', unit: 'metric' })).toStrictEqual(repsError);
    expect(parseSetInput({ reps: '1001', weight: '60', unit: 'metric' })).toStrictEqual(repsError);
    expect(parseSetInput({ weight: '60', unit: 'metric' })).toStrictEqual(repsError);

    const weightError = { error: 'Mức tạ phải từ 0 đến 1000 kg' };
    expect(parseSetInput({ reps: '8', weight: '1001', unit: 'metric' })).toStrictEqual(weightError);
    expect(parseSetInput({ reps: '8', weight: 'abc', unit: 'metric' })).toStrictEqual(weightError);
    expect(parseSetInput({ reps: '8', weight: '-5', unit: 'metric' })).toStrictEqual(weightError);
    expect(parseSetInput({ reps: '8', weight: '2205', unit: 'imperial' })).toStrictEqual(weightError);

    const durationError = { error: 'Số giây phải là số nguyên từ 1 đến 86400' };
    expect(parseSetInput({ isDuration: true, duration: '0' })).toStrictEqual(durationError);
    expect(parseSetInput({ isDuration: true, duration: '86401' })).toStrictEqual(durationError);
    expect(parseSetInput({ isDuration: true, duration: '4,5' })).toStrictEqual(durationError);
    expect(parseSetInput({ isDuration: true })).toStrictEqual(durationError);
  });

  it('FEWO-02 parseSetInput nhận đúng biên 1000 rep, 0 và 1000 kg, 86400 giây', () => {
    expect(parseSetInput({ reps: '1000', weight: '0', unit: 'metric' })).toStrictEqual({
      body: { set_type: 'working', reps: 1000, weight_kg: 0, source: 'manual' },
    });
    expect(parseSetInput({ reps: '1', weight: '1000', unit: null })).toStrictEqual({
      body: { set_type: 'working', reps: 1, weight_kg: 1000, source: 'manual' },
    });
    expect(parseSetInput({ isDuration: true, duration: '86400' })).toStrictEqual({
      body: { set_type: 'working', duration_seconds: 86400, source: 'manual' },
    });
  });

  it('FEWO-02 countPendingSets đếm hàng chưa ghi của mọi bài', () => {
    expect(countPendingSets([rowsA(), rowsB()])).toBe(6);
    expect(countPendingSets([])).toBe(0);
  });

  it('FEWO-02 nextPending tìm từ bài fromIndex, quay vòng về bài 0, hết hàng thì null', () => {
    expect(nextPending([rowsA(), rowsB()], 1)).toStrictEqual({ exerciseIndex: 1, set_no: 1 });
    expect(nextPending([rowsA(), rowsB()], 0)).toStrictEqual({ exerciseIndex: 0, set_no: 2 });

    const allLogged = buildSetRows({ targetSets: 3, logged: WS_PREV_SETS, previous: [] });
    expect(nextPending([rowsA(), allLogged], 1)).toStrictEqual({ exerciseIndex: 0, set_no: 2 });
    expect(nextPending([allLogged, allLogged], 0)).toBeNull();
    expect(nextPending([], 0)).toBeNull();
  });

  it('FEWO-02 findPreviousSets lấy hiệp của buổi completed gần nhất, bỏ buổi đang tập', () => {
    expect(findPreviousSets([WS_CUR, WS_PREV], 26, 'ws-cur')).toStrictEqual(WS_PREV_SETS);
    expect(findPreviousSets([WS_CUR, WS_PREV], 26, 'ws-cur').map((set) => set.set_no)).toEqual([1, 2, 3]);
    expect(findPreviousSets([WS_PREV], 99, 'ws-cur')).toEqual([]);
  });

  it('FEWO-02 findPreviousSets: buổi mới nhất trước, bỏ abandoned và bài không có hiệp, trùng bài lấy order_no nhỏ', () => {
    const newerSets = [exerciseSet({ id: 202, set_no: 2, reps: 6, weight_kg: 65 }), exerciseSet({ id: 201, set_no: 1, reps: 6, weight_kg: 65 })];
    const newer: WorkoutSession = {
      ...WS_PREV,
      id: 'ws-newer',
      started_at: '2026-11-25T02:00:00Z',
      exercises: [
        sessionExercise({ id: 'se-n2', exercise: BENCH, order_no: 2, sets: [exerciseSet({ id: 301, set_no: 1, reps: 1 })] }),
        sessionExercise({ id: 'se-n1', exercise: BENCH, order_no: 1, sets: newerSets }),
        sessionExercise({ id: 'se-n3', exercise: INCLINE, order_no: 3 }),
      ],
    };
    const abandoned: WorkoutSession = { ...newer, id: 'ws-abandoned', status: 'abandoned', started_at: '2026-11-25T08:00:00Z' };

    expect(findPreviousSets([WS_PREV, abandoned, newer], 26, 'ws-cur').map((set) => set.id)).toEqual([201, 202]);
    // INCLINE ở buổi mới có `sets []` nên không tính; không buổi completed nào khác có INCLINE.
    expect(findPreviousSets([WS_PREV, newer], 28, 'ws-cur')).toEqual([]);
    expect(findPreviousSets([WS_PREV, newer], 26, 'ws-newer')).toStrictEqual(WS_PREV_SETS);
  });
});

describe('useActiveWorkout (spec fe-workout §2.3, §6 ý 6)', () => {
  beforeEach(() => useActiveWorkout.getState().reset());

  it('FEWO-02 begin đặt mục tiêu và đồng hồ sẵn sàng READY_SECONDS, xoá đồng hồ nghỉ', () => {
    useActiveWorkout.setState({ restEndsAt: 123 });
    useActiveWorkout.getState().begin({
      sessionId: 'ws-new',
      planId: 'plan-ppl',
      planDayId: 'day-push',
      targets: TARGETS,
      now: NOW.getTime(),
    });

    const state = useActiveWorkout.getState();
    expect(state.sessionId).toBe('ws-new');
    expect(state.planId).toBe('plan-ppl');
    expect(state.planDayId).toBe('day-push');
    expect(state.targets).toStrictEqual(TARGETS);
    expect(state.readyEndsAt).toBe(NOW.getTime() + 10_000);
    expect(state.restEndsAt).toBeNull();

    state.clearReady();
    expect(useActiveWorkout.getState().readyEndsAt).toBeNull();
  });

  it('FEWO-02 startRest, addRest, clearRest lưu thời điểm kết thúc của đồng hồ nghỉ', () => {
    const { startRest, addRest, clearRest } = useActiveWorkout.getState();
    addRest(20);
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();

    startRest(150, NOW.getTime());
    expect(useActiveWorkout.getState().restEndsAt).toBe(NOW.getTime() + 150_000);
    addRest(20);
    expect(useActiveWorkout.getState().restEndsAt).toBe(NOW.getTime() + 170_000);
    clearRest();
    expect(useActiveWorkout.getState().restEndsAt).toBeNull();
  });

  it('FEWO-02 reset đưa mọi field về null hoặc {}', () => {
    const state = useActiveWorkout.getState();
    state.begin({ sessionId: 'ws-cur', planId: null, planDayId: null, targets: TARGETS, now: 0 });
    state.startRest(60, 0);
    state.reset();

    const { sessionId, planId, planDayId, targets, readyEndsAt, restEndsAt } = useActiveWorkout.getState();
    expect({ sessionId, planId, planDayId, targets, readyEndsAt, restEndsAt }).toStrictEqual({
      sessionId: null,
      planId: null,
      planDayId: null,
      targets: {},
      readyEndsAt: null,
      restEndsAt: null,
    });
  });
});
