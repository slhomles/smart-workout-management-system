// Trạng thái tải/lỗi riêng của một mục bộ lọc (spec fe-exercise-wiki §2.2 "Bộ lọc tải độc lập", §2.4):
// lỗi của bộ lọc chỉ hiện trong mục đó, danh sách bài tập vẫn hiện bình thường.
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText, LoadingState } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

export type FilterStateLabels = { loading: string; error: string; retry: string };

type Props<T> = {
  query: UseQueryResult<T>;
  labels: FilterStateLabels;
  children: (data: T) => ReactNode;
};

function FilterLoadError({ labels, onRetry }: { labels: FilterStateLabels; onRetry: () => void }) {
  const theme = useTheme();
  return (
    <View style={styles.error}>
      <AppText variant="meta" color={theme.textMuted}>
        {labels.error}
      </AppText>
      <Pressable onPress={onRetry} accessibilityRole="button" accessibilityLabel={labels.retry} style={styles.retry}>
        <AppText color={theme.link}>{labels.retry}</AppText>
      </Pressable>
    </View>
  );
}

/** Đã có dữ liệu thì luôn hiện, kể cả khi lần tải lại sau đó lỗi; nhãn tải riêng để không lẫn với danh sách. */
export function FilterQueryState<T>({ query, labels, children }: Props<T>) {
  if (query.data !== undefined) return children(query.data);
  if (query.isError && !query.isFetching) {
    return <FilterLoadError labels={labels} onRetry={() => void query.refetch()} />;
  }
  return <LoadingState label={labels.loading} />;
}

const styles = StyleSheet.create({
  error: { gap: spacing.xs },
  retry: { minHeight: sizes.touch, justifyContent: 'center', alignSelf: 'flex-start' },
});
