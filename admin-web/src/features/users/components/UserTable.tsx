/** Bảng danh sách người dùng dùng DataTable chung với phân trang cursor. */
import { Flex, Tag, theme, Tooltip, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Link } from 'react-router';
import { DataTable, StatusTag } from '@/components/common';
import type { Pagination } from '@/types/api';
import { getRoleLabel, getUserStatusLabel } from '../labels';
import type { UserAdminOut, UserStatus } from '../types';

export type UserTableProps = {
  data?: UserAdminOut[];
  loading: boolean;
  error?: unknown;
  onRetry: () => void;
  hasPrev: boolean;
  pagination?: Pagination;
  onPrev: () => void;
  onNext: () => void;
};

const EMPTY_USERS_TEXT = 'Không có người dùng nào';
const EMPTY_CELL_VALUE = '—';

function formatCreatedAt(value: string): string {
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD/MM/YYYY HH:mm') : value;
}

function EmailCell({ user }: { user: UserAdminOut }) {
  return (
    <Tooltip placement="topLeft" title={user.email}>
      <Link to={`/users/${user.id}`}>{user.email}</Link>
    </Tooltip>
  );
}

function DisplayNameCell({ displayName }: { displayName: string | null }) {
  if (!displayName) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return <Typography.Text>{displayName}</Typography.Text>;
}

function RolesCell({ roles }: { roles: string[] }) {
  const { token } = theme.useToken();
  if (roles.length === 0) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return (
    <Flex wrap="wrap" gap={token.marginXXS}>
      {roles.map((role) => (
        <Tag key={role}>{getRoleLabel(role)}</Tag>
      ))}
    </Flex>
  );
}

function CreatedAtCell({ value }: { value: string }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {formatCreatedAt(value)}
    </Typography.Text>
  );
}

const USER_COLUMNS: ColumnsType<UserAdminOut> = [
  {
    title: 'Email',
    dataIndex: 'email',
    key: 'email',
    ellipsis: { showTitle: false },
    render: (_value: string, record: UserAdminOut) => <EmailCell user={record} />,
  },
  {
    title: 'Tên hiển thị',
    dataIndex: 'display_name',
    key: 'display_name',
    render: (value: string | null) => <DisplayNameCell displayName={value} />,
  },
  {
    title: 'Vai trò',
    dataIndex: 'roles',
    key: 'roles',
    render: (roles: string[]) => <RolesCell roles={roles} />,
  },
  {
    title: 'Trạng thái',
    dataIndex: 'status',
    key: 'status',
    render: (status: UserStatus) => (
      <StatusTag status={status} label={getUserStatusLabel(status)} />
    ),
  },
  {
    title: 'Ngày tạo',
    dataIndex: 'created_at',
    key: 'created_at',
    align: 'right',
    render: (value: string) => <CreatedAtCell value={value} />,
  },
];

export function UserTable({
  data,
  loading,
  error,
  onRetry,
  hasPrev,
  pagination,
  onPrev,
  onNext,
}: UserTableProps) {
  return (
    <DataTable
      rowKey="id"
      columns={USER_COLUMNS}
      data={data}
      loading={loading}
      error={error}
      onRetry={onRetry}
      emptyText={EMPTY_USERS_TEXT}
      hasPrev={hasPrev}
      pagination={pagination}
      onPrev={onPrev}
      onNext={onNext}
      scrollX="max-content"
    />
  );
}
