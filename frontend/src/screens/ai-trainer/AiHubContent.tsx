// Nội dung danh sách bài tập AI cho màn `/ai-trainer` (spec fe-ai-trainer-hub §2.5):
// gọi `useAiTrainerCatalog`, quản lý từ khoá/chip lọc và đầy đủ trạng thái tải/lỗi/rỗng/dữ liệu.
import { useCallback, useMemo, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorState, LoadingState } from '@/components/common';
import { useAiTrainerCatalog } from '@/hooks/ai-trainer/useAiTrainerCatalog';
import { getErrorMessage } from '@/services/api/errors';
import { spacing } from '@/styles/theme';

import { AiHubItem } from './AiHubItem';
import { AiHubListHeader } from './AiHubListHeader';
import {
  filterAiHubItems,
  normalizeSearchText,
  type AiHubExerciseItem,
  type AiHubFilter,
} from './hub-logic';

function AiHubEmpty({ hasActiveFilter, onReset }: { hasActiveFilter: boolean; onReset: () => void }) {
  if (!hasActiveFilter) {
    return <EmptyState title="Chưa có bài tập hỗ trợ AI" />;
  }
  return (
    <View style={styles.emptyWrap}>
      <EmptyState title="Không tìm thấy bài tập AI phù hợp" icon="search-outline" />
      <View style={styles.clear}>
        <Chip label="Xoá bộ lọc" onPress={onReset} />
      </View>
    </View>
  );
}

export function AiHubContent() {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<AiHubFilter>('all');
  const catalogQuery = useAiTrainerCatalog(true);

  const items = catalogQuery.data;
  const filteredItems = useMemo(
    () => (items === undefined ? [] : filterAiHubItems(items, query, filter)),
    [items, query, filter],
  );
  const hasActiveFilter = normalizeSearchText(query) !== '' || filter !== 'all';

  const handleReset = useCallback(() => {
    setQuery('');
    setFilter('all');
  }, []);
  const keyExtractor = useCallback((item: AiHubExerciseItem) => item.exercise.slug, []);
  const renderItem = useCallback(({ item }: { item: AiHubExerciseItem }) => <AiHubItem item={item} />, []);

  if (catalogQuery.isPending) {
    return <LoadingState label="Đang tải danh sách bài tập AI" />;
  }
  if (catalogQuery.isError) {
    return <ErrorState message={getErrorMessage(catalogQuery.error)} onRetry={() => void catalogQuery.refetch()} />;
  }

  return (
    <FlatList
      testID="ai-hub-list"
      data={filteredItems}
      keyExtractor={keyExtractor}
      renderItem={renderItem}
      ListHeaderComponent={
        <AiHubListHeader query={query} filter={filter} onQueryChange={setQuery} onFilterChange={setFilter} />
      }
      ListEmptyComponent={<AiHubEmpty hasActiveFilter={hasActiveFilter} onReset={handleReset} />}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  list: { paddingBottom: spacing.section },
  emptyWrap: { alignItems: 'center' },
  clear: { flexDirection: 'row' },
});
