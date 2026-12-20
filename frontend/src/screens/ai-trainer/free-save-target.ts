/**
 * Xác định hiệp đích khi lưu ở chế độ tự do (spec fe-ai-free-save §2.1 "Xác định hiệp đích", §6 ý 1–3).
 * Chỉ gọi hàm của `src/services/workout.ts`; các bước chạy tuần tự, bước nào lỗi thì ném lỗi ngay.
 */
import { addSessionExercise, getSession, listSessions, startSession } from '@/services/workout';
import type { WorkoutSession } from '@/types/workout';

export const FREE_SESSION_NAME = 'Tập với AI';

export type FreeSaveTarget = { sessionId: string; sessionExerciseId: string; isNewSession: boolean };

/** Dòng cuối của bài trong buổi (bài có thể được thêm nhiều lần), hoặc `null` khi buổi chưa có bài. */
function lastExerciseEntryId(session: WorkoutSession, exerciseId: number): string | null {
  const entries = session.exercises.filter((item) => item.exercise.id === exerciseId);
  return entries[entries.length - 1]?.id ?? null;
}

async function addExercise(sessionId: string, exerciseId: number): Promise<string> {
  const added = await addSessionExercise(sessionId, { exercise_id: exerciseId, added_via: 'wiki' });
  return added.id;
}

/** Buổi `in_progress` (backend chỉ cho một buổi mỗi người) thì dùng lại; chưa có thì tạo buổi "Tập với AI". */
export async function resolveFreeSaveTarget(exerciseId: number): Promise<FreeSaveTarget> {
  const page = await listSessions({ status: 'in_progress', limit: 1 });
  const current = page.data[0];
  if (current) {
    const session = await getSession(current.id);
    const existingId = lastExerciseEntryId(session, exerciseId);
    const sessionExerciseId = existingId ?? (await addExercise(session.id, exerciseId));
    return { sessionId: session.id, sessionExerciseId, isNewSession: false };
  }
  const created = await startSession({ name: FREE_SESSION_NAME });
  return { sessionId: created.id, sessionExerciseId: await addExercise(created.id, exerciseId), isNewSession: true };
}
