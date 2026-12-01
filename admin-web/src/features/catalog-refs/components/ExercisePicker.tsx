/** Ô chọn bài tập tìm kiếm từ server (GET /exercises?q=&limit=20) với debounce 300 ms. */
import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { EXERCISE_SEARCH_DEBOUNCE_MS, PERMISSION_DENIED_MESSAGE } from '../constants';
import { useSearchExercises } from '../hooks';

export interface ExercisePickerProps {
  id?: string;
  value?: number | null;
  onChange?: (value: number | undefined) => void;
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
}

function useDebouncedText(value: string, delayMs: number): string {
  const [debounced, setDebounced] = useState('');
  const trimmed = value.trim();

  useEffect(() => {
    if (!trimmed) return;
    const timerId = window.setTimeout(() => {
      setDebounced(trimmed);
    }, delayMs);
    return () => window.clearTimeout(timerId);
  }, [delayMs, trimmed]);

  return trimmed ? debounced : '';
}

function resolveNotFoundMessage(
  isError: boolean,
  error: unknown,
  isFetching: boolean,
): string {
  if (isError) {
    return getErrorCode(error) === 'permission_denied'
      ? PERMISSION_DENIED_MESSAGE
      : getErrorMessage(error);
  }
  return isFetching ? 'Đang tìm bài tập...' : 'Không tìm thấy bài tập phù hợp';
}

export function ExercisePicker({
  id,
  value,
  onChange,
  knownLabels,
  onRememberLabel,
}: ExercisePickerProps) {
  const [searchText, setSearchText] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const trimmedSearch = searchText.trim();
  const debouncedQuery = useDebouncedText(searchText, EXERCISE_SEARCH_DEBOUNCE_MS);
  const isDebouncing = trimmedSearch !== debouncedQuery;
  const searchQuery = useSearchExercises(debouncedQuery, isOpen || debouncedQuery.length > 0);
  const isLoading = searchQuery.isFetching || isDebouncing;

  const options = useMemo(() => {
    const items = isDebouncing ? [] : (searchQuery.data?.data ?? []);
    const list = items.map((item) => ({ value: item.id, label: item.name }));
    const hasSelectedValue = typeof value === 'number';
    if (
      hasSelectedValue &&
      !trimmedSearch &&
      !list.some((opt) => opt.value === value) &&
      knownLabels.has(value)
    ) {
      return [{ value, label: knownLabels.get(value)! }, ...list];
    }
    return list;
  }, [isDebouncing, knownLabels, searchQuery.data?.data, trimmedSearch, value]);

  const handleSelect = (selectedId: number) => {
    const matched = options.find((item) => item.value === selectedId);
    if (matched) {
      onRememberLabel(selectedId, matched.label);
    }
    setSearchText('');
  };

  return (
    <Select<number>
      id={id}
      showSearch
      allowClear
      filterOption={false}
      value={typeof value === 'number' ? value : undefined}
      searchValue={searchText}
      placeholder="Tìm và chọn bài tập"
      loading={isLoading}
      options={options}
      notFoundContent={resolveNotFoundMessage(searchQuery.isError, searchQuery.error, isLoading)}
      labelRender={(props) => props.label ?? knownLabels.get(Number(props.value)) ?? String(props.value)}
      onOpenChange={setIsOpen}
      onSearch={setSearchText}
      onSelect={handleSelect}
      onChange={(nextValue) => onChange?.(nextValue)}
      style={{ width: '100%' }}
    />
  );
}
