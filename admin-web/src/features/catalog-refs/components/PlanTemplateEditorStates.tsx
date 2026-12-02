/** Các trạng thái tải/lỗi/404 và phần đầu trang cho PlanTemplateEditorPage. */
import { DeleteOutlined } from '@ant-design/icons';
import { Alert, Card, Result, Skeleton, Space, theme } from 'antd';
import { Link } from 'react-router';
import { ConfirmButton, ErrorState, PageHeader, StatusTag } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { PLAN_STATUS_LABELS } from '../constants';
import type { PlanTemplateDetail } from '../types';

export function PlanTemplateLoadingState() {
  return (
    <div aria-busy="true">
      <Card>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    </div>
  );
}

export function PlanTemplateNotFoundState() {
  return (
    <div>
      <PageHeader
        title="Không tìm thấy giáo án mẫu"
        breadcrumbs={[
          { title: 'Danh mục' },
          { title: 'Giáo án mẫu', path: '/plan-templates' },
          { title: 'Không tìm thấy' },
        ]}
      />
      <Result
        status="404"
        subTitle="Giáo án mẫu không tồn tại hoặc đã bị xoá."
        extra={<Link to="/plan-templates">Quay lại danh sách</Link>}
      />
    </div>
  );
}

export function PlanTemplateDetailErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const code = getErrorCode(error);
  if (code === 'not_found') return <PlanTemplateNotFoundState />;
  if (code === 'permission_denied') return <ForbiddenPage />;
  return (
    <div>
      <PageHeader
        title="Chỉnh sửa giáo án mẫu"
        breadcrumbs={[
          { title: 'Danh mục' },
          { title: 'Giáo án mẫu', path: '/plan-templates' },
          { title: 'Lỗi tải dữ liệu' },
        ]}
      />
      <ErrorState error={error} onRetry={onRetry} />
    </div>
  );
}

export function PlanTemplateErrorAlert({
  errorText,
  onClose,
}: {
  errorText: string | null;
  onClose: () => void;
}) {
  const { token } = theme.useToken();
  if (!errorText) return null;
  return (
    <Alert
      type="error"
      role="alert"
      showIcon
      closable={{ onClose }}
      title={errorText}
      style={{ marginBottom: token.marginMD }}
    />
  );
}

export interface PlanTemplateEditorHeaderProps {
  isCreateMode: boolean;
  detail?: PlanTemplateDetail;
  onDelete: () => Promise<void>;
}

export function PlanTemplateEditorHeader({
  isCreateMode,
  detail,
  onDelete,
}: PlanTemplateEditorHeaderProps) {
  const pageTitle = isCreateMode ? 'Thêm giáo án mẫu' : (detail?.name ?? 'Chỉnh sửa giáo án mẫu');
  const breadcrumbs = [
    { title: 'Danh mục' },
    { title: 'Giáo án mẫu', path: '/plan-templates' },
    { title: pageTitle },
  ];

  const extra = detail ? (
    <Space size="small" wrap>
      <StatusTag status={detail.status} label={PLAN_STATUS_LABELS[detail.status]} />
      <ConfirmButton
        danger
        label="Xoá"
        icon={<DeleteOutlined aria-hidden="true" />}
        title={`Xoá giáo án mẫu "${detail.name}"?`}
        description={`Giáo án mẫu "${detail.name}" sẽ bị ẩn khỏi danh sách giáo án mẫu của người dùng. Bạn có chắc muốn xoá?`}
        okText="Xoá"
        onConfirm={onDelete}
      />
    </Space>
  ) : undefined;

  return <PageHeader title={pageTitle} breadcrumbs={breadcrumbs} extra={extra} />;
}
