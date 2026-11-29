/**
 * Hàm thuần của nhật ký ảnh tiến độ (spec fe-progress-gallery §2.3 "Hàm thuần").
 * Không gọi API, không đọc state; màn hình và hook dùng lại để test được riêng.
 */
import { API_BASE_URL } from '@/services/api/client';
import type { Me, UnitSystem } from '@/types/auth';
import type {
  ComparisonListParams,
  PhotoAngle,
  PhotoListParams,
  PickedAsset,
  ProcessingStatus,
  ProgressPhoto,
  UploadFile,
  UploadMimeType,
} from '@/types/progress-gallery';
import { formatDate, formatNumber } from '@/utils/format';
import { formatWeight } from '@/utils/units';

export const PHOTO_PAGE_LIMIT = 30;
export const COMPARISON_PAGE_LIMIT = 20;
// Ngưỡng khớp backend (spec progress-gallery ý 3, 8): client chặn trước các ca chắc chắn bị 422.
export const MAX_UPLOAD_BYTES = 10_485_760;
export const NOTE_MAX_LENGTH = 500;
export const TITLE_MAX_LENGTH = 100;

export const UNSUPPORTED_FORMAT_MESSAGE = 'Chỉ hỗ trợ ảnh JPEG hoặc PNG';
export const FILE_TOO_LARGE_MESSAGE = 'Ảnh vượt quá 10 MB';

/** Quyền của cả 4 endpoint gallery (spec §2.2 "Quyền", §6 ý 11); gọi tắt là PERM. */
export const GALLERY_PERMISSION = 'progress_photo:manage_own';
export const DEFAULT_SLIDER_POSITION = 0.5;

const MAX_SELECTED_PHOTOS = 2;
const CAPTION_SEPARATOR = ' · ';
const API_PREFIX_PATTERN = /\/api\/v1\/?$/;
const ABSOLUTE_URL_PATTERN = /^https?:\/\//;
const FILE_EXTENSION_PATTERN = /\.([a-z0-9]+)$/i;

const ANGLE_LABELS: Record<PhotoAngle, string> = {
  front: 'Mặt trước',
  side: 'Mặt bên',
  back: 'Mặt sau',
};

// `completed` là trạng thái bình thường nên không gắn nhãn.
const STATUS_LABELS: Record<ProcessingStatus, string> = {
  queued: 'Đang xử lý',
  processing: 'Đang xử lý',
  failed: 'Xử lý lỗi',
  cancelled: 'Đã huỷ',
  completed: '',
};

const EXTENSION_MIME_TYPES: Record<string, UploadMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const DEFAULT_FILE_NAMES: Record<UploadMimeType, string> = {
  'image/jpeg': 'progress.jpg',
  'image/png': 'progress.png',
};

export type PhotoMonthGroup = { key: string; title: string; data: ProgressPhoto[] };
export type PhotoPair = { before: ProgressPhoto; after: ProgressPhoto };

/** Chỉ dựa vào `me.permissions`, không suy từ tên role (doc 04 §7 ý 7); `me` chưa tải thì coi như chưa có quyền. */
export function hasGalleryPermission(me: Me | undefined): boolean {
  return me?.permissions.includes(GALLERY_PERMISSION) ?? false;
}

export function angleLabel(angle: PhotoAngle): string {
  return ANGLE_LABELS[angle];
}

export function statusLabel(status: ProcessingStatus): string {
  return STATUS_LABELS[status];
}

/** "Ngày · Cân nặng · % mỡ"; phần nào server trả null thì bỏ (spec §6 ý 10: số do server tính). */
export function photoCaption(photo: ProgressPhoto, unit: UnitSystem | null): string {
  const parts = [formatDate(photo.taken_date)];
  if (photo.weight_kg !== null) parts.push(formatWeight(photo.weight_kg, unit));
  if (photo.body_fat_pct !== null) parts.push(`${formatNumber(photo.body_fat_pct, 1)}% mỡ`);
  return parts.join(CAPTION_SEPARATOR);
}

function monthTitle(monthKey: string): string {
  const [year = '', month = ''] = monthKey.split('-');
  return `Tháng ${Number(month)}/${year}`;
}

/**
 * Nhóm theo `yyyy-mm` của `taken_date`, xử lý bằng chuỗi (không qua `Date`) để không lệch múi giờ.
 * Giữ nguyên thứ tự server trả cho cả nhóm lẫn ảnh trong nhóm.
 */
export function groupPhotosByMonth(photos: ProgressPhoto[]): PhotoMonthGroup[] {
  const groups: PhotoMonthGroup[] = [];
  const groupByKey = new Map<string, PhotoMonthGroup>();
  for (const photo of photos) {
    const key = photo.taken_date.slice(0, 7);
    let group = groupByKey.get(key);
    if (!group) {
      group = { key, title: monthTitle(key), data: [] };
      groupByKey.set(key, group);
      groups.push(group);
    }
    group.data.push(photo);
  }
  return groups;
}

/** Ảnh chụp sớm hơn là Before; cùng thời điểm thì `null` vì backend trả 422 (spec §6 ý 5). */
export function orderPair(a: ProgressPhoto, b: ProgressPhoto): PhotoPair | null {
  const diff = Date.parse(a.taken_at) - Date.parse(b.taken_at);
  if (diff === 0) return null;
  return diff < 0 ? { before: a, after: b } : { before: b, after: a };
}

/** Chọn hoặc bỏ chọn; đã đủ 2 ảnh thì giữ nguyên lựa chọn cũ. */
export function toggleSelection(ids: string[], id: string): string[] {
  if (ids.includes(id)) return ids.filter((item) => item !== id);
  if (ids.length < MAX_SELECTED_PHOTOS) return [...ids, id];
  return ids;
}

export function buildPhotoListParams(angle: PhotoAngle | null, cursor?: string): PhotoListParams {
  const params: PhotoListParams = { limit: PHOTO_PAGE_LIMIT };
  if (angle !== null) params.angle = angle;
  if (cursor !== undefined) params.cursor = cursor;
  return params;
}

export function buildComparisonListParams(cursor?: string): ComparisonListParams {
  const params: ComparisonListParams = { limit: COMPARISON_PAGE_LIMIT };
  if (cursor !== undefined) params.cursor = cursor;
  return params;
}

/**
 * Presigned S3 dùng nguyên; đường dẫn tương đối (lưu local) ghép với gốc của API (spec §6 ý 6).
 * Viết riêng, không import từ `exercise-wiki` để không phụ thuộc chéo feature (Q6).
 */
export function resolveMediaUrl(url: string, apiBaseUrl: string = API_BASE_URL): string | null {
  if (ABSOLUTE_URL_PATTERN.test(url)) return url;
  if (url.startsWith('/')) return apiBaseUrl.replace(API_PREFIX_PATTERN, '') + url;
  return null;
}

/** So sánh dùng ảnh watermark; chưa có (đang xử lý hoặc lỗi) thì dùng ảnh gốc. */
export function pickFullMediaId(photo: ProgressPhoto): string {
  return photo.watermarked_media_id ?? photo.original_media_id;
}

/** Vị trí cắt của thanh trượt trong [0, 1]; khung chưa đo được (width ≤ 0) thì về giữa. */
export function positionFromTouch(x: number, width: number): number {
  if (width <= 0) return DEFAULT_SLIDER_POSITION;
  return Math.min(1, Math.max(0, x / width));
}

function mimeFromExtension(path: string | null | undefined): UploadMimeType | null {
  if (!path) return null;
  const extension = FILE_EXTENSION_PATTERN.exec(path)?.[1]?.toLowerCase();
  return extension === undefined ? null : (EXTENSION_MIME_TYPES[extension] ?? null);
}

function isUploadMimeType(value: string): value is UploadMimeType {
  return value === 'image/jpeg' || value === 'image/png';
}

/** Định dạng ảnh: ưu tiên `mimeType`, không có thì suy từ đuôi `fileName`, rồi đuôi `uri`. */
export function detectUploadType(asset: PickedAsset): UploadMimeType | null {
  if (asset.mimeType) {
    const mimeType = asset.mimeType.toLowerCase();
    return isUploadMimeType(mimeType) ? mimeType : null;
  }
  return mimeFromExtension(asset.fileName) ?? mimeFromExtension(asset.uri);
}

/** Thông điệp lỗi của ảnh vừa chọn, hoặc `null` khi hợp lệ. */
export function validateAsset(asset: PickedAsset): string | null {
  if (detectUploadType(asset) === null) return UNSUPPORTED_FORMAT_MESSAGE;
  if (asset.fileSize != null && asset.fileSize > MAX_UPLOAD_BYTES) return FILE_TOO_LARGE_MESSAGE;
  return null;
}

/** Gọi sau khi `validateAsset` trả `null`; ảnh sai định dạng là lỗi lập trình nên ném lỗi. */
export function buildUploadFile(asset: PickedAsset): UploadFile {
  const type = detectUploadType(asset);
  if (type === null) throw new Error(UNSUPPORTED_FORMAT_MESSAGE);
  return { uri: asset.uri, name: asset.fileName ?? DEFAULT_FILE_NAMES[type], type };
}
