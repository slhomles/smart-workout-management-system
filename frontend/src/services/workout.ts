/**
 * Service tab Tập luyện: `/plan-templates`, `/workout-plans`, `/scheduled-workouts`, `/recovery`,
 * `/workout-sessions`, `/exercises/{id}/alternatives` (spec fe-workout §2.3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import type { Page } from '@/types/page';
import type {
  AddSessionExerciseRequest,
  AlternativesParams,
  CreateScheduleRequest,
  CreateSetRequest,
  CreateWorkoutPlanRequest,
  ExerciseAlternative,
  ExerciseSetDetail,
  FinishSessionRequest,
  ListMuscleRecoveryParams,
  ListPlanTemplatesParams,
  ListSchedulesParams,
  ListSessionsParams,
  ListWorkoutPlansParams,
  MuscleRecoveryStatus,
  PlanTemplate,
  PredictRecoveryResponse,
  ScheduledWorkout,
  SessionExercise,
  StartSessionRequest,
  WorkoutPlan,
  WorkoutSession,
  WorkoutSessionSummary,
} from '@/types/workout';

import { api } from './api/client';

const SESSIONS = '/workout-sessions';

function setsUrl(sessionId: string, sessionExerciseId: string): string {
  return `${SESSIONS}/${sessionId}/exercises/${sessionExerciseId}/sets`;
}

export async function listPlanTemplates(params: ListPlanTemplatesParams): Promise<Page<PlanTemplate>> {
  const res = await api.get<Page<PlanTemplate>>('/plan-templates', { params });
  return res.data;
}

export async function listWorkoutPlans(params: ListWorkoutPlansParams): Promise<Page<WorkoutPlan>> {
  const res = await api.get<Page<WorkoutPlan>>('/workout-plans', { params });
  return res.data;
}

export async function createWorkoutPlan(body: CreateWorkoutPlanRequest): Promise<WorkoutPlan> {
  const res = await api.post<WorkoutPlan>('/workout-plans', body);
  return res.data;
}

export async function listSchedules(params: ListSchedulesParams): Promise<Page<ScheduledWorkout>> {
  const res = await api.get<Page<ScheduledWorkout>>('/scheduled-workouts', { params });
  return res.data;
}

export async function createSchedule(body: CreateScheduleRequest): Promise<ScheduledWorkout> {
  const res = await api.post<ScheduledWorkout>('/scheduled-workouts', body);
  return res.data;
}

export async function listMuscleRecovery(params: ListMuscleRecoveryParams): Promise<Page<MuscleRecoveryStatus>> {
  const res = await api.get<Page<MuscleRecoveryStatus>>('/recovery/muscle-groups', { params });
  return res.data;
}

export async function listSessions(params: ListSessionsParams): Promise<Page<WorkoutSessionSummary>> {
  const res = await api.get<Page<WorkoutSessionSummary>>(SESSIONS, { params });
  return res.data;
}

export async function getSession(id: string): Promise<WorkoutSession> {
  const res = await api.get<WorkoutSession>(`${SESSIONS}/${id}`);
  return res.data;
}

export async function startSession(body: StartSessionRequest): Promise<WorkoutSession> {
  const res = await api.post<WorkoutSession>(SESSIONS, body);
  return res.data;
}

export async function addSessionExercise(sessionId: string, body: AddSessionExerciseRequest): Promise<SessionExercise> {
  const res = await api.post<SessionExercise>(`${SESSIONS}/${sessionId}/exercises`, body);
  return res.data;
}

export async function createSet(
  sessionId: string,
  sessionExerciseId: string,
  body: CreateSetRequest,
): Promise<ExerciseSetDetail> {
  const res = await api.post<ExerciseSetDetail>(setsUrl(sessionId, sessionExerciseId), body);
  return res.data;
}

/** Server trả 204 không có body nên hàm trả `undefined`. */
export async function deleteSet(sessionId: string, sessionExerciseId: string, setId: number): Promise<void> {
  await api.delete(`${setsUrl(sessionId, sessionExerciseId)}/${setId}`);
}

export async function finishSession(id: string, body: FinishSessionRequest): Promise<WorkoutSession> {
  const res = await api.post<WorkoutSession>(`${SESSIONS}/${id}/finish`, body);
  return res.data;
}

/** Endpoint không nhận body: chỉ truyền URL (spec §2.3, FEWO-04 "đúng 1 tham số"). */
export async function predictRecovery(id: string): Promise<PredictRecoveryResponse> {
  const res = await api.post<PredictRecoveryResponse>(`${SESSIONS}/${id}/predict-recovery`);
  return res.data;
}

export async function listExerciseAlternatives(
  exerciseId: number,
  params: AlternativesParams,
): Promise<Page<ExerciseAlternative>> {
  const res = await api.get<Page<ExerciseAlternative>>(`/exercises/${exerciseId}/alternatives`, { params });
  return res.data;
}
