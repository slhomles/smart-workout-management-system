/** Trang quản trị Nhóm cơ (/muscle-groups): bảng cây không phân trang, tạo/sửa Drawer và xoá cứng. */
import { PlusOutlined } from '@ant-design/icons';
import { Alert, Button, message, theme } from 'antd';
import { useCallback, useMemo, useState } from 'react';
import { DataTable, PageHeader, RequirePermission } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import {
  buildMuscleGroupColumns,
  toMuscleGroupTreeRows,
  type MuscleGroupTreeRow,
} from '../components/muscle-group-columns';
import { MuscleGroupFormDrawer } from '../components/MuscleGroupFormDrawer';
import { useMuscleGroups } from '../hooks';

const LIST_BREADCRUMBS = [{ title: 'Danh mục' }, { title: 'Nhóm cơ' }];
const EMPTY_LIST_TEXT = 'Chưa có nhóm cơ nào';

interface DrawerState {
  isOpen: boolean;
  editingId: number | null;
}

const CLOSED_DRAWER: DrawerState = { isOpen: false, editingId: null };

function useMuscleGroupPageHandlers(refetch: () => Promise<unknown>) {
  const [messageApi, messageContextHolder] = message.useMessage();
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerState, setDrawerState] = useState<DrawerState>(CLOSED_DRAWER);

  const onOpenCreate = useCallback(() => {
    setActionError(null);
    setDrawerState({ isOpen: true, editingId: null });
  }, []);

  const onOpenEdit = useCallback((record: MuscleGroupTreeRow) => {
    setActionError(null);
    setDrawerState({ isOpen: true, editingId: record.id });
  }, []);

  const onCloseDrawer = useCallback(() => setDrawerState(CLOSED_DRAWER), []);

  const onActionSuccess = useCallback(
    (successMessage: string) => {
      void messageApi.success(successMessage);
    },
    [messageApi],
  );

  const onNotFound = useCallback(
    (errorMessage: string) => {
      setDrawerState(CLOSED_DRAWER);
      setActionError(errorMessage);
      void refetch();
    },
    [refetch],
  );

  return {
    messageContextHolder,
    actionError,
    setActionError,
    drawerState,
    onOpenCreate,
    onOpenEdit,
    onCloseDrawer,
    onActionSuccess,
    onNotFound,
  };
}

function AddMuscleGroupButton({
  isPrimary,
  onClick,
}: {
  isPrimary: boolean;
  onClick: () => void;
}) {
  return (
    <RequirePermission permission="muscle_group:manage" fallback={null}>
      <Button
        type={isPrimary ? 'primary' : 'default'}
        icon={isPrimary ? <PlusOutlined aria-hidden="true" /> : undefined}
        onClick={onClick}
      >
        Thêm nhóm cơ
      </Button>
    </RequirePermission>
  );
}

function MuscleGroupListAlert({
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

export function MuscleGroupListPage() {
  const listQuery = useMuscleGroups();
  const handlers = useMuscleGroupPageHandlers(listQuery.refetch);

  const treeData = useMemo(() => listQuery.data?.data ?? [], [listQuery.data?.data]);
  const treeRows = useMemo(() => toMuscleGroupTreeRows(treeData), [treeData]);

  const columns = useMemo(
    () =>
      buildMuscleGroupColumns({
        onEdit: handlers.onOpenEdit,
        onActionSuccess: handlers.onActionSuccess,
        onActionError: handlers.setActionError,
        onNotFound: handlers.onNotFound,
      }),
    [handlers.onActionSuccess, handlers.onNotFound, handlers.onOpenEdit, handlers.setActionError],
  );

  if (listQuery.isError && getErrorCode(listQuery.error) === 'permission_denied') {
    return <ForbiddenPage />;
  }

  const visibleError = listQuery.isError && !listQuery.isFetching ? listQuery.error : undefined;

  return (
    <div>
      {handlers.messageContextHolder}
      <PageHeader
        title="Nhóm cơ"
        breadcrumbs={LIST_BREADCRUMBS}
        extra={<AddMuscleGroupButton isPrimary onClick={handlers.onOpenCreate} />}
      />
      <MuscleGroupListAlert
        actionError={handlers.actionError}
        onClose={() => handlers.setActionError(null)}
      />
      <DataTable<MuscleGroupTreeRow>
        rowKey="id"
        columns={columns}
        data={treeRows}
        loading={listQuery.isPending || listQuery.isFetching}
        error={visibleError}
        onRetry={() => void listQuery.refetch()}
        emptyText={EMPTY_LIST_TEXT}
        emptyAction={<AddMuscleGroupButton isPrimary={false} onClick={handlers.onOpenCreate} />}
        scrollX="max-content"
      />
      <MuscleGroupFormDrawer
        open={handlers.drawerState.isOpen}
        editingId={handlers.drawerState.editingId}
        tree={treeData}
        onClose={handlers.onCloseDrawer}
        onSuccess={handlers.onActionSuccess}
        onNotFound={handlers.onNotFound}
      />
    </div>
  );
}
