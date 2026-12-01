/** Thanh bộ lọc danh sách job phân tích video, đồng bộ với query string trên URL. */
import { Button, Col, DatePicker, Flex, Row, Select, theme } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import type { ReactNode } from 'react';
import { STATUS_META } from '@/components/common';
import type { AiJobFilters as AiJobFilterValues, JobStatus } from '../types';
import { isJobStatus, isValidIsoDate, JOB_STATUSES } from '../utils';

export type AiJobFiltersProps = {
  filters: AiJobFilterValues;
  onFilterChange: (patch: AiJobFilterValues) => void;
  onClear: () => void;
};

type FilterFieldProps = {
  htmlFor: string;
  label: string;
  children: ReactNode;
};

type StatusFilterSelectProps = {
  value?: JobStatus;
  onChange: (value?: JobStatus) => void;
};

type DateRangeFilterFieldProps = {
  from?: string;
  to?: string;
  onChange: (patch: Pick<AiJobFilterValues, 'from' | 'to'>) => void;
};

const STATUS_FIELD_ID = 'ai-job-filter-status';
const DATE_RANGE_FIELD_ID = 'ai-job-filter-date-range';
const ALL_STATUS_VALUE = '' as const;

type StatusOptionValue = JobStatus | typeof ALL_STATUS_VALUE;

const STATUS_OPTIONS: Array<{ value: StatusOptionValue; label: string }> = [
  { value: ALL_STATUS_VALUE, label: 'Tất cả trạng thái' },
  ...JOB_STATUSES.map((status) => ({
    value: status,
    label: STATUS_META[status]?.label ?? status,
  })),
];

function toDayjsDate(isoDate?: string): Dayjs | null {
  if (!isoDate || !isValidIsoDate(isoDate)) return null;
  return dayjs(isoDate);
}

function FilterField({ htmlFor, label, children }: FilterFieldProps) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXXS}>
      <label
        htmlFor={htmlFor}
        style={{
          color: token.colorText,
          fontSize: token.fontSize,
          fontWeight: token.fontWeightStrong,
        }}
      >
        {label}
      </label>
      {children}
    </Flex>
  );
}

function StatusFilterSelect({ value, onChange }: StatusFilterSelectProps) {
  return (
    <FilterField htmlFor={STATUS_FIELD_ID} label="Trạng thái">
      <Select<StatusOptionValue>
        id={STATUS_FIELD_ID}
        style={{ width: '100%' }}
        value={value ?? ALL_STATUS_VALUE}
        options={STATUS_OPTIONS}
        onChange={(nextValue) => onChange(isJobStatus(nextValue) ? nextValue : undefined)}
      />
    </FilterField>
  );
}

function DateRangeFilterField({ from, to, onChange }: DateRangeFilterFieldProps) {
  const rangeValue: [Dayjs | null, Dayjs | null] = [toDayjsDate(from), toDayjsDate(to)];

  const handleRangeChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates || (!dates[0] && !dates[1])) {
      onChange({ from: undefined, to: undefined });
      return;
    }
    onChange({
      from: dates[0]?.format('YYYY-MM-DD'),
      to: dates[1]?.format('YYYY-MM-DD'),
    });
  };

  return (
    <FilterField htmlFor={DATE_RANGE_FIELD_ID} label="Khoảng ngày tạo">
      <DatePicker.RangePicker
        id={DATE_RANGE_FIELD_ID}
        style={{ width: '100%' }}
        format="DD/MM/YYYY"
        placeholder={['Từ ngày', 'Đến ngày']}
        allowClear
        value={rangeValue}
        onChange={handleRangeChange}
      />
    </FilterField>
  );
}

export function AiJobFilters({ filters, onFilterChange, onClear }: AiJobFiltersProps) {
  const { token } = theme.useToken();

  return (
    <div role="search" aria-label="Bộ lọc job phân tích video" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]} align="bottom">
        <Col xs={24} sm={12} md={8} lg={6}>
          <StatusFilterSelect
            value={filters.status}
            onChange={(status) => onFilterChange({ status })}
          />
        </Col>

        <Col xs={24} sm={12} md={10} lg={8}>
          <DateRangeFilterField
            from={filters.from}
            to={filters.to}
            onChange={(range) => onFilterChange(range)}
          />
        </Col>

        <Col xs={24} sm={24} md={6} lg={4}>
          <Button onClick={onClear}>Xoá bộ lọc</Button>
        </Col>
      </Row>
    </div>
  );
}
