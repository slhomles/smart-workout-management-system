/** Bảng dữ liệu bọc Ant Design Table: đủ 4 trạng thái và phân trang cursor (không tổng/số trang). */
import { LeftOutlined, RightOutlined } from '@ant-design/icons';
import { Button, Empty, Flex, Table, theme, type TableProps } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { ReactNode } from 'react';
import type { Pagination } from '@/types/api';
import { ErrorState } from './ErrorState';

export type DataTableProps<T extends object> = {
  rowKey: NonNullable<TableProps<T>['rowKey']>;
  columns: ColumnsType<T>;
  data?: T[];
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  emptyText?: string;
  emptyAction?: ReactNode;
  hasPrev?: boolean;
  hasNext?: boolean;
  pagination?: Pagination;
  onPrev?: () => void;
  onNext?: () => void;
  scrollX?: number | string;
};

const DEFAULT_EMPTY_TEXT = 'Chưa có dữ liệu';

type CursorPaginationBarProps = {
  hasPrev?: boolean;
  hasNext?: boolean;
  pagination?: Pagination;
  isLoading: boolean;
  onPrev?: () => void;
  onNext?: () => void;
};

function CursorPaginationBar(props: CursorPaginationBarProps) {
  const { token } = theme.useToken();
  const hasControls = Boolean(props.onPrev || props.onNext || props.pagination);
  if (!hasControls) return null;

  const isNextEnabled = Boolean(props.hasNext ?? props.pagination?.has_more);

  return (
    <Flex justify="flex-end" gap={token.marginSM} style={{ marginTop: token.marginMD }}>
      <Button
        icon={<LeftOutlined aria-hidden="true" />}
        disabled={!props.hasPrev || props.isLoading}
        onClick={props.onPrev}
      >
        Trang trước
      </Button>
      <Button
        icon={<RightOutlined aria-hidden="true" />}
        iconPlacement="end"
        disabled={!isNextEnabled || props.isLoading}
        onClick={props.onNext}
      >
        Trang sau
      </Button>
    </Flex>
  );
}

export function DataTable<T extends object>(props: DataTableProps<T>) {
  if (props.error) {
    return <ErrorState error={props.error} onRetry={props.onRetry} />;
  }

  const isLoading = Boolean(props.loading);

  return (
    <div>
      <Table
        rowKey={props.rowKey}
        columns={props.columns}
        dataSource={props.data ?? []}
        loading={isLoading}
        pagination={false}
        scroll={{ x: props.scrollX ?? 'max-content' }}
        locale={{
          emptyText: (
            <Empty description={props.emptyText ?? DEFAULT_EMPTY_TEXT}>{props.emptyAction}</Empty>
          ),
        }}
      />
      <CursorPaginationBar
        hasPrev={props.hasPrev}
        hasNext={props.hasNext}
        pagination={props.pagination}
        isLoading={isLoading}
        onPrev={props.onPrev}
        onNext={props.onNext}
      />
    </div>
  );
}
