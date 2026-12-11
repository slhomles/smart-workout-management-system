/**
 * Service job phân tích video `/ai/video-jobs` và upload video `/media/videos` (`06-ai-contracts.md` §3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import type { AxiosProgressEvent } from 'axios';
import { Platform } from 'react-native';

import type { Page } from '@/types/page';
import type {
  CreateVideoJobRequest,
  ListVideoJobsParams,
  VideoJob,
  VideoJobDetail,
  VideoMediaResponse,
  VideoUploadFile,
} from '@/types/video-jobs';

import { api } from './api/client';

const VIDEO_JOBS = '/ai/video-jobs';
const VIDEO_UPLOAD = '/media/videos';
// Video tới 100 MiB trên mạng di động có thể mất vài chục giây để tải lên.
export const VIDEO_UPLOAD_TIMEOUT_MS = 180_000;

export async function listVideoJobs(params: ListVideoJobsParams): Promise<Page<VideoJob>> {
  const res = await api.get<Page<VideoJob>>(VIDEO_JOBS, { params });
  return res.data;
}

export async function getVideoJobDetail(jobId: string): Promise<VideoJobDetail> {
  const res = await api.get<VideoJobDetail>(`${VIDEO_JOBS}/${jobId}`);
  return res.data;
}

/** Server trả 202: job mới ở trạng thái `queued`, worker xử lý bất đồng bộ. */
export async function createVideoJob(body: CreateVideoJobRequest): Promise<VideoJob> {
  const res = await api.post<VideoJob>(VIDEO_JOBS, body);
  return res.data;
}

async function toWebBlob(file: VideoUploadFile): Promise<Blob> {
  const response = await fetch(file.uri);
  const blob = await response.blob();
  if (blob.type && blob.type !== 'application/octet-stream') return blob;
  return new Blob([blob], { type: file.type });
}

function progressHandler(onProgress?: (pct: number) => void) {
  if (!onProgress) return undefined;
  return (event: AxiosProgressEvent) => {
    if (!event.total || event.total <= 0) return;
    const pct = Math.min(100, Math.round((event.loaded * 100) / event.total));
    onProgress(pct);
  };
}

/** Tải file video MP4/MOV lên `/media/videos` (201), hỗ trợ cả Web Blob lẫn React Native FormData. */
export async function uploadVideoMedia(
  file: VideoUploadFile,
  onProgress?: (pct: number) => void,
): Promise<VideoMediaResponse> {
  const form = new FormData();
  const onUploadProgress = progressHandler(onProgress);
  if (Platform.OS === 'web') {
    form.append('file', await toWebBlob(file), file.name);
    const res = await api.post<VideoMediaResponse>(VIDEO_UPLOAD, form, {
      timeout: VIDEO_UPLOAD_TIMEOUT_MS,
      onUploadProgress,
    });
    return res.data;
  }
  form.append('file', { uri: file.uri, name: file.name, type: file.type } as unknown as Blob);
  const res = await api.post<VideoMediaResponse>(VIDEO_UPLOAD, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: VIDEO_UPLOAD_TIMEOUT_MS,
    onUploadProgress,
  });
  return res.data;
}
