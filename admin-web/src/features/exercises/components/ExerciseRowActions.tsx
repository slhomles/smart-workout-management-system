/** Thao tác từng hàng trong bảng bài tập: Sửa, Xuất bản, Lưu trữ và Xoá mềm theo phân quyền. */
import { Space } from 'antd';
import { Link } from 'react-router';
import { ConfirmButton, RequirePermission } from '@/components/common';
import {
  type ApiErrorDetail,
  getErrorCode,
  getErrorDetails,
  getErrorMessage,
} from '@/services/api/errors';
import { useArchiveExercise, useDeleteExercise, usePublishExercise } from '../hooks';
import type { ExerciseListItem } from '../types';

export interface ExerciseRowActionsProps {
  record: ExerciseListItem;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: () => void;
}

type RowActionKind = 'publish' | 'archive' | 'delete';

const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';
const NOT_FOUND_MESSAGE = 'Không tìm thấy bài tập. Danh sách đã được làm mới.';

function describePublishDetail(detail: ApiErrorDetail): string {
  const trimmed = detail.message.trim();
  if (detail.field === 'muscles') {
    return trimmed || 'Thiếu ít nhất 1 nhóm cơ chính';
  }
  if (detail.field === 'instructions') {
    return trimmed || 'Thiếu ít nhất 1 bước hướng dẫn';
  }
  return trimmed;
}

function formatPublishValidationError(err: unknown): string {
  const parts = getErrorDetails(err).map(describePublishDetail).filter(Boolean);
  if (parts.length > 0) {
    return `Không thể xuất bản bài tập: ${parts.join('; ')}.`;
  }
  return getErrorMessage(err);
}

export function resolveRowActionErrorMessage(err: unknown, action: RowActionKind): string {
  const code = getErrorCode(err);
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  if (code === 'exercise_not_found') return NOT_FOUND_MESSAGE;
  if (code === 'validation_error' && action === 'publish') {
    return formatPublishValidationError(err);
  }
  return getErrorMessage(err);
}

export function ExerciseRowActions({
  record,
  onActionSuccess,
  onActionError,
  onNotFound,
}: ExerciseRowActionsProps) {
  const publishMutation = usePublishExercise();
  const archiveMutation = useArchiveExercise();
  const deleteMutation = useDeleteExercise();
  const effectiveStatus = record.status ?? 'published';

  // Bắt lỗi tại đây để ConfirmButton đóng modal sạch và không tạo unhandled rejection.
  const runAction = async (action: RowActionKind) => {
    onActionError(null);
    try {
      if (action === 'publish') {
        await publishMutation.mutateAsync(record.id);
        onActionSuccess(`Đã xuất bản bài tập "${record.name}"`);
      } else if (action === 'archive') {
        await archiveMutation.mutateAsync(record.id);
        onActionSuccess(`Đã lưu trữ bài tập "${record.name}"`);
      } else {
        await deleteMutation.mutateAsync(record.id);
        onActionSuccess(`Đã xoá bài tập "${record.name}"`);
      }
    } catch (err) {
      if (getErrorCode(err) === 'exercise_not_found') {
        onNotFound();
      }
      onActionError(resolveRowActionErrorMessage(err, action));
    }
  };

  return (
    <Space size="small" wrap>
      <Link to={`/exercises/${record.id}/edit`}>Sửa</Link>
      {effectiveStatus !== 'published' ? (
        <RequirePermission permission="exercise:publish" fallback={null}>
          <ConfirmButton
            label="Xuất bản"
            danger={false}
            title="Xuất bản bài tập"
            description={`Xuất bản bài tập "${record.name}"? Bài tập sẽ hiển thị công khai trên ứng dụng.`}
            onConfirm={() => runAction('publish')}
            buttonProps={{ size: 'small' }}
          />
        </RequirePermission>
      ) : null}
      {effectiveStatus !== 'archived' ? (
        <RequirePermission permission="exercise:publish" fallback={null}>
          <ConfirmButton
            label="Lưu trữ"
            danger
            title="Lưu trữ bài tập"
            description={`Lưu trữ bài tập "${record.name}"? Bài tập sẽ ngừng hiển thị trên ứng dụng cho người dùng.`}
            onConfirm={() => runAction('archive')}
            buttonProps={{ size: 'small' }}
          />
        </RequirePermission>
      ) : null}
      <RequirePermission permission="exercise:delete" fallback={null}>
        <ConfirmButton
          label="Xoá"
          danger
          title="Xoá bài tập"
          description={`Xoá bài tập "${record.name}"? Bài tập sẽ bị xoá mềm và không còn hiển thị trong danh sách quản trị.`}
          onConfirm={() => runAction('delete')}
          buttonProps={{ size: 'small' }}
        />
      </RequirePermission>
    </Space>
  );
}
