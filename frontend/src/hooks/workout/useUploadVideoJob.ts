/** Hook tải file video lên `/media/videos` rồi tạo job `/ai/video-jobs`, kèm tiến trình upload. */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { createVideoJob, uploadVideoMedia } from '@/services/video-jobs';
import type { CreateVideoJobRequest, VideoJob, VideoUploadFile, VideoUploadTarget } from '@/types/video-jobs';

export type UploadStage = 'idle' | 'uploading' | 'creating';

function buildJobRequest(target: VideoUploadTarget, mediaId: string): CreateVideoJobRequest {
  if (target.kind === 'set') return { set_id: target.setId, source_video_media_id: mediaId };
  return { exercise_id: target.exerciseId, source_video_media_id: mediaId };
}

export function useUploadVideoJob(target: VideoUploadTarget) {
  const queryClient = useQueryClient();
  const [stage, setStage] = useState<UploadStage>('idle');
  const [progressPct, setProgressPct] = useState<number>(0);

  const mutation = useMutation<VideoJob, unknown, VideoUploadFile>({
    mutationFn: async (file) => {
      setStage('uploading');
      setProgressPct(0);
      const media = await uploadVideoMedia(file, setProgressPct);
      setStage('creating');
      return createVideoJob(buildJobRequest(target, media.id));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['video-jobs'] });
    },
    onSettled: () => {
      setStage('idle');
    },
  });

  return { ...mutation, stage, progressPct };
}
