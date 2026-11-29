/**
 * Điều phối "Thêm vào buổi tập" từ kết quả quét (spec fe-equipment-scanner §2.3 "Điều phối thêm bài", §6 ý 11).
 * Chỉ gọi hàm của `src/services/workout.ts` (module fe-workout), không gọi `api` với `/workout-sessions` (§6 ý 2).
 * Các bước chạy tuần tự; bước nào lỗi thì lỗi được ném ra ngay, bước sau không chạy.
 */
import { addSessionExercise, listSessions, startSession } from '@/services/workout';

import { SCAN_SESSION_NAME } from './scan-utils';

export type AddToWorkoutResult = { sessionId: string; isNewSession: boolean };

/** Backend chỉ cho một buổi `in_progress` nên `limit: 1` là đủ; chưa có thì tạo buổi mới (spec §6 ý 11, Q6). */
async function resolveSession(): Promise<AddToWorkoutResult> {
  const page = await listSessions({ status: 'in_progress', limit: 1 });
  const current = page.data[0];
  if (current) return { sessionId: current.id, isNewSession: false };
  const created = await startSession({ name: SCAN_SESSION_NAME });
  return { sessionId: created.id, isNewSession: true };
}

export async function addExerciseToWorkout(exerciseId: number): Promise<AddToWorkoutResult> {
  const target = await resolveSession();
  await addSessionExercise(target.sessionId, { exercise_id: exerciseId, added_via: 'equipment_scan' });
  return target;
}
