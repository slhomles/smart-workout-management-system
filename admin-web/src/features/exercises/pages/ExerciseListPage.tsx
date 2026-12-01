/** Trang danh sách bài tập (/exercises): lọc đồng bộ URL, phân trang cursor, thao tác hàng và xử lý 403. */
import { PlusOutlined } from '@ant-design/icons';
import { Alert, Button, Flex, message, theme, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import {
  DataTable,
  PageHeader,
  RequirePermission,
  StatusTag,
  useCursorPagination,
} from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { ExerciseFilters } from '../components/ExerciseFilters';
import { ExerciseRowActions } from '../components/ExerciseRowActions';
import { useAllEquipment, useExercisesList, useMuscleGroups } from '../hooks';
import type { ExerciseListFilters, ExerciseListItem } from '../types';
import {
  buildExerciseListParams,
  buildExerciseListSearchParams,
  getCategoryLabel,
  parseExerciseListFilters,
} from '../utils';

const EMPTY_CELL_VALUE = '—';
const EMPTY_LIST_TEXT = 'Chưa có bài tập nào';
const LIST_BREADCRUMBS = [{ title: 'Danh mục' }, { title: 'Bài tập' }];

function useFilterSyncedPagination(filterKey: string) {
  const pagination = useCursorPagination();
  const [trackedKey, setTrackedKey] = useState(filterKey);

  // Khi bộ lọc trên URL đổi (thay đổi filter hoặc bấm Back/Forward), đặt lại cursor ngay trong lần render này.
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

function useExerciseListQueryState() {
  const [searchParams, setSearchParams] = useSearchParams();
  const searchKey = searchParams.toString();

  const filters = useMemo(
    () => parseExerciseListFilters(new URLSearchParams(searchKey)),
    [searchKey],
  );
  const filterKey = useMemo(
    () => buildExerciseListSearchParams(filters).toString(),
    [filters],
  );
  const pagination = useFilterSyncedPagination(filterKey);
  const queryParams = useMemo(
    () => buildExerciseListParams({ ...filters, cursor: pagination.cursor }),
    [filters, pagination.cursor],
  );

  const updateFilters = useCallback(
    (nextFilters: ExerciseListFilters) => {
      setSearchParams(buildExerciseListSearchParams(nextFilters));
    },
    [setSearchParams],
  );

  return { filters, queryParams, pagination, updateFilters };
}

function formatUpdatedAt(value?: string): string {
  if (!value) return EMPTY_CELL_VALUE;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD/MM/YYYY HH:mm') : EMPTY_CELL_VALUE;
}

function ExerciseNameCell({ record }: { record: ExerciseListItem }) {
  return (
    <Flex vertical>
      <Link to={`/exercises/${record.id}/edit`}>{record.name}</Link>
      {record.name_en ? (
        <Typography.Text type="secondary">{record.name_en}</Typography.Text>
      ) : null}
    </Flex>
  );
}

function SlugCell({ slug }: { slug: string }) {
  return (
    <Tooltip placement="topLeft" title={slug}>
      <Typography.Text>{slug}</Typography.Text>
    </Tooltip>
  );
}

function UpdatedAtCell({ value }: { value?: string }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {formatUpdatedAt(value)}
    </Typography.Text>
  );
}

function AddExerciseButton({
  isPrimary,
  onClick,
}: {
  isPrimary: boolean;
  onClick: () => void;
}) {
  return (
    <RequirePermission permission="exercise:create" fallback={null}>
      <Button
        type={isPrimary ? 'primary' : 'default'}
        icon={isPrimary ? <PlusOutlined aria-hidden="true" /> : undefined}
        onClick={onClick}
      >
        Thêm bài tập
      </Button>
    </RequirePermission>
  );
}

interface BuildColumnsOptions {
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: () => void;
}

function buildExerciseColumns(options: BuildColumnsOptions): ColumnsType<ExerciseListItem> {
  return [
    {
      title: 'Tên bài tập',
      dataIndex: 'name',
      key: 'name',
      render: (_value: string, record: ExerciseListItem) => <ExerciseNameCell record={record} />,
    },
    {
      title: 'Slug',
      dataIndex: 'slug',
      key: 'slug',
      ellipsis: { showTitle: false },
      render: (slug: string) => <SlugCell slug={slug} />,
    },
    {
      title: 'Phân loại',
      dataIndex: 'category',
      key: 'category',
      render: (category: ExerciseListItem['category']) => getCategoryLabel(category),
    },
    {
      title: 'Độ khó',
      dataIndex: 'difficulty_name',
      key: 'difficulty_name',
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status: ExerciseListItem['status']) => (
        <StatusTag status={status ?? 'published'} />
      ),
    },
    {
      title: 'Cập nhật',
      dataIndex: 'updated_at',
      key: 'updated_at',
      align: 'right',
      render: (value?: string) => <UpdatedAtCell value={value} />,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_value: unknown, record: ExerciseListItem) => (
        <ExerciseRowActions
          record={record}
          onActionSuccess={options.onActionSuccess}
          onActionError={options.onActionError}
          onNotFound={options.onNotFound}
        />
      ),
    },
  ];
}

interface ExerciseListAlertProps {
  actionError: string | null;
  onClose: () => void;
}

function ExerciseListAlert({ actionError, onClose }: ExerciseListAlertProps) {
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

function useExerciseReferenceData() {
  const muscleGroupsQuery = useMuscleGroups();
  const equipmentQuery = useAllEquipment();
  return {
    muscleGroups: muscleGroupsQuery.data ?? [],
    equipment: equipmentQuery.data ?? [],
    isLoading: muscleGroupsQuery.isPending || equipmentQuery.isPending,
  };
}

function getVisibleTableError(isError: boolean, isFetching: boolean, error: unknown): unknown {
  return isError && !isFetching ? error : undefined;
}

export function ExerciseListPage() {
  const navigate = useNavigate();
  const [messageApi, messageContextHolder] = message.useMessage();
  const [actionError, setActionError] = useState<string | null>(null);

  const { filters, queryParams, pagination, updateFilters } = useExerciseListQueryState();
  const listQuery = useExercisesList(queryParams);
  const { refetch } = listQuery;
  const referenceData = useExerciseReferenceData();

  const handleFiltersChange = useCallback(
    (nextFilters: ExerciseListFilters) => {
      setActionError(null);
      updateFilters(nextFilters);
    },
    [updateFilters],
  );
  const handleActionSuccess = useCallback(
    (successMessage: string) => {
      void messageApi.success(successMessage);
    },
    [messageApi],
  );
  const handleRefetch = useCallback(() => {
    void refetch();
  }, [refetch]);
  const handleNavigateCreate = useCallback(() => {
    navigate('/exercises/new');
  }, [navigate]);
  const columns = useMemo(
    () =>
      buildExerciseColumns({
        onActionSuccess: handleActionSuccess,
        onActionError: setActionError,
        onNotFound: handleRefetch,
      }),
    [handleActionSuccess, handleRefetch],
  );

  if (listQuery.isError && getErrorCode(listQuery.error) === 'permission_denied') {
    return <ForbiddenPage />;
  }

  return (
    <div>
      {messageContextHolder}
      <PageHeader
        title="Bài tập"
        breadcrumbs={LIST_BREADCRUMBS}
        extra={<AddExerciseButton isPrimary onClick={handleNavigateCreate} />}
      />
      <ExerciseFilters
        filters={filters}
        muscleGroups={referenceData.muscleGroups}
        equipment={referenceData.equipment}
        loadingRefs={referenceData.isLoading}
        onChange={handleFiltersChange}
      />
      <ExerciseListAlert actionError={actionError} onClose={() => setActionError(null)} />
      <DataTable<ExerciseListItem>
        rowKey="id"
        columns={columns}
        data={listQuery.data?.data}
        loading={listQuery.isPending || listQuery.isFetching}
        error={getVisibleTableError(listQuery.isError, listQuery.isFetching, listQuery.error)}
        onRetry={handleRefetch}
        emptyText={EMPTY_LIST_TEXT}
        emptyAction={<AddExerciseButton isPrimary={false} onClick={handleNavigateCreate} />}
        hasPrev={pagination.hasPrev}
        pagination={listQuery.data?.pagination}
        onPrev={pagination.goPrev}
        onNext={() => pagination.goNext(listQuery.data?.pagination.next_cursor ?? null)}
        scrollX="max-content"
      />
    </div>
  );
}
