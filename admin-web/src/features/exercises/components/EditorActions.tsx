/** Cụm nút thao tác trạng thái trên đầu trang chỉnh sửa: Xuất bản, Lưu trữ và Xoá. */
import { Space } from 'antd';
import { ConfirmButton, RequirePermission } from '@/components/common';
import { useArchiveExercise, useDeleteExercise, usePublishExercise } from '../hooks';
import type { ExerciseAdminResponse } from '../types';
import { resolveRowActionErrorMessage } from './ExerciseRowActions';

export interface EditorActionsProps {
  exercise: ExerciseAdminResponse;
  onActionSuccess: (messageText: string) => void;
  onDeleteSuccess: (messageText: string) => void;
  onActionError: (errorMessage: string | null) => void;
}

type EditorActionKind = 'publish' | 'archive' | 'delete';

export function EditorActions({
  exercise,
  onActionSuccess,
  onDeleteSuccess,
  onActionError,
}: EditorActionsProps) {
  const publishMutation = usePublishExercise();
  const archiveMutation = useArchiveExercise();
  const deleteMutation = useDeleteExercise();

  const runAction = async (action: EditorActionKind) => {
    onActionError(null);
    try {
      if (action === 'publish') {
        await publishMutation.mutateAsync(exercise.id);
        onActionSuccess(`Đã xuất bản bài tập "${exercise.name}"`);
      } else if (action === 'archive') {
        await archiveMutation.mutateAsync(exercise.id);
        onActionSuccess(`Đã lưu trữ bài tập "${exercise.name}"`);
      } else {
        await deleteMutation.mutateAsync(exercise.id);
        onDeleteSuccess(`Đã xoá bài tập "${exercise.name}"`);
      }
    } catch (err) {
      onActionError(resolveRowActionErrorMessage(err, action));
    }
  };

  return (
    <Space size="small" wrap>
      {exercise.status !== 'published' ? (
        <RequirePermission permission="exercise:publish" fallback={null}>
          <ConfirmButton
            label="Xuất bản"
            danger={false}
            title="Xuất bản bài tập"
            description={`Xuất bản bài tập "${exercise.name}"? Bài tập sẽ hiển thị công khai trên ứng dụng.`}
            onConfirm={() => runAction('publish')}
          />
        </RequirePermission>
      ) : null}
      {exercise.status !== 'archived' ? (
        <RequirePermission permission="exercise:publish" fallback={null}>
          <ConfirmButton
            label="Lưu trữ"
            danger
            title="Lưu trữ bài tập"
            description={`Lưu trữ bài tập "${exercise.name}"? Bài tập sẽ ngừng hiển thị trên ứng dụng cho người dùng.`}
            onConfirm={() => runAction('archive')}
          />
        </RequirePermission>
      ) : null}
      <RequirePermission permission="exercise:delete" fallback={null}>
        <ConfirmButton
          label="Xoá"
          danger
          title="Xoá bài tập"
          description={`Xoá bài tập "${exercise.name}"? Bài tập sẽ bị xoá mềm và không còn hiển thị trong danh sách quản trị.`}
          onConfirm={() => runAction('delete')}
        />
      </RequirePermission>
    </Space>
  );
}
