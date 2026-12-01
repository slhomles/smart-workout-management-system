/** Khối hồ sơ người dùng (h2 Hồ sơ + Descriptions) trên trang chi tiết. */
import { Card, Descriptions, theme, Typography, type DescriptionsProps } from 'antd';
import dayjs from 'dayjs';
import { StatusTag } from '@/components/common';
import { getUserStatusLabel } from '../labels';
import type { UserAdminOut } from '../types';

export type UserProfileCardProps = {
  user: UserAdminOut;
};

const EMPTY_VALUE = '—';

function formatDateTime(value: string | null): string {
  if (!value) return EMPTY_VALUE;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD/MM/YYYY HH:mm') : value;
}

function renderTextValue(value: string | null) {
  if (!value) {
    return <Typography.Text type="secondary">{EMPTY_VALUE}</Typography.Text>;
  }
  return <Typography.Text>{value}</Typography.Text>;
}

function renderDateTimeValue(value: string | null) {
  const formatted = formatDateTime(value);
  if (!value) {
    return <Typography.Text type="secondary">{formatted}</Typography.Text>;
  }
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums' }}>{formatted}</Typography.Text>
  );
}

function buildProfileItems(user: UserAdminOut): DescriptionsProps['items'] {
  return [
    {
      key: 'email',
      label: 'Email',
      children: (
        <Typography.Text style={{ wordBreak: 'break-word' }}>{user.email}</Typography.Text>
      ),
    },
    {
      key: 'display_name',
      label: 'Tên hiển thị',
      children: renderTextValue(user.display_name),
    },
    {
      key: 'full_name',
      label: 'Họ tên',
      children: renderTextValue(user.full_name),
    },
    {
      key: 'status',
      label: 'Trạng thái',
      children: <StatusTag status={user.status} label={getUserStatusLabel(user.status)} />,
    },
    {
      key: 'locale',
      label: 'Ngôn ngữ',
      children: renderTextValue(user.locale),
    },
    {
      key: 'timezone',
      label: 'Múi giờ',
      children: renderTextValue(user.timezone),
    },
    {
      key: 'unit_system',
      label: 'Đơn vị',
      children: renderTextValue(user.unit_system),
    },
    {
      key: 'email_verified_at',
      label: 'Email xác thực lúc',
      children: renderDateTimeValue(user.email_verified_at),
    },
    {
      key: 'locked_until',
      label: 'Khoá đến',
      children: renderDateTimeValue(user.locked_until),
    },
    {
      key: 'created_at',
      label: 'Ngày tạo',
      children: renderDateTimeValue(user.created_at),
    },
  ];
}

export function UserProfileCard({ user }: UserProfileCardProps) {
  const { token } = theme.useToken();

  return (
    <Card>
      <Typography.Title level={2} style={{ marginTop: 0, marginBottom: token.marginMD }}>
        Hồ sơ
      </Typography.Title>
      <Descriptions bordered column={{ xs: 1, md: 2 }} items={buildProfileItems(user)} />
    </Card>
  );
}
