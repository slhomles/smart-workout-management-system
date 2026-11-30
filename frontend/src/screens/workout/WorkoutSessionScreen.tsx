// Màn đang tập `/workout/session/{id}` (spec fe-workout §2.1, §2.2 "Đang tập", §2.4; ảnh mẫu 09, 10;
// `AGENT_RESOURCES.md` §3.1). Thứ tự hiển thị: màn sẵn sàng (ảnh 09) → màn nghỉ (ảnh 10) → bảng hiệp của bài
// đang chọn, nút "Thêm hiệp" và "Kết thúc buổi tập".
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { LoadingState, Screen } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { useSetActions } from '@/hooks/workout/useSetActions';
import { useWorkoutSession } from '@/hooks/workout/useWorkoutSession';
import { AiTrainerButton } from '@/screens/ai-trainer/AiTrainerButton';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { useActiveWorkout } from '@/store/active-workout';
import type { UnitSystem } from '@/types/auth';
import type { WorkoutSession } from '@/types/workout';

import { FinishSessionPanel } from './FinishSessionPanel';
import { ReadyView } from './ReadyView';
import { RestView } from './RestView';
import { SessionHeader } from './SessionHeader';
import { SessionQueryStatus } from './SessionStatusViews';
import { SetTable } from './SetTable';
import { useSessionView } from './useSessionView';
import { openVideoAnalysis } from './video/AnalyzeVideoButton';
import { TextButton } from './WorkoutButtons';

// Mã đã đăng ký ở Claude_api_respone.md §10.3; thông điệp theo spec §2.4. `permission_denied` và mã khác do
// `screenErrorMessage` lo.
const SET_ERROR_MESSAGES = { session_not_in_progress: 'Buổi tập đã kết thúc, không ghi thêm được' };

export function setActionErrorMessage(error: unknown): string | null {
  return error == null ? null : screenErrorMessage(error, SET_ERROR_MESSAGES);
}

// Quyền dùng chung cho mọi tính năng AI, kể cả phân tích video (doc 04 §2.1; spec fe-video-analysis §6 ý 3).
const AI_USE = 'ai:use';

type ContentProps = { session: WorkoutSession; unit: UnitSystem | null; canAnalyzeVideo: boolean };

function SessionContent({ session, unit, canAnalyzeVideo }: ContentProps) {
  const view = useSessionView(session);
  const actions = useSetActions(session.id);
  // Đồng hồ trong store chỉ thuộc về buổi này khi `sessionId` khớp (store giữ một buổi).
  const readyEndsAt = useActiveWorkout((state) => (state.sessionId === session.id ? state.readyEndsAt : null));
  const restEndsAt = useActiveWorkout((state) => (state.sessionId === session.id ? state.restEndsAt : null));
  const current = view.selected;
  if (readyEndsAt !== null) {
    return <ReadyView endsAt={readyEndsAt} exerciseName={current?.item.exercise.name ?? null} />;
  }
  if (restEndsAt !== null) return <RestView endsAt={restEndsAt} view={view} />;
  const select = (index: number) => {
    view.select(index);
    actions.clearError();
  };
  return (
    <Screen keyboardAvoiding>
      <SessionHeader
        name={session.name}
        exercises={view.exercises.map((exercise) => exercise.item)}
        selectedIndex={view.selectedIndex}
        onSelect={select}
      />
      {current && (
        <SetTable
          exercise={current}
          unit={unit}
          isSaving={actions.isSaving}
          actionError={setActionErrorMessage(actions.error)}
          onConfirm={(body) => actions.confirm({ sessionExerciseId: current.item.id, body, restSeconds: current.target?.rest_seconds })}
          onDelete={(set) => actions.remove({ sessionExerciseId: current.item.id, setId: set.id })}
          onAnalyzeVideo={canAnalyzeVideo ? (set) => openVideoAnalysis(set, current.item.exercise.name) : undefined}
        />
      )}
      <AiTrainerButton sessionId={session.id} exercise={current} />
      {current && <TextButton label="Thêm hiệp" onPress={() => view.addRow(current.item.id)} />}
      <FinishSessionPanel sessionId={session.id} exercises={view.exercises} />
    </Screen>
  );
}

export default function WorkoutSessionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useWorkoutSession(id);
  // Đơn vị hiển thị và nhập mức tạ lấy từ `/auth/me` (spec §6 ý 8).
  const me = useMe();
  const isFinished = session.data !== undefined && session.data.status !== 'in_progress';

  useEffect(() => {
    // Buổi đã kết thúc hoặc huỷ thì sang màn tổng kết (spec §2.2 "Đang tập").
    if (isFinished) router.replace('/workout/summary/' + id);
  }, [isFinished, id]);

  if (session.data === undefined) return <SessionQueryStatus query={session} />;
  if (me.data === undefined) return <SessionQueryStatus query={me} />;
  if (isFinished) return <Screen><LoadingState /></Screen>;
  // Ẩn/hiện lối vào AI chỉ theo `me.permissions` (doc 04 §7 ý 7).
  return (
    <SessionContent
      session={session.data}
      unit={me.data.unit_system}
      canAnalyzeVideo={hasPermission(me.data, AI_USE)}
    />
  );
}
