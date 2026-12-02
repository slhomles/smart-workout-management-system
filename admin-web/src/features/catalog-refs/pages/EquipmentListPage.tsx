/** Trang quản trị Thiết bị (/equipment): lọc theo nhóm, phân trang cursor, tạo/sửa Drawer và xoá mềm. */
import { PlusOutlined } from '@ant-design/icons';
import { Alert, Button, message, theme } from 'antd';
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  DataTable,
  PageHeader,
  RequirePermission,
  useCursorPagination,
} from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { buildEquipmentColumns } from '../components/equipment-columns';
import { EquipmentFilters } from '../components/EquipmentFilters';
import { EquipmentFormDrawer } from '../components/EquipmentFormDrawer';
import { useEquipmentList } from '../hooks';
import type { EquipmentAdmin, EquipmentListParams } from '../types';

const LIST_BREADCRUMBS = [{ title: 'Danh mục' }, { title: 'Thiết bị' }];
const EMPTY_LIST_TEXT = 'Chưa có thiết bị nào';
const POSITIVE_INT_PATTERN = /^\d+$/;

interface DrawerState {
  isOpen: boolean;
  editingId: number | null;
}

const CLOSED_DRAWER: DrawerState = { isOpen: false, editingId: null };

function parseCategoryIdParam(raw: string | null): number | undefined {
  if (!raw || !POSITIVE_INT_PATTERN.test(raw)) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

function useCategorySyncedPagination(filterKey: string) {
  const pagination = useCursorPagination();
  const [trackedKey, setTrackedKey] = useState(filterKey);

  // Đặt lại cursor ngay khi category_id trên URL đổi (chọn lọc hoặc Back/Forward).
  if (trackedKey !== filterKey) {
    setTrackedKey(filterKey);
    pagination.reset();
  }

  const isSynced = trackedKey === filterKey;
  return {
    cursor: isSynced ? pagination.cursor : null,
    hasPrev: isSynced ? pagination.hasPrev : false,
    goNext: pagination.goNext,
    goPrev: pagination.goPrev,
  };
}

function useEquipmentListState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const categoryId = parseCategoryIdParam(searchParams.get('category_id'));
  const filterKey = categoryId !== undefined ? String(categoryId) : '';
  const pagination = useCategorySyncedPagination(filterKey);

  const queryParams = useMemo<EquipmentListParams>(
    () => ({ category_id: categoryId, cursor: pagination.cursor ?? undefined }),
    [categoryId, pagination.cursor],
  );

  const updateCategory = useCallback(
    (nextCategoryId: number | undefined) => {
      const next = new URLSearchParams();
      if (nextCategoryId !== undefined) {
        next.set('category_id', String(nextCategoryId));
      }
      setSearchParams(next);
    },
    [setSearchParams],
  );

  return { categoryId, queryParams, pagination, updateCategory };
}

function useEquipmentPageHandlers(
  refetch: () => Promise<unknown>,
  updateCategory: (nextCategoryId: number | undefined) => void,
) {
  const [messageApi, messageContextHolder] = message.useMessage();
  const [actionError, setActionError] = useState<string | null>(null);
  const [drawerState, setDrawerState] = useState<DrawerState>(CLOSED_DRAWER);

  const onCategoryChange = useCallback(
    (nextCategoryId: number | undefined) => {
      setActionError(null);
      updateCategory(nextCategoryId);
    },
    [updateCategory],
  );
  const onOpenCreate = useCallback(() => {
    setActionError(null);
    setDrawerState({ isOpen: true, editingId: null });
  }, []);
  const onOpenEdit = useCallback((record: EquipmentAdmin) => {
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
    onCategoryChange,
    onOpenCreate,
    onOpenEdit,
    onCloseDrawer,
    onActionSuccess,
    onNotFound,
  };
}

function AddEquipmentButton({ isPrimary, onClick }: { isPrimary: boolean; onClick: () => void }) {
  return (
    <RequirePermission permission="equipment:manage" fallback={null}>
      <Button
        type={isPrimary ? 'primary' : 'default'}
        icon={isPrimary ? <PlusOutlined aria-hidden="true" /> : undefined}
        onClick={onClick}
      >
        Thêm thiết bị
      </Button>
    </RequirePermission>
  );
}

function EquipmentListAlert({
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

export function EquipmentListPage() {
  const { categoryId, queryParams, pagination, updateCategory } = useEquipmentListState();
  const listQuery = useEquipmentList(queryParams);
  const handlers = useEquipmentPageHandlers(listQuery.refetch, updateCategory);

  const columns = useMemo(
    () =>
      buildEquipmentColumns({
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
        title="Thiết bị"
        breadcrumbs={LIST_BREADCRUMBS}
        extra={<AddEquipmentButton isPrimary onClick={handlers.onOpenCreate} />}
      />
      <EquipmentFilters categoryId={categoryId} onCategoryChange={handlers.onCategoryChange} />
      <EquipmentListAlert
        actionError={handlers.actionError}
        onClose={() => handlers.setActionError(null)}
      />
      <DataTable<EquipmentAdmin>
        rowKey="id"
        columns={columns}
        data={listQuery.data?.data}
        loading={listQuery.isPending || listQuery.isFetching}
        error={visibleError}
        onRetry={() => void listQuery.refetch()}
        emptyText={EMPTY_LIST_TEXT}
        emptyAction={<AddEquipmentButton isPrimary={false} onClick={handlers.onOpenCreate} />}
        hasPrev={pagination.hasPrev}
        pagination={listQuery.data?.pagination}
        onPrev={pagination.goPrev}
        onNext={() => pagination.goNext(listQuery.data?.pagination.next_cursor ?? null)}
        scrollX="max-content"
      />
      <EquipmentFormDrawer
        open={handlers.drawerState.isOpen}
        editingId={handlers.drawerState.editingId}
        onClose={handlers.onCloseDrawer}
        onSuccess={handlers.onActionSuccess}
        onNotFound={handlers.onNotFound}
      />
    </div>
  );
}
