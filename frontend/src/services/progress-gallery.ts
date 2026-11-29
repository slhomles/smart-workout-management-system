/**
 * Service nhật ký ảnh tiến độ `/progress-photos`, `/photo-comparisons`, `/media` (spec fe-progress-gallery §2.3).
 * Mọi hàm trả thẳng `res.data`; danh sách có dạng `Page<T>` (`Claude_api_respone.md` §1, §5).
 */
import type { Page } from '@/types/page';
import type {
  ComparisonListParams,
  CreatePhotoComparisonRequest,
  MediaFile,
  PhotoComparison,
  PhotoListParams,
  ProgressPhoto,
  UploadPhotoInput,
} from '@/types/progress-gallery';

import { api } from './api/client';

// Backend đóng watermark ngay trong request upload, nên 20 giây mặc định của client có thể không đủ (spec §6 ý 4).
export const UPLOAD_TIMEOUT_MS = 60_000;

export async function listProgressPhotos(params: PhotoListParams): Promise<Page<ProgressPhoto>> {
  const res = await api.get<Page<ProgressPhoto>>('/progress-photos', { params });
  return res.data;
}

function buildUploadForm(input: UploadPhotoInput): FormData {
  const form = new FormData();
  // FormData của React Native gửi object `{ uri, name, type }` thành phần file; kiểu DOM chỉ khai báo Blob.
  form.append('file', input.file as unknown as Blob);
  form.append('angle', input.angle);
  form.append('capture_source', input.capture_source);
  const note = input.note?.trim();
  if (note) form.append('note', note);
  return form;
}

/** Không gửi `taken_at`: server mặc định là giờ hiện tại (spec §6 ý 4). */
export async function uploadProgressPhoto(input: UploadPhotoInput): Promise<ProgressPhoto> {
  const res = await api.post<ProgressPhoto>('/progress-photos', buildUploadForm(input), {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: UPLOAD_TIMEOUT_MS,
  });
  return res.data;
}

export async function listPhotoComparisons(params: ComparisonListParams): Promise<Page<PhotoComparison>> {
  const res = await api.get<Page<PhotoComparison>>('/photo-comparisons', { params });
  return res.data;
}

export async function createPhotoComparison(body: CreatePhotoComparisonRequest): Promise<PhotoComparison> {
  const res = await api.post<PhotoComparison>('/photo-comparisons', body);
  return res.data;
}

export async function getMedia(mediaId: string): Promise<MediaFile> {
  const res = await api.get<MediaFile>('/media/' + mediaId);
  return res.data;
}
