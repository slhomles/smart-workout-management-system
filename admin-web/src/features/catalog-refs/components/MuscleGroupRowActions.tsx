/** Thao tác từng hàng trong bảng cây nhóm cơ: Sửa (mở Drawer) và Xoá cứng có xác nhận. */
import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, Space } from 'antd';
import { ConfirmButton, RequirePermission } from '@/components/common';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import {
  muscleGroupDeleteConflictMessage,
  notFoundMessage,
  PERMISSION_DENIED_MESSAGE,
} from '../constants';
import { useDeleteMuscleGroup } from '../hooks';
import type { MuscleGroupTreeRow } from './muscle-group-columns';

export interface MuscleGroupRowActionsProps {
  record: MuscleGroupTreeRow;
  onEdit: (record: MuscleGroupTreeRow) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

export function MuscleGroupRowActions({
  record,
  onEdit,
  onActionSuccess,
  onActionError,
  onNotFound,
}: MuscleGroupRowActionsProps) {
  const deleteMutation = useDeleteMuscleGroup();

  const handleDelete = async () => {
    onActionError(null);
    try {
      await deleteMutation.mutateAsync(record.id);
      onActionSuccess(`Đã xoá nhóm cơ "${record.name}"`);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'conflict') {
        onActionError(muscleGroupDeleteConflictMessage(record.name));
        return;
      }
      if (code === 'not_found') {
        onNotFound(notFoundMessage('Nhóm cơ'));
        return;
      }
      if (code === 'permission_denied') {
        onActionError(PERMISSION_DENIED_MESSAGE);
        return;
      }
      onActionError(getErrorMessage(err));
    }
  };

  return (
    <RequirePermission permission="muscle_group:manage" fallback={null}>
      <Space size="small">
        <Button
          size="small"
          icon={<EditOutlined aria-hidden="true" />}
          aria-label={`Sửa nhóm cơ ${record.name}`}
          onClick={() => onEdit(record)}
        />
        <ConfirmButton
          danger
          icon={<DeleteOutlined aria-hidden="true" />}
          aria-label={`Xoá nhóm cơ ${record.name}`}
          title="Xoá nhóm cơ"
          okText="Xoá"
          description={`Xoá nhóm cơ "${record.name}"? Thao tác này sẽ xoá vĩnh viễn, không khôi phục được.`}
          onConfirm={handleDelete}
          buttonProps={{ size: 'small' }}
        />
      </Space>
    </RequirePermission>
  );
}
