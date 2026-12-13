// Mục "Các lần phân tích" (spec fe-video-analysis §2.2 ý 5): MỘT `FlatList` duy nhất, đầu màn và mục "Tải video mới"
// nằm trong `ListHeaderComponent` để không lồng danh sách trong `ScrollView` (frontend-standards §10.6).
import { useMemo, type ReactElement } from 'react';
import { FlatList, type ListRenderItemInfo, StyleSheet, View } from 'react-native';

import { EmptyState, ErrorState, LoadingState, SectionHeader } from '@/components/common';
import { type VideoJobsQuery, videoJobsOf } from '@/hooks/workout/useVideoJobs';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { spacing } from '@/styles/theme';
import type { VideoJob } from '@/types/video-jobs';

import { UploadNotice } from './UploadNotice';
import { VideoJobCard } from './VideoJobCard';

type Props = { header: ReactElement; query: VideoJobsQuery; setId?: number };

/** Trạng thái khi danh sách chưa có job: đang tải trang đầu, lỗi (có "Thử lại"), rỗng. */
function VideoJobsStatus({ query }: { query: VideoJobsQuery }) {
  if (query.isPending) return <LoadingState />;
  if (query.isError) return <ErrorState message={screenErrorMessage(query.error)} onRetry={() => query.refetch()} />;
  return <EmptyState title="Chưa có lần phân tích nào cho hiệp này" icon="videocam-outline" />;
}

function JobSeparator() {
  return <View style={styles.separator} />;
}

function renderJob({ item }: ListRenderItemInfo<VideoJob>) {
  return <VideoJobCard job={item} />;
}

function jobKey(job: VideoJob): string {
  return job.id;
}

export function VideoJobsList({ header, query, setId }: Props) {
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
          <UploadNotice setId={setId} />
          <SectionHeader title="Các lần phân tích" />
        </View>
      }
      ListEmptyComponent={<VideoJobsStatus query={query} />}
      contentContainerStyle={styles.list}
    />
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.section },
  separator: { height: spacing.md },
  list: { paddingBottom: spacing.section },
});
