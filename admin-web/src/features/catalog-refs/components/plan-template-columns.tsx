/** Định nghĩa cột bảng Giáo án mẫu: tên (link sửa), mục tiêu, độ khó, số buổi, số tuần, trạng thái, cập nhật và thao tác. */
import { Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { Link } from 'react-router';
import { StatusTag } from '@/components/common';
import { PLAN_STATUS_LABELS } from '../constants';
import type { PlanTemplateStatus, PlanTemplateSummary } from '../types';
import { PlanTemplateRowActions } from './PlanTemplateRowActions';

const EMPTY_CELL_VALUE = '—';
const VI_NUMBER_FORMATTER = new Intl.NumberFormat('vi-VN');

export interface BuildPlanTemplateColumnsOptions {
  goalTypeNameById: ReadonlyMap<number, string>;
  onEdit: (record: PlanTemplateSummary) => void;
  onActionSuccess: (successMessage: string) => void;
  onActionError: (errorMessage: string | null) => void;
  onNotFound: (errorMessage: string) => void;
}

function formatUpdatedAt(value?: string): string {
  if (!value) return EMPTY_CELL_VALUE;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.format('DD/MM/YYYY HH:mm') : EMPTY_CELL_VALUE;
}

function TextOrDash({ value }: { value?: string | null }) {
  if (!value) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return <Typography.Text>{value}</Typography.Text>;
}

function NumericCell({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined) {
    return <Typography.Text type="secondary">{EMPTY_CELL_VALUE}</Typography.Text>;
  }
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums' }}>
      {VI_NUMBER_FORMATTER.format(value)}
    </Typography.Text>
  );
}

function UpdatedAtCell({ value }: { value?: string }) {
  return (
    <Typography.Text style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
      {formatUpdatedAt(value)}
    </Typography.Text>
  );
}

export function buildPlanTemplateColumns(
  options: BuildPlanTemplateColumnsOptions,
): ColumnsType<PlanTemplateSummary> {
  return [
    {
      title: 'Tên',
      dataIndex: 'name',
      key: 'name',
      render: (_value: string, record: PlanTemplateSummary) => (
        <Link to={`/plan-templates/${record.id}/edit`}>{record.name}</Link>
      ),
    },
    {
      title: 'Mục tiêu',
      key: 'goal_type',
      render: (_value: unknown, record: PlanTemplateSummary) => {
        const goalName =
          record.goal_type_id !== null
            ? options.goalTypeNameById.get(record.goal_type_id)
            : undefined;
        return <TextOrDash value={goalName} />;
      },
    },
    {
      title: 'Độ khó',
      key: 'difficulty',
      render: (_value: unknown, record: PlanTemplateSummary) => (
        <TextOrDash value={record.difficulty?.name} />
      ),
    },
    {
      title: 'Số buổi',
      dataIndex: 'day_count',
      key: 'day_count',
      align: 'right',
      render: (value: number) => <NumericCell value={value} />,
    },
    {
      title: 'Số tuần',
      dataIndex: 'duration_weeks',
      key: 'duration_weeks',
      align: 'right',
      render: (value: number | null) => <NumericCell value={value} />,
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      key: 'status',
      render: (status: PlanTemplateStatus) => (
        <StatusTag status={status} label={PLAN_STATUS_LABELS[status]} />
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
      render: (_value: unknown, record: PlanTemplateSummary) => (
        <PlanTemplateRowActions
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
