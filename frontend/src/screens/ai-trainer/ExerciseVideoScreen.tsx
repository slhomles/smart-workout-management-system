// Màn tải video quay sẵn theo bài tập `/ai-trainer/video/{slug}`: chọn bài từ AI Chỉnh tư thế và phân tích ngay.
import { router, useLocalSearchParams } from 'expo-router';

import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { useExerciseDetail } from '@/hooks/exercise-wiki/useExerciseDetail';
import { useExerciseVideoJobs } from '@/hooks/workout/useVideoJobs';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { VideoAnalysisHeader } from '@/screens/workout/video/VideoAnalysisHeader';
import { VideoJobsList } from '@/screens/workout/video/VideoJobsList';
import { OutlineButton } from '@/screens/workout/WorkoutButtons';
import { canUseAiTrainer } from '@/utils/pose';

const AI_USE = 'ai:use';
const EXERCISE_READ = 'exercise:read';
const MEDIA_UPLOAD = 'media:upload';

function slugParam(value: string | string[] | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function ExerciseVideoContent({ exerciseId, exerciseName, canUpload }: { exerciseId: number; exerciseName: string; canUpload: boolean }) {
  const jobs = useExerciseVideoJobs(exerciseId);
  const header = <VideoAnalysisHeader exerciseName={exerciseName} />;
  return (
    <Screen scroll={false}>
      <VideoJobsList
        header={header}
        query={jobs}
        uploadTarget={{ kind: 'exercise', exerciseId }}
        canUpload={canUpload}
        emptyTitle="Chưa có lần phân tích video nào cho bài tập này"
      />
    </Screen>
  );
}

function ExerciseVideoGate({ slug, canUpload }: { slug: string; canUpload: boolean }) {
  const detail = useExerciseDetail(slug);
  const header = <VideoAnalysisHeader />;
  if (detail.data === undefined) {
    return (
      <Screen>
        {header}
        {detail.isError ? (
          <ErrorState message={screenErrorMessage(detail.error)} onRetry={() => void detail.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Screen>
    );
  }
  if (!canUseAiTrainer(detail.data)) {
    return (
      <Screen>
        <VideoAnalysisHeader exerciseName={detail.data.name} />
        <EmptyState title="Bài tập này chưa hỗ trợ AI phân tích video" icon="videocam-off-outline" />
        <OutlineButton label="Quay lại" onPress={() => router.back()} />
      </Screen>
    );
  }
  return <ExerciseVideoContent exerciseId={detail.data.id} exerciseName={detail.data.name} canUpload={canUpload} />;
}

export default function ExerciseVideoScreen() {
  const params = useLocalSearchParams<{ slug?: string | string[] }>();
  const slug = slugParam(params.slug);
  const me = useMe();
  const header = <VideoAnalysisHeader />;

  if (slug === null) {
    return (
      <Screen>
        {header}
        <EmptyState title="Không tìm thấy bài tập" icon="alert-circle-outline" />
        <OutlineButton label="Quay lại" onPress={() => router.back()} />
      </Screen>
    );
  }
  if (!me.data) {
    return (
      <Screen>
        {header}
        {me.isError ? <ErrorState message={screenErrorMessage(me.error)} onRetry={() => void me.refetch()} /> : <LoadingState />}
      </Screen>
    );
  }
  if (!hasPermission(me.data, AI_USE) || !hasPermission(me.data, EXERCISE_READ)) {
    return (
      <Screen>
        {header}
        <EmptyState title="Bạn không có quyền dùng tính năng phân tích video" icon="lock-closed-outline" />
      </Screen>
    );
  }
  return <ExerciseVideoGate slug={slug} canUpload={hasPermission(me.data, MEDIA_UPLOAD)} />;
}
