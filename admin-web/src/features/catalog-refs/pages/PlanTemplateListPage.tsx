/** Trang quản trị Giáo án mẫu (/plan-templates): lọc theo trạng thái, phân trang cursor và xoá mềm. */
import { PlusOutlined } from '@ant-design/icons';
import { Alert, Button, message, theme } from 'antd';
import { useCallback, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  DataTable,
  PageHeader,
  RequirePermission,
  useCursorPagination,
} from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { buildPlanTemplateColumns } from '../components/plan-template-columns';
import { PlanTemplateFilters } from '../components/PlanTemplateFilters';
import { useGoalTypes, usePlanTemplateList } from '../hooks';
import { parsePlanStatus } from '../plan-utils';
import type {
  PlanTemplateListParams,
  PlanTemplateStatus,
  PlanTemplateSummary,
} from '../types';

const LIST_BREADCRUMBS = [{ title: 'Danh mục' }, { title: 'Giáo án mẫu' }];
const EMPTY_LIST_TEXT = 'Chưa có giáo án mẫu nào';

function useStatusSyncedPagination(status: PlanTemplateStatus) {
  const pagination = useCursorPagination();
  const [trackedStatus, setTrackedStatus] = useState(status);

  // Đặt lại cursor ngay khi status trên URL đổi (chọn lọc hoặc Back/Forward).
  if (trackedStatus !== status) {
    setTrackedStatus(status);
    pagination.reset();
  }

  const isSynced = trackedStatus === status;
  return {
    cursor: isSynced ? pagination.cursor : null,
    hasPrev: isSynced ? pagination.hasPrev : false,
    goNext: pagination.goNext,
    goPrev: pagination.goPrev,
  };
}

function usePlanTemplateListState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const status = parsePlanStatus(searchParams.get('status'));
  const pagination = useStatusSyncedPagination(status);

  const queryParams = useMemo<PlanTemplateListParams>(
    () => ({ status, cursor: pagination.cursor ?? undefined }),
    [status, pagination.cursor],
  );

  const updateStatus = useCallback(
    (nextStatus: PlanTemplateStatus) => {
      const next = new URLSearchParams();
      next.set('status', nextStatus);
      setSearchParams(next);
    },
    [setSearchParams],
  );

  return { status, queryParams, pagination, updateStatus };
}

function usePlanTemplatePageHandlers(
  refetch: () => Promise<unknown>,
  updateStatus: (nextStatus: PlanTemplateStatus) => void,
) {
  const navigate = useNavigate();
  const [messageApi, messageContextHolder] = message.useMessage();
  const [actionError, setActionError] = useState<string | null>(null);

  const onStatusChange = useCallback(
    (nextStatus: PlanTemplateStatus) => {
      setActionError(null);
      updateStatus(nextStatus);
    },
    [updateStatus],
  );
  const onOpenCreate = useCallback(() => {
    setActionError(null);
    navigate('/plan-templates/new');
  }, [navigate]);
  const onOpenEdit = useCallback(
    (record: PlanTemplateSummary) => {
      setActionError(null);
      navigate(`/plan-templates/${record.id}/edit`);
    },
    [navigate],
  );
  const onActionSuccess = useCallback(
    (successMessage: string) => {
      void messageApi.success(successMessage);
    },
    [messageApi],
  );
  const onNotFound = useCallback(
    (errorMessage: string) => {
      setActionError(errorMessage);
      void refetch();
    },
    [refetch],
  );

  return {
    messageContextHolder,
    actionError,
    setActionError,
    onStatusChange,
    onOpenCreate,
    onOpenEdit,
    onActionSuccess,
    onNotFound,
  };
}

function AddPlanTemplateButton({
  isPrimary,
  onClick,
}: {
  isPrimary: boolean;
  onClick: () => void;
}) {
  return (
    <RequirePermission permission="plan_template:manage" fallback={null}>
      <Button
        type={isPrimary ? 'primary' : 'default'}
        icon={isPrimary ? <PlusOutlined aria-hidden="true" /> : undefined}
        onClick={onClick}
      >
        Thêm giáo án mẫu
      </Button>
    </RequirePermission>
  );
}

function PlanTemplateListAlert({
  actionError,
  onClose,
}: {
  actionError: string | null;
  onClose: () => void;
}) {
  const { token } = theme.useToken();
  if (!actionError) return null;
  return (
    <Alert
      type="error"
      role="alert"
      showIcon
      closable={{ onClose }}
      title={actionError}
      style={{ marginBottom: token.marginMD }}
    />
  );
}

export function PlanTemplateListPage() {
  const { status, queryParams, pagination, updateStatus } = usePlanTemplateListState();
  const listQuery = usePlanTemplateList(queryParams);
  const goalTypesQuery = useGoalTypes();
  const handlers = usePlanTemplatePageHandlers(listQuery.refetch, updateStatus);

  const goalTypeNameById = useMemo(
    () => new Map((goalTypesQuery.data?.data ?? []).map((item) => [item.id, item.name])),
    [goalTypesQuery.data],
  );

  const columns = useMemo(
    () =>
      buildPlanTemplateColumns({
        goalTypeNameById,
        onEdit: handlers.onOpenEdit,
        onActionSuccess: handlers.onActionSuccess,
        onActionError: handlers.setActionError,
        onNotFound: handlers.onNotFound,
      }),
    [
      goalTypeNameById,
      handlers.onActionSuccess,
      handlers.onNotFound,
      handlers.onOpenEdit,
      handlers.setActionError,
    ],
  );

  if (listQuery.isError && getErrorCode(listQuery.error) === 'permission_denied') {
    return <ForbiddenPage />;
  }

  const visibleError = listQuery.isError && !listQuery.isFetching ? listQuery.error : undefined;

  return (
    <div>
      {handlers.messageContextHolder}
      <PageHeader
        title="Giáo án mẫu"
        breadcrumbs={LIST_BREADCRUMBS}
        extra={<AddPlanTemplateButton isPrimary onClick={handlers.onOpenCreate} />}
      />
      <PlanTemplateFilters status={status} onStatusChange={handlers.onStatusChange} />
      <PlanTemplateListAlert
        actionError={handlers.actionError}
        onClose={() => handlers.setActionError(null)}
      />
      <DataTable<PlanTemplateSummary>
        rowKey="id"
        columns={columns}
        data={listQuery.data?.data}
        loading={listQuery.isPending || listQuery.isFetching}
        error={visibleError}
        onRetry={() => void listQuery.refetch()}
        emptyText={EMPTY_LIST_TEXT}
        emptyAction={<AddPlanTemplateButton isPrimary={false} onClick={handlers.onOpenCreate} />}
        hasPrev={pagination.hasPrev}
        pagination={listQuery.data?.pagination}
        onPrev={pagination.goPrev}
        onNext={() => pagination.goNext(listQuery.data?.pagination.next_cursor ?? null)}
        scrollX="max-content"
      />
    </div>
  );
}
