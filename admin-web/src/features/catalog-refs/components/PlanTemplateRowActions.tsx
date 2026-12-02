/** Thao tác từng hàng trong bảng giáo án mẫu: Sửa (sang trang sửa) và Xoá mềm có xác nhận. */
import { DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { Button, Space } from 'antd';
import { ConfirmButton, RequirePermission } from '@/components/common';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { notFoundMessage, PERMISSION_DENIED_MESSAGE } from '../constants';
import { useDeletePlanTemplate } from '../hooks';
import type { PlanTemplateSummary } from '../types';

export interface PlanTemplateRowActionsProps {
  record: PlanTemplateSummary;
  onEdit: (record: PlanTemplateSummary) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

export function PlanTemplateRowActions({
  record,
  onEdit,
  onActionSuccess,
  onActionError,
  onNotFound,
}: PlanTemplateRowActionsProps) {
  const deleteMutation = useDeletePlanTemplate();

  const handleDelete = async () => {
    onActionError(null);
    try {
      await deleteMutation.mutateAsync(record.id);
      onActionSuccess(`Đã xoá giáo án mẫu "${record.name}"`);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'not_found') {
        onNotFound(notFoundMessage('Giáo án mẫu'));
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
    <RequirePermission permission="plan_template:manage" fallback={null}>
      <Space size="small">
        <Button
          size="small"
          icon={<EditOutlined aria-hidden="true" />}
          aria-label={`Sửa giáo án mẫu ${record.name}`}
          onClick={() => onEdit(record)}
        />
        <ConfirmButton
          danger
          icon={<DeleteOutlined aria-hidden="true" />}
          aria-label={`Xoá giáo án mẫu ${record.name}`}
          title="Xoá giáo án mẫu"
          okText="Xoá"
          description={`Xoá giáo án mẫu "${record.name}"? Giáo án mẫu sẽ bị ẩn khỏi danh sách giáo án mẫu của người dùng.`}
          onConfirm={handleDelete}
          buttonProps={{ size: 'small' }}
        />
      </Space>
    </RequirePermission>
  );
}
