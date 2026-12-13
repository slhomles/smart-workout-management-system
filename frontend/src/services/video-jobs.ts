/**
 * Service job phân tích video `/ai/video-jobs` (spec fe-video-analysis §2.3; `06-ai-contracts.md` §3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import { Platform } from 'react-native';

import type { Page } from '@/types/page';
import type {
  CreateVideoJobRequest,
  ListVideoJobsParams,
  UploadVideoJobInput,
  VideoJob,
  VideoUploadFile,
} from '@/types/video-jobs';

import { api } from './api/client';

const VIDEO_JOBS = '/ai/video-jobs';
const VIDEO_JOBS_UPLOAD = '/ai/video-jobs/upload';

// Video tới 100 MB cần thời gian tải lên dài hơn timeout mặc định 20 giây.
export const VIDEO_UPLOAD_TIMEOUT_MS = 180_000;

export async function listVideoJobs(params: ListVideoJobsParams): Promise<Page<VideoJob>> {
  const res = await api.get<Page<VideoJob>>(VIDEO_JOBS, { params });
  return res.data;
}

/** Server trả 202: job mới ở trạng thái `queued`, worker xử lý bất đồng bộ. */
export async function createVideoJob(body: CreateVideoJobRequest): Promise<VideoJob> {
  const res = await api.post<VideoJob>(VIDEO_JOBS, body);
  return res.data;
}

async function toWebVideoBlob(file: VideoUploadFile): Promise<Blob> {
  if (file.webFile !== undefined) return file.webFile;
  const response = await fetch(file.uri);
  const blob = await response.blob();
  if (blob.type && blob.type !== 'application/octet-stream') return blob;
  return new Blob([blob], { type: file.type });
}

/** Tải trực tiếp file video lên server và đưa vào hàng đợi `queued` cho worker YOLOv8-Pose v2. */
export async function uploadVideoJob(input: UploadVideoJobInput): Promise<VideoJob> {
  const form = new FormData();
  if (input.setId !== undefined) form.append('set_id', String(input.setId));
  if (input.exerciseId !== undefined) form.append('exercise_id', String(input.exerciseId));

  if (Platform.OS === 'web') {
    form.append('file', await toWebVideoBlob(input.file), input.file.name);
    const res = await api.post<VideoJob>(VIDEO_JOBS_UPLOAD, form, { timeout: VIDEO_UPLOAD_TIMEOUT_MS });
    return res.data;
  }

  // React Native FormData nhận object `{ uri, name, type }`; kiểu DOM chỉ khai báo Blob.
  const nativeFile = { uri: input.file.uri, name: input.file.name, type: input.file.type };
  form.append('file', nativeFile as unknown as Blob);
  const res = await api.post<VideoJob>(VIDEO_JOBS_UPLOAD, form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: VIDEO_UPLOAD_TIMEOUT_MS,
  });
  return res.data;
}

/** Lấy metadata + URL (local hoặc S3 presigned) của file media video kết quả. */
export async function getVideoMedia(mediaId: string): Promise<{ id: string; url: string; mime_type: string }> {
  const res = await api.get<{ id: string; url: string; mime_type: string }>(`/media/${mediaId}`);
  return res.data;
}

/** Tải nội dung video kết quả có khung xương (`result.mp4`) thành Blob (dùng trên Web với header Bearer). */
export async function fetchMediaBlob(mediaId: string): Promise<Blob> {
  const res = await api.get<Blob>(`/media/${mediaId}/content`, {
    responseType: 'blob',
    timeout: VIDEO_UPLOAD_TIMEOUT_MS,
  });
  return res.data;
}
