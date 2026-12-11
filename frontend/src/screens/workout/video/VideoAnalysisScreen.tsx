// Màn phân tích video của một hiệp `/workout/video/{setId}` (spec fe-video-analysis §2.1, §2.2 ý 1–5).
// Thứ tự kiểm: tham số hiệp → `GET /auth/me` → quyền `ai:use` (chỉ theo `me.permissions`, doc 04 §7 ý 7) → danh sách job.
import { router, useLocalSearchParams } from 'expo-router';
import type { ReactNode } from 'react';

import { EmptyState, ErrorState, LoadingState, Screen } from '@/components/common';
import { useMe } from '@/hooks/auth/useMe';
import { useVideoJobs } from '@/hooks/workout/useVideoJobs';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { screenErrorMessage } from '@/screens/profile/screen-error';
import { OutlineButton } from '@/screens/workout/WorkoutButtons';

import { parseSetId } from './video-job-format';
import { VideoAnalysisHeader } from './VideoAnalysisHeader';
import { VideoJobsList } from './VideoJobsList';

type RouteParams = { setId?: string | string[]; set_no?: string | string[]; exercise_name?: string | string[] };

const AI_USE = 'ai:use';
const MEDIA_UPLOAD = 'media:upload';

/** Param lặp (mảng) hoặc rỗng coi như thiếu: chỉ nhận một chuỗi. */
function textParam(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined;
}

/** Các trạng thái không có danh sách: đầu màn + một khối trạng thái trong `Screen` cuộn mặc định. */
function StatusScreen({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <Screen>
      {header}
      {children}
    </Screen>
  );
}

function InvalidSet() {
  return (
    <>
      <EmptyState title="Không tìm thấy hiệp tập" icon="alert-circle-outline" />
      <OutlineButton label="Quay lại" onPress={() => router.back()} />
    </>
  );
}

export default function VideoAnalysisScreen() {
  const params = useLocalSearchParams<RouteParams>();
  const setId = parseSetId(params.setId);
  const me = useMe();
  const hasAiUse = hasPermission(me.data, AI_USE);
  // Gọi không điều kiện (luật hook); `null` khi tham số sai hoặc thiếu quyền nên không gọi `/ai/video-jobs`.
  const jobs = useVideoJobs(hasAiUse ? setId : null);
  const header = (
    <VideoAnalysisHeader exerciseName={textParam(params.exercise_name)} setNo={textParam(params.set_no)} />
  );
  if (setId === null) {
    return (
      <StatusScreen header={header}>
        <InvalidSet />
      </StatusScreen>
    );
  }
  if (!me.data) {
    const state = me.isError ? (
      <ErrorState message={screenErrorMessage(me.error)} onRetry={() => me.refetch()} />
    ) : (
      <LoadingState />
    );
    return <StatusScreen header={header}>{state}</StatusScreen>;
  }
  if (!hasAiUse) {
    return (
      <StatusScreen header={header}>
        <EmptyState title="Bạn không có quyền dùng tính năng phân tích video" icon="lock-closed-outline" />
      </StatusScreen>
    );
  }
  return (
    <Screen scroll={false}>
      <VideoJobsList
        header={header}
        query={jobs}
        uploadTarget={{ kind: 'set', setId }}
        canUpload={hasPermission(me.data, MEDIA_UPLOAD)}
      />
    </Screen>
  );
}
