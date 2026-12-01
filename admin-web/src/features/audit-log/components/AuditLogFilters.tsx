/** Thanh bộ lọc nhật ký thao tác quản trị, đồng bộ hai chiều với query string trên URL. */
import { Button, Col, DatePicker, Flex, Row, Select, theme } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { type ReactNode, useState } from 'react';
import { useUserOptions } from '../hooks';
import { ACTION_LABELS, RESOURCE_TYPE_LABELS } from '../labels';
import type { AuditLogFilters as AuditLogFilterValues, AuditUserOption } from '../types';
import { type AuditFilterPatch, isValidIsoDate } from '../utils';

export type AuditLogFiltersProps = {
  filters: AuditLogFilterValues;
  canSearchUsers: boolean;
  onFilterChange: (patch: AuditFilterPatch) => void;
  onReset: () => void;
};

type FilterFieldProps = {
  htmlFor: string;
  label: string;
  children: ReactNode;
};

type SingleSelectFilterProps = {
  value?: string;
  onChange: (value?: string) => void;
};

type DateRangeFilterProps = {
  from?: string;
  to?: string;
  onChange: (patch: Pick<AuditFilterPatch, 'from' | 'to'>) => void;
};

const ACTOR_FIELD_ID = 'audit-filter-actor';
const ACTION_FIELD_ID = 'audit-filter-action';
const RESOURCE_TYPE_FIELD_ID = 'audit-filter-resource-type';
const DATE_RANGE_FIELD_ID = 'audit-filter-date-range';

const ACTION_OPTIONS = Object.entries(ACTION_LABELS).map(([code, label]) => ({
  value: code,
  label: `${label} (${code})`,
}));

const RESOURCE_TYPE_OPTIONS = Object.entries(RESOURCE_TYPE_LABELS).map(([code, label]) => ({
  value: code,
  label,
}));

function toDayjsDate(isoDate?: string): Dayjs | null {
  if (!isoDate || !isValidIsoDate(isoDate)) return null;
  return dayjs(isoDate);
}

function formatUserOptionLabel(user: AuditUserOption): string {
  const name = user.display_name?.trim();
  return name ? `${name} (${user.email})` : user.email;
}

function buildUserSelectOptions(
  items: AuditUserOption[] | undefined,
  selectedUser: AuditUserOption | null,
  currentValue?: string,
) {
  const list: AuditUserOption[] = [];
  const seen = new Set<string>();
  for (const item of items ?? []) {
    if (!seen.has(item.id)) {
      seen.add(item.id);
      list.push(item);
    }
  }
  if (selectedUser && selectedUser.id === currentValue && !seen.has(selectedUser.id)) {
    list.push(selectedUser);
  }
  return list.map((user) => ({
    value: user.id,
    label: formatUserOptionLabel(user),
  }));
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

function ActorFilterSelect({ value, onChange }: SingleSelectFilterProps) {
  const [searchText, setSearchText] = useState('');
  const [selectedUser, setSelectedUser] = useState<AuditUserOption | null>(null);
  const { data, isFetching } = useUserOptions(searchText);
  const options = buildUserSelectOptions(data?.data, selectedUser, value);

  const handleChange = (nextValue: string | undefined) => {
    if (!nextValue) {
      setSelectedUser(null);
      setSearchText('');
      onChange(undefined);
      return;
    }
    const matched = data?.data.find((item) => item.id === nextValue) ?? null;
    if (matched) setSelectedUser(matched);
    onChange(nextValue);
  };

  return (
    <FilterField htmlFor={ACTOR_FIELD_ID} label="Người làm">
      <Select<string>
        id={ACTOR_FIELD_ID}
        style={{ width: '100%' }}
        allowClear
        showSearch={{ filterOption: false, onSearch: setSearchText }}
        loading={isFetching}
        placeholder="Tìm theo tên hoặc email"
        notFoundContent={
          searchText.trim().length === 0 ? 'Nhập tên hoặc email để tìm' : 'Không tìm thấy người dùng'
        }
        value={value}
        options={options}
        onChange={handleChange}
      />
    </FilterField>
  );
}

function ActionFilterSelect({ value, onChange }: SingleSelectFilterProps) {
  return (
    <FilterField htmlFor={ACTION_FIELD_ID} label="Hành động">
      <Select<string>
        id={ACTION_FIELD_ID}
        style={{ width: '100%' }}
        allowClear
        placeholder="Tất cả hành động"
        value={value}
        options={ACTION_OPTIONS}
        onChange={onChange}
      />
    </FilterField>
  );
}

function ResourceTypeFilterSelect({ value, onChange }: SingleSelectFilterProps) {
  return (
    <FilterField htmlFor={RESOURCE_TYPE_FIELD_ID} label="Loại tài nguyên">
      <Select<string>
        id={RESOURCE_TYPE_FIELD_ID}
        style={{ width: '100%' }}
        allowClear
        placeholder="Tất cả loại"
        value={value}
        options={RESOURCE_TYPE_OPTIONS}
        onChange={onChange}
      />
    </FilterField>
  );
}

function DateRangeFilterField({ from, to, onChange }: DateRangeFilterProps) {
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
    <FilterField htmlFor={DATE_RANGE_FIELD_ID} label="Khoảng ngày">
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

export function AuditLogFilters({
  filters,
  canSearchUsers,
  onFilterChange,
  onReset,
}: AuditLogFiltersProps) {
  const { token } = theme.useToken();

  return (
    <div role="search" aria-label="Bộ lọc nhật ký" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]} align="bottom">
        {canSearchUsers ? (
          <Col xs={24} sm={12} lg={6} xl={5}>
            <ActorFilterSelect
              value={filters.actor_user_id}
              onChange={(actorUserId) => onFilterChange({ actor_user_id: actorUserId })}
            />
          </Col>
        ) : null}

        <Col xs={24} sm={12} lg={6} xl={5}>
          <ActionFilterSelect
            value={filters.action}
            onChange={(action) => onFilterChange({ action })}
          />
        </Col>

        <Col xs={24} sm={12} lg={6} xl={4}>
          <ResourceTypeFilterSelect
            value={filters.resource_type}
            onChange={(resourceType) => onFilterChange({ resource_type: resourceType })}
          />
        </Col>

        <Col xs={24} sm={12} lg={6} xl={6}>
          <DateRangeFilterField
            from={filters.from}
            to={filters.to}
            onChange={(range) => onFilterChange(range)}
          />
        </Col>

        <Col xs={24} sm={12} lg={4} xl={4}>
          <Button onClick={onReset}>Xoá bộ lọc</Button>
        </Col>
      </Row>
    </div>
  );
}
