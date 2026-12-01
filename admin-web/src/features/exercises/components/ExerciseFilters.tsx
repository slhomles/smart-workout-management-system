/** Thanh bộ lọc danh sách bài tập: trạng thái, tìm theo tên (debounce 300 ms), nhóm cơ và thiết bị. */
import { Col, Flex, Input, Row, Select, theme, Typography } from 'antd';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { CONTENT_STATUS_OPTIONS } from '../constants';
import type {
  ContentStatus,
  EquipmentResponse,
  ExerciseListFilters,
  MuscleGroupResponse,
} from '../types';
import { flattenMuscleGroups } from '../utils';

export interface ExerciseFiltersProps {
  filters: ExerciseListFilters;
  muscleGroups: MuscleGroupResponse[];
  equipment: EquipmentResponse[];
  loadingRefs: boolean;
  onChange: (nextFilters: ExerciseListFilters) => void;
}

const SEARCH_DEBOUNCE_MS = 300;
const STATUS_FILTER_ID = 'exercise-filter-status';
const SEARCH_FILTER_ID = 'exercise-filter-q';
const MUSCLE_FILTER_ID = 'exercise-filter-muscles';
const EQUIPMENT_FILTER_ID = 'exercise-filter-equipment';
const SEARCH_DISABLED_NOTE =
  'Tìm kiếm và lọc theo nhóm cơ/thiết bị chỉ áp dụng cho bài đã xuất bản';

interface FilterFieldProps {
  htmlFor: string;
  label: string;
  children: ReactNode;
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

function useDebouncedSearchValue(
  filters: ExerciseListFilters,
  onChange: (nextFilters: ExerciseListFilters) => void,
) {
  const isPublished = filters.status === 'published';
  const [searchValue, setSearchValue] = useState(filters.q);
  const [trackedFilterQ, setTrackedFilterQ] = useState(filters.q);

  // Đồng bộ lại ô tìm kiếm khi query string đổi từ ngoài (chuyển sang Nháp/Lưu trữ hoặc bấm Back).
  if (trackedFilterQ !== filters.q) {
    setTrackedFilterQ(filters.q);
    if (searchValue.trim() !== filters.q) {
      setSearchValue(filters.q);
    }
  }

  useEffect(() => {
    if (!isPublished) return;
    const trimmed = searchValue.trim();
    if (trimmed === filters.q) return;

    const timerId = window.setTimeout(() => {
      onChange({ ...filters, q: trimmed });
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timerId);
  }, [filters, isPublished, onChange, searchValue]);

  return { searchValue, setSearchValue };
}

interface SearchFiltersColsProps {
  filters: ExerciseListFilters;
  searchValue: string;
  muscleOptions: Array<{ value: number; label: string }>;
  equipmentOptions: Array<{ value: number; label: string }>;
  loadingRefs: boolean;
  isDisabled: boolean;
  onSearchChange: (value: string) => void;
  onChange: (nextFilters: ExerciseListFilters) => void;
}

function SearchFilterCols(props: SearchFiltersColsProps) {
  return (
    <>
      <Col xs={24} sm={12} lg={6}>
        <FilterField htmlFor={SEARCH_FILTER_ID} label="Tìm theo tên">
          <Input
            id={SEARCH_FILTER_ID}
            allowClear
            placeholder="Nhập tên hoặc từ khoá"
            value={props.searchValue}
            disabled={props.isDisabled}
            onChange={(event) => props.onSearchChange(event.target.value)}
          />
        </FilterField>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <FilterField htmlFor={MUSCLE_FILTER_ID} label="Nhóm cơ">
          <Select<number[]>
            id={MUSCLE_FILTER_ID}
            mode="multiple"
            allowClear
            optionFilterProp="label"
            style={{ width: '100%' }}
            placeholder="Chọn nhóm cơ"
            value={props.filters.muscle_group_id}
            options={props.muscleOptions}
            loading={props.loadingRefs}
            disabled={props.isDisabled}
            onChange={(muscleIds) =>
              props.onChange({ ...props.filters, muscle_group_id: muscleIds })
            }
          />
        </FilterField>
      </Col>
      <Col xs={24} sm={12} lg={6}>
        <FilterField htmlFor={EQUIPMENT_FILTER_ID} label="Thiết bị">
          <Select<number[]>
            id={EQUIPMENT_FILTER_ID}
            mode="multiple"
            allowClear
            optionFilterProp="label"
            style={{ width: '100%' }}
            placeholder="Chọn thiết bị"
            value={props.filters.available_equipment_id}
            options={props.equipmentOptions}
            loading={props.loadingRefs}
            disabled={props.isDisabled}
            onChange={(equipmentIds) =>
              props.onChange({ ...props.filters, available_equipment_id: equipmentIds })
            }
          />
        </FilterField>
      </Col>
    </>
  );
}

export function ExerciseFilters({
  filters,
  muscleGroups,
  equipment,
  loadingRefs,
  onChange,
}: ExerciseFiltersProps) {
  const { token } = theme.useToken();
  const isSearchDisabled = filters.status !== 'published';
  const { searchValue, setSearchValue } = useDebouncedSearchValue(filters, onChange);

  const muscleOptions = useMemo(
    () => flattenMuscleGroups(muscleGroups).map((item) => ({ value: item.id, label: item.label })),
    [muscleGroups],
  );
  const equipmentOptions = useMemo(
    () => equipment.map((item) => ({ value: item.id, label: item.name })),
    [equipment],
  );

  const handleStatusChange = (nextStatus: ContentStatus) => {
    if (nextStatus !== 'published') {
      setSearchValue('');
      onChange({
        status: nextStatus,
        q: '',
        muscle_group_id: [],
        available_equipment_id: [],
      });
      return;
    }
    onChange({ ...filters, status: nextStatus });
  };

  return (
    <div role="search" aria-label="Bộ lọc bài tập" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]}>
        <Col xs={24} sm={12} lg={6}>
          <FilterField htmlFor={STATUS_FILTER_ID} label="Trạng thái">
            <Select<ContentStatus>
              id={STATUS_FILTER_ID}
              style={{ width: '100%' }}
              value={filters.status}
              options={[...CONTENT_STATUS_OPTIONS]}
              onChange={handleStatusChange}
            />
          </FilterField>
        </Col>
        <SearchFilterCols
          filters={filters}
          searchValue={searchValue}
          muscleOptions={muscleOptions}
          equipmentOptions={equipmentOptions}
          loadingRefs={loadingRefs}
          isDisabled={isSearchDisabled}
          onSearchChange={setSearchValue}
          onChange={onChange}
        />
      </Row>
      {isSearchDisabled ? (
        <Typography.Text
          type="secondary"
          style={{ display: 'block', marginTop: token.marginXS }}
        >
          {SEARCH_DISABLED_NOTE}
        </Typography.Text>
      ) : null}
    </div>
  );
}
