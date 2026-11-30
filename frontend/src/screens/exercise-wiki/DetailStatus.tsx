// Trạng thái tải, rỗng (`exercise_not_found`) và lỗi của màn chi tiết bài tập (spec fe-exercise-wiki §2.2
// "4 trạng thái của màn chi tiết", §2.4). Mọi trạng thái này đều có nút "Quay lại".
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/common';
import type { ExerciseDetailQuery } from '@/hooks/exercise-wiki/useExerciseDetail';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorCode } from '@/services/api/errors';
import { sizes, spacing, useTheme } from '@/styles/theme';

// Mã 404 của chi tiết bài tập (Claude_api_respone.md §10.3): coi là trạng thái rỗng, không cho "Thử lại".
const EXERCISE_NOT_FOUND = 'exercise_not_found';

function BackBar() {
  const theme = useTheme();
  return (
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại" onPress={() => router.back()} style={styles.back}>
        <Ionicons name="arrow-back" size={sizes.tabIcon} color={theme.text} />
      </Pressable>
    </View>
  );
}

function StatusBody({ query }: { query: ExerciseDetailQuery }) {
  // Đang tải lại sau lỗi ("Thử lại") thì hiện trạng thái tải, không giữ thông điệp lỗi cũ.
  if (!query.isError || query.isFetching) return <LoadingState />;
  if (getErrorCode(query.error) === EXERCISE_NOT_FOUND) {
    return <EmptyState title="Không tìm thấy bài tập" message="Bài tập không tồn tại hoặc đã bị gỡ" icon="search-outline" />;
  }
  return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => void query.refetch()} />;
}

export function DetailStatus({ query }: { query: ExerciseDetailQuery }) {
  return (
    <Screen header={<BackBar />}>
      <StatusBody query={query} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  back: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});
