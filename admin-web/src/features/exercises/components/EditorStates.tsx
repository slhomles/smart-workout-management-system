/** Các trạng thái tải/lỗi/404 và phần đầu trang cho ExerciseEditorPage. */
import { Alert, Card, Result, Skeleton, Space, theme } from 'antd';
import { Link } from 'react-router';
import { ErrorState, PageHeader, StatusTag } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import type { ExerciseAdminResponse } from '../types';
import { EditorActions } from './EditorActions';

export function ExerciseNotFoundState() {
  return (
    <div>
      <PageHeader
        title="Không tìm thấy bài tập"
        breadcrumbs={[
          { title: 'Danh mục' },
          { title: 'Bài tập', path: '/exercises' },
          { title: 'Không tìm thấy' },
        ]}
      />
      <Result
        status="404"
        subTitle="Bài tập không tồn tại hoặc đã bị xoá."
        extra={<Link to="/exercises">Quay lại danh sách</Link>}
      />
    </div>
  );
}

export function ExerciseLoadingState() {
  return (
    <div aria-busy="true">
      <Card>
        <Skeleton active paragraph={{ rows: 8 }} />
      </Card>
    </div>
  );
}

export function ExerciseDetailErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const code = getErrorCode(error);
  if (code === 'exercise_not_found') return <ExerciseNotFoundState />;
  if (code === 'permission_denied') return <ForbiddenPage />;
  return (
    <div>
      <PageHeader
        title="Chỉnh sửa bài tập"
        breadcrumbs={[
          { title: 'Danh mục' },
          { title: 'Bài tập', path: '/exercises' },
          { title: 'Lỗi tải dữ liệu' },
        ]}
      />
      <ErrorState error={error} onRetry={onRetry} />
    </div>
  );
}

export function EditorErrorAlert({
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

export interface EditorHeaderProps {
  isCreateMode: boolean;
  exercise?: ExerciseAdminResponse;
  onActionSuccess: (messageText: string) => void;
  onDeleteSuccess: (messageText: string) => void;
  onActionError: (errorMessage: string | null) => void;
}

export function EditorHeader({
  isCreateMode,
  exercise,
  onActionSuccess,
  onDeleteSuccess,
  onActionError,
}: EditorHeaderProps) {
  const pageTitle = isCreateMode ? 'Thêm bài tập' : (exercise?.name ?? 'Chỉnh sửa bài tập');
  const breadcrumbs = [
    { title: 'Danh mục' },
    { title: 'Bài tập', path: '/exercises' },
    { title: pageTitle },
  ];
  const extra = exercise ? (
    <Space size="small" wrap>
      <StatusTag status={exercise.status} />
      <EditorActions
        exercise={exercise}
        onActionSuccess={onActionSuccess}
        onDeleteSuccess={onDeleteSuccess}
        onActionError={onActionError}
      />
    </Space>
  ) : undefined;

  return <PageHeader title={pageTitle} breadcrumbs={breadcrumbs} extra={extra} />;
}
