/** Drawer chi tiết nhật ký thao tác quản trị: thông tin chung và bảng thay đổi trước/sau chỉ render text. */
import { Descriptions, Drawer, Empty, Table, Typography, theme } from 'antd';
import type { DescriptionsItemType } from 'antd/es/descriptions';
import type { ColumnsType } from 'antd/es/table';
import type { CSSProperties } from 'react';
import { getActionLabel, getResourceTypeLabel } from '../labels';
import type { AuditChangeRow, AuditLog } from '../types';
import { formatAuditTime, formatChangeValue, toChangeRows } from '../utils';
import { ActorCell } from './AuditLogTable';

export type AuditLogDrawerProps = {
  log: AuditLog | null;
  open: boolean;
  onClose: () => void;
  afterOpenChange?: (isOpen: boolean) => void;
};

const EMPTY_VALUE = '—';

function formatActionWithCode(action: string): string {
  const label = getActionLabel(action);
  return label === action ? action : `${label} (${action})`;
}

function formatFallback(value: string | null): string {
  if (value === null) return EMPTY_VALUE;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : EMPTY_VALUE;
}

function ChangeValueCell({ value }: { value: unknown }) {
  const { token } = theme.useToken();
  return (
    <pre
      style={{
        margin: 0,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        fontFamily: token.fontFamilyCode,
        fontSize: token.fontSizeSM,
      }}
    >
      {formatChangeValue(value)}
    </pre>
  );
}

const CHANGE_COLUMNS: ColumnsType<AuditChangeRow> = [
  {
    title: 'Trường',
    dataIndex: 'field',
    key: 'field',
    render: (field: string) => <Typography.Text code>{field}</Typography.Text>,
  },
  {
    title: 'Trước',
    dataIndex: 'before',
    key: 'before',
    render: (value: unknown) => <ChangeValueCell value={value} />,
  },
  {
    title: 'Sau',
    dataIndex: 'after',
    key: 'after',
    render: (value: unknown) => <ChangeValueCell value={value} />,
  },
];

function buildDetailItems(log: AuditLog, codeStyle: CSSProperties): DescriptionsItemType[] {
  return [
    {
      key: 'created_at',
      label: 'Thời gian',
      children: (
        <Typography.Text style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatAuditTime(log.created_at)}
        </Typography.Text>
      ),
    },
    {
      key: 'actor',
      label: 'Người làm',
      children: <ActorCell actor={log.actor} />,
    },
    {
      key: 'action',
      label: 'Hành động',
      children: <Typography.Text>{formatActionWithCode(log.action)}</Typography.Text>,
    },
    {
      key: 'resource_type',
      label: 'Loại tài nguyên',
      children: <Typography.Text>{getResourceTypeLabel(log.resource_type)}</Typography.Text>,
    },
    {
      key: 'resource_id',
      label: 'Mã tài nguyên',
      children: (
        <Typography.Text style={log.resource_id ? codeStyle : undefined}>
          {formatFallback(log.resource_id)}
        </Typography.Text>
      ),
    },
    {
      key: 'ip_address',
      label: 'Địa chỉ IP',
      children: (
        <Typography.Text style={log.ip_address ? codeStyle : undefined}>
          {formatFallback(log.ip_address)}
        </Typography.Text>
      ),
    },
    {
      key: 'request_id',
      label: 'Request ID',
      children: (
        <Typography.Text style={log.request_id ? codeStyle : undefined}>
          {formatFallback(log.request_id)}
        </Typography.Text>
      ),
    },
  ];
}

function AuditLogChangesSection({ changes }: { changes: Record<string, unknown> }) {
  const { token } = theme.useToken();
  const rows = toChangeRows(changes);

  return (
    <section aria-label="Thay đổi" style={{ marginTop: token.marginLG }}>
      <Typography.Title
        level={2}
        style={{
          fontSize: token.fontSizeHeading5,
          marginTop: 0,
          marginBottom: token.marginSM,
        }}
      >
        Thay đổi
      </Typography.Title>
      {rows.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Không có thay đổi" />
      ) : (
        <Table
          rowKey="field"
          size="small"
          pagination={false}
          dataSource={rows}
          columns={CHANGE_COLUMNS}
          scroll={{ x: 'max-content' }}
        />
      )}
    </section>
  );
}

function AuditLogDetailContent({ log }: { log: AuditLog }) {
  const { token } = theme.useToken();
  const codeStyle: CSSProperties = {
    fontFamily: token.fontFamilyCode,
    wordBreak: 'break-all',
  };
  const items = buildDetailItems(log, codeStyle);

  return (
    <div>
      <Descriptions column={1} bordered size="small" items={items} />
      <AuditLogChangesSection changes={log.changes} />
    </div>
  );
}

export function AuditLogDrawer({ log, open, onClose, afterOpenChange }: AuditLogDrawerProps) {
  return (
    <Drawer
      title="Chi tiết nhật ký"
      open={open}
      onClose={onClose}
      afterOpenChange={afterOpenChange}
      size="large"
      destroyOnHidden
      closable={{ 'aria-label': 'Đóng' }}
      focusable={{ focusTriggerAfterClose: true, trap: true }}
    >
      {log ? <AuditLogDetailContent log={log} /> : null}
    </Drawer>
  );
}
