import { api } from '@/services/api/client';
import {
  addSessionExercise,
  createSchedule,
  createSet,
  createWorkoutPlan,
  deleteSet,
  finishSession,
  getSession,
  listExerciseAlternatives,
  listMuscleRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
  predictRecovery,
  startSession,
} from '@/services/workout';

import { T1 } from '../test-utils/fe-workout-fixtures';

type HttpMethod = 'get' | 'post' | 'delete';
type ServiceCase = {
  name: string;
  method: HttpMethod;
  call: () => Promise<unknown>;
  expectedArgs: unknown[];
};

const SET_BODY = { set_type: 'working', reps: 8, weight_kg: 60, source: 'manual' } as const;
const SCHEDULE_BODY = { scheduled_date: '2026-11-27', plan_day_id: 'day-push', acknowledge_recovery_warning: true };

// Thứ tự theo bảng spec fe-workout §2.3; tham số theo dòng FEWO-04.
const SERVICE_CASES: ServiceCase[] = [
  {
    name: 'listPlanTemplates',
    method: 'get',
    call: () => listPlanTemplates({ limit: 20 }),
    expectedArgs: ['/plan-templates', { params: { limit: 20 } }],
  },
  {
    name: 'listWorkoutPlans',
    method: 'get',
    call: () => listWorkoutPlans({ limit: 100 }),
    expectedArgs: ['/workout-plans', { params: { limit: 100 } }],
  },
  {
    name: 'createWorkoutPlan',
    method: 'post',
    call: () => createWorkoutPlan({ source_plan_id: T1.id }),
    expectedArgs: ['/workout-plans', { source_plan_id: '5eed1000-0000-4000-8000-000000000001' }],
  },
  {
    name: 'listSchedules',
    method: 'get',
    call: () => listSchedules({ from: '2026-11-23', to: '2026-11-29', limit: 100 }),
    expectedArgs: ['/scheduled-workouts', { params: { from: '2026-11-23', to: '2026-11-29', limit: 100 } }],
  },
  {
    name: 'createSchedule',
    method: 'post',
    call: () => createSchedule({ ...SCHEDULE_BODY }),
    expectedArgs: ['/scheduled-workouts', SCHEDULE_BODY],
  },
  {
    name: 'listMuscleRecovery',
    method: 'get',
    call: () => listMuscleRecovery({ limit: 100 }),
    expectedArgs: ['/recovery/muscle-groups', { params: { limit: 100 } }],
  },
  {
    name: 'listSessions',
    method: 'get',
    call: () => listSessions({ status: 'in_progress', limit: 1 }),
    expectedArgs: ['/workout-sessions', { params: { status: 'in_progress', limit: 1 } }],
  },
  { name: 'getSession', method: 'get', call: () => getSession('ws-cur'), expectedArgs: ['/workout-sessions/ws-cur'] },
  {
    name: 'startSession',
    method: 'post',
    call: () => startSession({ name: 'Push – Ngực/Vai/Tay sau' }),
    expectedArgs: ['/workout-sessions', { name: 'Push – Ngực/Vai/Tay sau' }],
  },
  {
    name: 'addSessionExercise',
    method: 'post',
    call: () => addSessionExercise('ws-cur', { exercise_id: 26, added_via: 'manual' }),
    expectedArgs: ['/workout-sessions/ws-cur/exercises', { exercise_id: 26, added_via: 'manual' }],
  },
  {
    name: 'createSet',
    method: 'post',
    call: () => createSet('ws-cur', 'se-1', { ...SET_BODY }),
    expectedArgs: ['/workout-sessions/ws-cur/exercises/se-1/sets', SET_BODY],
  },
  {
    name: 'deleteSet',
    method: 'delete',
    call: () => deleteSet('ws-cur', 'se-1', 101),
    expectedArgs: ['/workout-sessions/ws-cur/exercises/se-1/sets/101'],
  },
  {
    name: 'finishSession',
    method: 'post',
    call: () => finishSession('ws-cur', { status: 'completed' }),
    expectedArgs: ['/workout-sessions/ws-cur/finish', { status: 'completed' }],
  },
  {
    name: 'predictRecovery',
    method: 'post',
    call: () => predictRecovery('ws-cur'),
    expectedArgs: ['/workout-sessions/ws-cur/predict-recovery'],
  },
  {
    name: 'listExerciseAlternatives',
    method: 'get',
    call: () => listExerciseAlternatives(26, { limit: 5 }),
    expectedArgs: ['/exercises/26/alternatives', { params: { limit: 5 } }],
  },
];

const RETURNING_CASES = SERVICE_CASES.filter((c) => c.name !== 'deleteSet');

describe('services workout (spec fe-workout §2.3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('FEWO-04 bảng kiểm tra phủ đủ 15 hàm service theo đúng thứ tự', () => {
    expect(SERVICE_CASES.map((c) => c.name)).toEqual([
      'listPlanTemplates',
      'listWorkoutPlans',
      'createWorkoutPlan',
      'listSchedules',
      'createSchedule',
      'listMuscleRecovery',
      'listSessions',
      'getSession',
      'startSession',
      'addSessionExercise',
      'createSet',
      'deleteSet',
      'finishSession',
      'predictRecovery',
      'listExerciseAlternatives',
    ]);
  });

  it.each(RETURNING_CASES)(
    'FEWO-04 $name gọi api.$method đúng URL, body/params và trả thẳng res.data',
    async ({ method, call, expectedArgs }) => {
      const payload = { data: ['X'], marker: 'X' };
      const spy = jest.spyOn(api, method).mockResolvedValue({ data: payload });

      // toBe: phải là đúng object `res.data`, không đọc tiếp `.data.data`.
      await expect(call()).resolves.toBe(payload);

      expect(spy).toHaveBeenCalledTimes(1);
      // toStrictEqual so cả số tham số: bắt config/body thừa (vd predictRecovery chỉ có URL).
      expect(spy.mock.calls[0]).toStrictEqual(expectedArgs);
    },
  );

  it('FEWO-04 deleteSet gọi api.delete đúng URL và trả undefined', async () => {
    const spy = jest.spyOn(api, 'delete').mockResolvedValue({ data: '' });

    await expect(deleteSet('ws-cur', 'se-1', 101)).resolves.toBeUndefined();

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toStrictEqual(['/workout-sessions/ws-cur/exercises/se-1/sets/101']);
  });

  it('FEWO-04 predictRecovery gọi api.post với đúng 1 tham số (không có body)', async () => {
    const payload = { session_id: 'ws-cur', model_version: null, predictions: [] };
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: payload });

    await expect(predictRecovery('ws-cur')).resolves.toBe(payload);

    expect(spy.mock.calls[0]).toHaveLength(1);
    expect(spy).toHaveBeenCalledWith('/workout-sessions/ws-cur/predict-recovery');
  });

  it('FEWO-04 createSchedule gửi nguyên body, không thêm key', async () => {
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: {} });

    await createSchedule({ scheduled_date: '2026-11-28', plan_day_id: 'day-push' });

    expect(spy.mock.calls[0]?.[1]).toStrictEqual({ scheduled_date: '2026-11-28', plan_day_id: 'day-push' });
  });

  it('FEWO-04 lỗi từ api được ném nguyên cho tầng gọi xử lý', async () => {
    const failure = new Error('network');
    jest.spyOn(api, 'post').mockRejectedValue(failure);
    jest.spyOn(api, 'delete').mockRejectedValue(failure);

    await expect(createSet('ws-cur', 'se-1', { ...SET_BODY })).rejects.toBe(failure);
    await expect(deleteSet('ws-cur', 'se-1', 101)).rejects.toBe(failure);
  });
});
