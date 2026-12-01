/** Thao tác từng hàng trong bảng thiết bị: Sửa (mở Drawer) và Xoá mềm có xác nhận. */
import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, Space } from 'antd';
import { ConfirmButton, RequirePermission } from '@/components/common';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { notFoundMessage, PERMISSION_DENIED_MESSAGE } from '../constants';
import { useDeleteEquipment } from '../hooks';
import type { EquipmentAdmin } from '../types';

export interface EquipmentRowActionsProps {
  record: EquipmentAdmin;
  onEdit: (record: EquipmentAdmin) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

export function EquipmentRowActions({
  record,
  onEdit,
  onActionSuccess,
  onActionError,
  onNotFound,
}: EquipmentRowActionsProps) {
  const deleteMutation = useDeleteEquipment();

  const handleDelete = async () => {
    onActionError(null);
    try {
      await deleteMutation.mutateAsync(record.id);
      onActionSuccess(`Đã xoá thiết bị "${record.name}"`);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'not_found') {
        onNotFound(notFoundMessage('Thiết bị'));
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
    <RequirePermission permission="equipment:manage" fallback={null}>
      <Space size="small">
        <Button
          size="small"
          icon={<EditOutlined aria-hidden="true" />}
          aria-label={`Sửa thiết bị ${record.name}`}
          onClick={() => onEdit(record)}
        />
        <ConfirmButton
          danger
          icon={<DeleteOutlined aria-hidden="true" />}
          aria-label={`Xoá thiết bị ${record.name}`}
          title="Xoá thiết bị"
          okText="Xoá"
          description={`Xoá thiết bị "${record.name}"? Thiết bị sẽ bị xoá mềm, ẩn khỏi Wiki và gợi ý theo nhận diện AI.`}
          onConfirm={handleDelete}
          buttonProps={{ size: 'small' }}
        />
      </Space>
    </RequirePermission>
  );
}
