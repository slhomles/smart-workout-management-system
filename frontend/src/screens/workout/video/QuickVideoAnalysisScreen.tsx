/**
 * Màn phím tắt "Phân tích video đã quay" (`/video-analysis`):
 * Bước 1: Chọn bài tập hỗ trợ AI → Bước 2: Chọn video quay sẵn từ máy & gửi AI YOLOv8-Pose v2 →
 * Bước 3: Theo dõi tự động toàn bộ lịch sử kết quả + xem video khung xương.
 * Dùng một `FlatList` duy nhất (không lồng danh sách trong `ScrollView`).
 */
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, type ListRenderItemInfo, StyleSheet, View } from 'react-native';

import {
  AppText,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SearchBar,
  SectionHeader,
} from '@/components/common';
import { useAiTrainerCatalog } from '@/hooks/ai-trainer/useAiTrainerCatalog';
import { useMyVideoJobs, videoJobsOf } from '@/hooks/workout/useVideoJobs';
import { filterAiHubItems } from '@/screens/ai-trainer/hub-logic';
import { RoundIconButton } from '@/screens/ai-trainer/RoundIconButton';
import { AI_USE_PERMISSION } from '@/screens/ai-trainer/trainer-access';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { MeStates } from '@/screens/profile/MeStates';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { getErrorMessage } from '@/services/api/errors';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';
import type { VideoJob } from '@/types/video-jobs';

import { VideoJobCard } from './VideoJobCard';
import { VideoUploadPanel } from './VideoUploadPanel';

const EXERCISE_READ_PERMISSION = 'exercise:read';

function QuickVideoHeader() {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <RoundIconButton icon="chevron-back" label="Quay lại" onPress={() => router.back()} />
      <View style={styles.headerTexts}>
        <AppText variant="title" accessibilityRole="header">
          Phân tích video AI
        </AppText>
        <AppText variant="meta" color={theme.textMuted}>
          Tải video đã quay lên để AI YOLOv8-Pose v2 chấm form
        </AppText>
      </View>
    </View>
  );
}

function ExercisePickerCard({
  selectedId,
  onSelect,
}: {
  selectedId: number | null;
  onSelect: (id: number, name: string) => void;
}) {
  const theme = useTheme();
  const [search, setSearch] = useState('');
  const catalogQuery = useAiTrainerCatalog(true);

  const items = useMemo(() => {
    return filterAiHubItems(catalogQuery.data ?? [], search, 'all');
  }, [catalogQuery.data, search]);

  return (
    <View style={[styles.pickerCard, { backgroundColor: theme.surface }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Bước 1: Chọn bài tập trong video
      </AppText>
      <SearchBar value={search} onChangeText={setSearch} placeholder="Tìm bài tập AI (vd: Squat, Push-up...)" />
      {catalogQuery.isPending && <LoadingState label="Đang tải bài tập AI..." />}
      {catalogQuery.isError && (
        <ErrorState message={getErrorMessage(catalogQuery.error)} onRetry={() => void catalogQuery.refetch()} />
      )}
      {!catalogQuery.isPending && !catalogQuery.isError && (
        <View style={styles.chipGrid}>
          {items.length === 0 ? (
            <AppText variant="meta" color={theme.textMuted}>
              Không tìm thấy bài tập AI phù hợp.
            </AppText>
          ) : (
            items.map((item) => (
              <Chip
                key={item.exercise.id}
                label={item.exercise.name}
                selected={selectedId === item.exercise.id}
                onPress={() => onSelect(item.exercise.id, item.exercise.name)}
              />
            ))
          )}
        </View>
      )}
    </View>
  );
}

function renderJob({ item }: ListRenderItemInfo<VideoJob>) {
  return <VideoJobCard job={item} showExerciseName />;
}

function jobKey(job: VideoJob): string {
  return job.id;
}

function JobSeparator() {
  return <View style={styles.separator} />;
}

function QuickVideoContent() {
  const theme = useTheme();
  const [selectedExercise, setSelectedExercise] = useState<{ id: number; name: string } | null>(null);
  const jobsQuery = useMyVideoJobs(true);
  const jobs = useMemo(() => videoJobsOf(jobsQuery.data), [jobsQuery.data]);

  const loadMore = () => {
    if (jobsQuery.hasNextPage && !jobsQuery.isFetchingNextPage) {
      void jobsQuery.fetchNextPage();
    }
  };

  return (
    <FlatList
      testID="quick-video-jobs-list"
      data={jobs}
      keyExtractor={jobKey}
      renderItem={renderJob}
      ItemSeparatorComponent={JobSeparator}
      onEndReached={loadMore}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.listHeader}>
          <ExercisePickerCard
            selectedId={selectedExercise?.id ?? null}
            onSelect={(id, name) => setSelectedExercise({ id, name })}
          />
          <VideoUploadPanel
            title="Bước 2: Chọn video & gửi phân tích"
            exerciseId={selectedExercise?.id}
            exerciseName={selectedExercise?.name}
          />
          <AppText variant="meta" color={theme.textMuted}>
            Mẹo quay: đặt điện thoại ngang hông góc nghiêng 90°, lấy trọn người trong khung hình để AI đo góc khớp chuẩn nhất.
          </AppText>
          <SectionHeader title="Lịch sử phân tích video của tôi" />
        </View>
      }
      ListEmptyComponent={
        jobsQuery.isPending ? (
          <LoadingState />
        ) : jobsQuery.isError ? (
          <ErrorState message={screenErrorMessage(jobsQuery.error)} onRetry={() => void jobsQuery.refetch()} />
        ) : (
          <EmptyState title="Chưa có lần phân tích video nào" icon="videocam-outline" />
        )
      }
      contentContainerStyle={styles.list}
    />
  );
}

function QuickVideoGate({ me }: { me: Me }) {
  if (!hasPermission(me, AI_USE_PERMISSION)) {
    return <EmptyState title="Bạn không có quyền dùng tính năng phân tích video" icon="lock-closed-outline" />;
  }
  if (!hasPermission(me, EXERCISE_READ_PERMISSION)) {
    return <EmptyState title="Bạn không có quyền xem thư viện bài tập" icon="lock-closed-outline" />;
  }
  return <QuickVideoContent />;
}

export default function QuickVideoAnalysisScreen() {
  return (
    <Screen scroll={false} header={<QuickVideoHeader />}>
      <MeStates>{(me) => <QuickVideoGate me={me} />}</MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  headerTexts: { flex: 1, gap: spacing.xs },
  listHeader: { gap: spacing.lg, marginBottom: spacing.md },
  pickerCard: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  separator: { height: spacing.md },
  list: { paddingBottom: spacing.section },
});
