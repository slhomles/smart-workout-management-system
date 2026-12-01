/** Tab 6 — Danh sách bài tập thay thế: tìm kiếm debounce 300 ms và ghi chú thay thế. */
import { DeleteOutlined } from '@ant-design/icons';
import { Button, Card, Empty, Flex, Form, Input, Select, theme, Typography } from 'antd';
import type { FormListFieldData, Rule } from 'antd/es/form';
import { useEffect, useMemo, useState } from 'react';
import { useSearchExercises } from '../hooks';
import type { ExerciseFormAlternativeValue, ExerciseListItem } from '../types';

export interface AlternativesTabProps {
  currentExerciseId?: number;
}

const SEARCH_DEBOUNCE_MS = 300;
const SEARCH_INPUT_ID = 'alternative-exercise-search';
const MAX_NOTE_LENGTH = 255;

const NOTE_RULES: Rule[] = [
  { max: MAX_NOTE_LENGTH, message: `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự` },
];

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

interface AlternativeRowCardProps {
  field: FormListFieldData;
  item: ExerciseFormAlternativeValue | undefined;
  onRemove: () => void;
}

function AlternativeRowCard({ field, item, onRemove }: AlternativeRowCardProps) {
  const { token } = theme.useToken();
  const displayName = item?.name ?? `Bài tập #${item?.alternative_exercise_id ?? ''}`;

  return (
    <Card
      size="small"
      extra={
        <Button
          danger
          type="text"
          icon={<DeleteOutlined aria-hidden="true" />}
          aria-label={`Gỡ bài thay thế ${displayName}`}
          onClick={onRemove}
        />
      }
    >
      <Form.Item name={[field.name, 'alternative_exercise_id']} hidden>
        <Input />
      </Form.Item>
      <Form.Item name={[field.name, 'name']} hidden>
        <Input />
      </Form.Item>
      <Form.Item name={[field.name, 'slug']} hidden>
        <Input />
      </Form.Item>

      <Flex vertical gap={token.marginXS}>
        <Flex align="baseline" gap={token.marginXS} wrap="wrap">
          <Typography.Text strong>{displayName}</Typography.Text>
          {item?.slug ? <Typography.Text type="secondary">{item.slug}</Typography.Text> : null}
        </Flex>
        <Form.Item
          label="Ghi chú thay thế"
          name={[field.name, 'note']}
          rules={NOTE_RULES}
          style={{ marginBottom: 0 }}
        >
          <Input maxLength={MAX_NOTE_LENGTH} placeholder="Lý do hoặc lưu ý khi thay thế" />
        </Form.Item>
      </Flex>
    </Card>
  );
}

interface AlternativeSearchBoxProps {
  searchText: string;
  options: Array<{ value: number; label: string }>;
  loading: boolean;
  onSearch: (value: string) => void;
  onSelect: (exerciseId: number) => void;
}

function AlternativeSearchBox({
  searchText,
  options,
  loading,
  onSearch,
  onSelect,
}: AlternativeSearchBoxProps) {
  const { token } = theme.useToken();
  return (
    <Flex vertical gap={token.marginXXS}>
      <label
        htmlFor={SEARCH_INPUT_ID}
        style={{
          color: token.colorText,
          fontSize: token.fontSize,
          fontWeight: token.fontWeightStrong,
        }}
      >
        Tìm bài tập thay thế
      </label>
      <Select<number>
        id={SEARCH_INPUT_ID}
        showSearch
        filterOption={false}
        searchValue={searchText}
        value={undefined}
        placeholder="Nhập tên bài tập để tìm và thêm"
        loading={loading}
        options={options}
        notFoundContent={searchText.trim() ? 'Không tìm thấy bài tập phù hợp' : 'Nhập từ khoá để tìm'}
        onSearch={onSearch}
        onSelect={onSelect}
        style={{ width: '100%' }}
      />
    </Flex>
  );
}

export function AlternativesTab({ currentExerciseId }: AlternativesTabProps) {
  const { token } = theme.useToken();
  const [searchText, setSearchText] = useState('');
  const debouncedQuery = useDebouncedText(searchText, SEARCH_DEBOUNCE_MS);
  const searchQuery = useSearchExercises(debouncedQuery);
  const watchedAlternatives = Form.useWatch('alternatives') as
    | ExerciseFormAlternativeValue[]
    | undefined;

  const selectedList = useMemo(() => watchedAlternatives ?? [], [watchedAlternatives]);
  const selectedIds = useMemo(
    () => new Set(selectedList.map((item) => item?.alternative_exercise_id)),
    [selectedList],
  );

  const candidateItems = useMemo(
    () =>
      (searchQuery.data?.data ?? []).filter(
        (item) => item.id !== currentExerciseId && !selectedIds.has(item.id),
      ),
    [currentExerciseId, searchQuery.data?.data, selectedIds],
  );

  const searchOptions = useMemo(
    () => candidateItems.map((item) => ({ value: item.id, label: `${item.name} (${item.slug})` })),
    [candidateItems],
  );

  const findCandidate = (id: number): ExerciseListItem | undefined =>
    candidateItems.find((item) => item.id === id);

  return (
    <Form.List name="alternatives">
      {(fields, { add, remove }) => (
        <Flex vertical gap={token.marginMD}>
          <AlternativeSearchBox
            searchText={searchText}
            options={searchOptions}
            loading={searchQuery.isFetching}
            onSearch={setSearchText}
            onSelect={(exerciseId) => {
              const matched = findCandidate(exerciseId);
              if (!matched) return;
              add({
                alternative_exercise_id: matched.id,
                name: matched.name,
                slug: matched.slug,
                note: '',
              });
              setSearchText('');
            }}
          />
          {fields.length === 0 ? (
            <Empty description="Chưa có bài tập thay thế nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : null}
          <Flex vertical gap={token.marginSM}>
            {fields.map((field, index) => (
              <AlternativeRowCard
                key={field.key}
                field={field}
                item={selectedList[index]}
                onRemove={() => remove(field.name)}
              />
            ))}
          </Flex>
        </Flex>
      )}
    </Form.List>
  );
}
