// Trạng thái tải, lỗi và "không tìm thấy" của chi tiết giáo án (spec fe-workout §2.2 "Chi tiết giáo án";
// frontend-standards §4). Mọi trạng thái đều có nút "Quay lại" vì màn phụ không có header mặc định.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/common';
import { sizes, spacing, useTheme } from '@/styles/theme';

type StatusQuery = { isError: boolean; isFetching: boolean; error: unknown; refetch: () => unknown };

/** Thanh nút "Quay lại" của màn phụ (chi tiết giáo án, xếp lịch; spec §2.1). */
export function BackBar() {
  const theme = useTheme();
  return (
    <View style={styles.bar}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Quay lại" style={styles.back}>
        <Ionicons name="arrow-back" size={sizes.tabIcon} color={theme.text} />
      </Pressable>
    </View>
  );
}

function StatusFrame({ children }: { children: ReactNode }) {
  return <Screen header={<BackBar />}>{children}</Screen>;
}

/** Chưa có dữ liệu: đang tải, hoặc lỗi kèm "Thử lại". Đang tải lại sau lỗi thì hiện trạng thái tải. */
export function PlanQueryStatus({ query, messageOf }: { query: StatusQuery; messageOf: (err: unknown) => string }) {
  const hasFailed = query.isError && !query.isFetching;
  return (
    <StatusFrame>
      {hasFailed ? <ErrorState message={messageOf(query.error)} onRetry={() => void query.refetch()} /> : <LoadingState />}
    </StatusFrame>
  );
}

/** Không có giáo án với `id` trong danh sách của tôi (spec §2.4 "Chi tiết giáo án"). */
export function PlanNotFound() {
  return (
    <StatusFrame>
      <EmptyState title="Không tìm thấy giáo án" icon="search-outline" />
    </StatusFrame>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  back: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});
