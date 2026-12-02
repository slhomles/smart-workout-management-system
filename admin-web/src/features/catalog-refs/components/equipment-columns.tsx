/** Định nghĩa cột bảng Thiết bị: mã, tên (kèm name_en), nhóm, từ đồng nghĩa, nhãn AI, cập nhật và thao tác. */
import { Flex, Tag, theme, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import type { EquipmentAdmin } from '../types';
import { splitAliases } from '../utils';
import { EquipmentRowActions } from './EquipmentRowActions';

const EMPTY_CELL_VALUE = '—';

export interface BuildEquipmentColumnsOptions {
  onEdit: (record: EquipmentAdmin) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

function formatUpdatedAt(value?: string): string {
  if (!value) return EMPTY_CELL_VALUE;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD/MM/YYYY HH:mm') : EMPTY_CELL_VALUE;
}

function EquipmentNameCell({ record }: { record: EquipmentAdmin }) {
  return (
    <Flex vertical>
      <Typography.Text strong>{record.name}</Typography.Text>
      {record.name_en ? (
        <Typography.Text type="secondary">{record.name_en}</Typography.Text>
      ) : null}
    </Flex>
  );
}

function AliasTagList({ items }: { items: readonly string[] }) {
  const { token } = theme.useToken();
  if (items.length === 0) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return (
    <Flex wrap="wrap" gap={token.marginXXS}>
      {items.map((item) => (
        <Tag key={item} style={{ marginInlineEnd: 0 }}>
          {item}
        </Tag>
      ))}
    </Flex>
  );
}

function UpdatedAtCell({ value }: { value?: string }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {formatUpdatedAt(value)}
    </Typography.Text>
  );
}

export function buildEquipmentColumns(
  options: BuildEquipmentColumnsOptions,
): ColumnsType<EquipmentAdmin> {
  return [
    {
      title: 'Mã',
      dataIndex: 'code',
      key: 'code',
      render: (code: string) => <Typography.Text>{code}</Typography.Text>,
    },
    {
      title: 'Tên',
      dataIndex: 'name',
      key: 'name',
      render: (_value: string, record: EquipmentAdmin) => <EquipmentNameCell record={record} />,
    },
    {
      title: 'Nhóm thiết bị',
      key: 'category',
      render: (_value: unknown, record: EquipmentAdmin) => record.category.name,
    },
    {
      title: 'Từ đồng nghĩa',
      key: 'synonyms',
      render: (_value: unknown, record: EquipmentAdmin) => (
        <AliasTagList items={splitAliases(record.aliases).synonyms} />
      ),
    },
    {
      title: 'Nhãn AI',
      key: 'ai_labels',
      render: (_value: unknown, record: EquipmentAdmin) => (
        <AliasTagList items={splitAliases(record.aliases).aiLabels} />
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
      render: (_value: unknown, record: EquipmentAdmin) => (
        <EquipmentRowActions
          record={record}
          onEdit={options.onEdit}
          onActionSuccess={options.onActionSuccess}
          onActionError={options.onActionError}
          onNotFound={options.onNotFound}
        />
      ),
    },
  ];
}
