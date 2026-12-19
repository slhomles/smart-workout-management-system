// Lịch sử buổi tập `/workout/history` (spec fe-workout-history §2.1, §2.3 "Danh sách"; bước 7 của UC10).
// Danh sách trong thẻ theo ảnh mẫu 04; đủ 4 trạng thái: tải, lỗi có "Thử lại", rỗng, có dữ liệu (frontend-standards §4).
import { router } from 'expo-router';
import { memo, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';

import { Chip, EmptyState, ErrorState, GradientButton, ListItem, LoadingState, Screen } from '@/components/common';
import { useSessionHistory, type SessionHistoryQuery } from '@/hooks/workout/useSessionHistory';
import { AccountHeader } from '@/screens/profile/AccountHeader';
import { FormAlert } from '@/screens/profile/FormAlert';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing, useTheme } from '@/styles/theme';
import type { SessionStatus, WorkoutSessionSummary } from '@/types/workout';

import { WorkoutAccess } from './WorkoutAccess';
import { formatSessionMeta, SESSION_STATUS_LABELS } from './workout-format';

type Filter = { label: string; status: SessionStatus | null };

// "Tất cả" không gửi `status`; ba trạng thái còn lại theo enum của backend (spec §2.3).
const FILTERS: Filter[] = [
  { label: 'Tất cả', status: null },
  { label: 'Hoàn thành', status: 'completed' },
  { label: 'Đã huỷ', status: 'abandoned' },
  { label: 'Đang tập', status: 'in_progress' },
];

/** Buổi đang tập mở màn đang tập để tập tiếp; buổi đã kết thúc mở màn chi tiết (spec §2.3, §6 ý 3). */
function openSession(session: WorkoutSessionSummary) {
  if (session.status === 'in_progress') router.push('/workout/session/' + session.id);
  else router.push('/workout/history/' + session.id);
}

const SessionRow = memo(function SessionRow({ session }: { session: WorkoutSessionSummary }) {
  return (
    <ListItem
      title={session.name ?? 'Buổi tập'}
      meta={formatSessionMeta(session)}
      badge={SESSION_STATUS_LABELS[session.status]}
      showArrow
      onPress={() => openSession(session)}
    />
  );
});

/** Trang sau đang tải hoặc lỗi: giữ các trang đã có, lỗi thì cho thử lại. */
function HistoryFooter({ query }: { query: SessionHistoryQuery }) {
  const theme = useTheme();
  if (query.isFetchingNextPage) return <ActivityIndicator color={theme.primary} style={styles.footer} />;
  if (!query.isFetchNextPageError) return null;
  return (
    <View style={styles.footer}>
      <FormAlert message={screenErrorMessage(query.error)} />
      <GradientButton label="Thử lại" onPress={() => void query.fetchNextPage()} />
    </View>
  );
}

function HistoryList({ query, isFiltered }: { query: SessionHistoryQuery; isFiltered: boolean }) {
  const sessions = (query.data?.pages ?? []).flatMap((page) => page.data);
  const loadMore = () => {
    // `onEndReached` có thể gọi lặp: chỉ tải khi còn trang và chưa đang tải.
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage({ cancelRefetch: false });
  };
  const emptyTitle = isFiltered ? 'Không có buổi tập ở trạng thái này' : 'Chưa có buổi tập nào';
  return (
    <FlatList
      testID="session-history-list"
      data={sessions}
      keyExtractor={(session) => session.id}
      renderItem={({ item }) => <SessionRow session={item} />}
      ListEmptyComponent={<EmptyState title={emptyTitle} icon="barbell-outline" />}
      ListFooterComponent={<HistoryFooter query={query} />}
      onEndReached={loadMore}
      onEndReachedThreshold={0.5}
      contentContainerStyle={styles.list}
    />
  );
}

function HistoryContent() {
  const [filter, setFilter] = useState<Filter>(FILTERS[0] as Filter);
  const query = useSessionHistory(filter.status);
  let body = <LoadingState />;
  if (query.data) body = <HistoryList query={query} isFiltered={filter.status !== null} />;
  else if (query.isError) {
    body = <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
  }
  return (
    <View style={styles.fill}>
      <View style={styles.chips}>
        {FILTERS.map((item) => (
          <Chip key={item.label} label={item.label} selected={item === filter} onPress={() => setFilter(item)} />
        ))}
      </View>
      {body}
    </View>
  );
}

export default function WorkoutHistoryScreen() {
  return (
    <Screen scroll={false} header={<AccountHeader title="Lịch sử buổi tập" />}>
      <WorkoutAccess>{() => <HistoryContent />}</WorkoutAccess>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  list: { paddingBottom: spacing.lg },
  footer: { gap: spacing.md, paddingVertical: spacing.lg },
});
