/** Định nghĩa cột và chuẩn hoá dữ liệu cây cho bảng Nhóm cơ. */
import { Flex, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { MuscleGroup } from '../types';
import { MuscleGroupRowActions } from './MuscleGroupRowActions';

const EMPTY_CELL_VALUE = '—';

export type MuscleGroupTreeRow = Omit<MuscleGroup, 'children'> & {
  children?: MuscleGroupTreeRow[];
};

export interface BuildMuscleGroupColumnsOptions {
  onEdit: (record: MuscleGroupTreeRow) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

/** Bỏ key children ở nút lá để Ant Table không hiện nút mở rộng. */
export function toMuscleGroupTreeRows(nodes: readonly MuscleGroup[]): MuscleGroupTreeRow[] {
  return nodes.map((node) => {
    const { children, ...rest } = node;
    if (children.length === 0) {
      return rest;
    }
    return { ...rest, children: toMuscleGroupTreeRows(children) };
  });
}

function MuscleGroupNameCell({ record }: { record: MuscleGroupTreeRow }) {
  return (
    <Flex vertical>
      <Typography.Text strong>{record.name}</Typography.Text>
      {record.name_en ? (
        <Typography.Text type="secondary">{record.name_en}</Typography.Text>
      ) : null}
    </Flex>
  );
}

function OptionalTextCell({ value }: { value?: string | null }) {
  if (!value) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return <Typography.Text>{value}</Typography.Text>;
}

function RecoveryHoursCell({ hours }: { hours: number }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {hours} giờ
    </Typography.Text>
  );
}

function DisplayOrderCell({ order }: { order: number }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums' }}>{order}</Typography.Text>
  );
}

export function buildMuscleGroupColumns(
  options: BuildMuscleGroupColumnsOptions,
): ColumnsType<MuscleGroupTreeRow> {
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
      render: (_value: string, record: MuscleGroupTreeRow) => (
        <MuscleGroupNameCell record={record} />
      ),
    },
    {
      title: 'Vùng cơ thể',
      key: 'body_region',
      render: (_value: unknown, record: MuscleGroupTreeRow) => (
        <OptionalTextCell value={record.body_region?.name} />
      ),
    },
    {
      title: 'Khoá heatmap',
      dataIndex: 'heatmap_region_key',
      key: 'heatmap_region_key',
      render: (value: string | null) => <OptionalTextCell value={value} />,
    },
    {
      title: 'Phục hồi',
      dataIndex: 'base_recovery_hours',
      key: 'base_recovery_hours',
      align: 'right',
      render: (hours: number) => <RecoveryHoursCell hours={hours} />,
    },
    {
      title: 'Thứ tự',
      dataIndex: 'display_order',
      key: 'display_order',
      align: 'right',
      render: (order: number) => <DisplayOrderCell order={order} />,
    },
    {
      title: 'Thao tác',
      key: 'actions',
      render: (_value: unknown, record: MuscleGroupTreeRow) => (
        <MuscleGroupRowActions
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
