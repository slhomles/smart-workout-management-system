/**
 * Kiểu dữ liệu `/progress-photos`, `/photo-comparisons`, `/media` (spec fe-progress-gallery §2.3),
 * khớp `backend/app/schemas/gallery.py` và `media.py`. Giữ snake_case như JSON; UUID là `string`;
 * ngày là chuỗi `yyyy-mm-dd`; thời điểm là chuỗi ISO UTC (frontend-standards §3).
 */

export type PhotoAngle = 'front' | 'side' | 'back';
export type CaptureSource = 'camera' | 'library';
/** `JobStatus` trong `backend/app/models/enums.py`. */
export type ProcessingStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

export type ProgressPhoto = {
  id: string;
  angle: PhotoAngle;
  capture_source: CaptureSource;
  taken_at: string;
  /** Ngày chụp theo múi giờ của user, do server tính. */
  taken_date: string;
  note: string | null;
  processing_status: ProcessingStatus;
  original_media_id: string;
  watermarked_media_id: string | null;
  thumbnail_media_id: string | null;
  measurement_id: string | null;
  measured_at: string | null;
  weight_kg: number | null;
  body_fat_pct: number | null;
  created_at: string;
};

export type PhotoComparison = {
  id: string;
  title: string | null;
  before: ProgressPhoto;
  after: ProgressPhoto;
  created_at: string;
};

export type CreatePhotoComparisonRequest = {
  before_photo_id: string;
  after_photo_id: string;
  title?: string;
};

/** Backend chỉ nhận JPEG hoặc PNG (spec progress-gallery ý 3). */
export type UploadMimeType = 'image/jpeg' | 'image/png';

/** Dạng file mà `FormData` của React Native gửi được trong multipart. */
export type UploadFile = { uri: string; name: string; type: UploadMimeType };

export type UploadPhotoInput = {
  file: UploadFile;
  angle: PhotoAngle;
  capture_source: CaptureSource;
  note?: string;
};

export type PhotoListParams = { limit: number; angle?: PhotoAngle; cursor?: string };
export type ComparisonListParams = { limit: number; cursor?: string };

export type MediaFile = {
  id: string;
  mime_type: string;
  size_bytes: number | null;
  width_px: number | null;
  height_px: number | null;
  duration_ms: number | null;
  /** Presigned S3 (tuyệt đối) hoặc đường dẫn tương đối `/api/v1/media/{id}/content` khi lưu local. */
  url: string;
  url_expires_at: string | null;
  created_at: string;
};

/** Tập con của `ImagePickerAsset` (`expo-image-picker`) mà module cần đọc. */
export type PickedAsset = {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  width?: number;
  height?: number;
};
