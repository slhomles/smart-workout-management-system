// Mục "Các lần phân tích": MỘT `FlatList` duy nhất, đầu màn và khối upload nằm trong `ListHeaderComponent`.
import { useMemo, type ReactElement } from 'react';
import { FlatList, type ListRenderItemInfo, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/common';
import { type VideoJobsQuery, videoJobsOf } from '@/hooks/workout/useVideoJobs';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing } from '@/styles/theme';
import type { VideoJob, VideoUploadTarget } from '@/types/video-jobs';

import { VideoJobCard } from './VideoJobCard';
import { VideoUploadCard } from './VideoUploadCard';

type Props = {
  header: ReactElement;
  query: VideoJobsQuery;
  uploadTarget: VideoUploadTarget;
  canUpload: boolean;
  emptyTitle?: string;
};

const DEFAULT_EMPTY_TITLE = 'Chưa có lần phân tích nào cho hiệp này';

/** Trạng thái khi danh sách chưa có job: đang tải trang đầu, lỗi (có "Thử lại"), rỗng. */
function VideoJobsStatus({ query, emptyTitle }: { query: VideoJobsQuery; emptyTitle: string }) {
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => query.refetch()} />;
  return <EmptyState title={emptyTitle} icon="videocam-outline" />;
}

function JobSeparator() {
  return <View style={styles.separator} />;
}

function renderJob({ item, index }: ListRenderItemInfo<VideoJob>) {
  return <VideoJobCard job={item} isLatest={index === 0} />;
}

function jobKey(job: VideoJob): string {
  return job.id;
}

export function VideoJobsList({
  header,
  query,
  uploadTarget,
  canUpload,
  emptyTitle = DEFAULT_EMPTY_TITLE,
}: Props) {
  const jobs = useMemo(() => videoJobsOf(query.data), [query.data]);
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  return (
    <FlatList
      testID="video-jobs-list"
      data={jobs}
      keyExtractor={jobKey}
      renderItem={renderJob}
      ItemSeparatorComponent={JobSeparator}
      onEndReached={loadMore}
      ListHeaderComponent={
        <View style={styles.header}>
          {header}
          <VideoUploadCard target={uploadTarget} canUpload={canUpload} />
          <SectionHeader title="Các lần phân tích" />
        </View>
      }
      ListEmptyComponent={<VideoJobsStatus query={query} emptyTitle={emptyTitle} />}
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.section },
  separator: { height: spacing.md },
  list: { paddingBottom: spacing.section },
});
