/**
 * Dữ liệu giả và helper dùng chung cho test của `fe-progress-gallery` (spec fe-progress-gallery §5
 * "Quy ước chung", "Dữ liệu giả"; seed `95_test_media_reports.sql`). ID ảnh/media là chuỗi tuỳ ý trong test.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test (jest.config.js là file core).
 * File test màn PHẢI tự gọi `jest.mock('@/services/auth')`, `jest.mock('@/services/progress-gallery')`,
 * mock `expo-router` và `expo-image-picker`. Mọi giá trị theo persona seed, không phải người dùng thật.
 */
import type { Me } from '@/types/auth';
import type { Page } from '@/types/page';
import type { MediaFile, PhotoComparison, PickedAsset, ProgressPhoto } from '@/types/progress-gallery';

import { page } from './fe-dashboard-fixtures';

export {
  apiError,
  cleanupClients,
  deferred,
  flushPromises,
  networkError,
  neverResolves,
  page,
  renderWithClient,
} from './fe-dashboard-fixtures';

// --- /auth/me ---
export const GALLERY_DEMO_ME: Me = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-05T08:00:00Z',
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  permissions: ['progress_photo:manage_own', 'body_metric:manage_own', 'workout:manage_own'],
};

export const GALLERY_OTHER_ME: Me = { ...GALLERY_DEMO_ME, unit_system: 'imperial' };

export const GALLERY_EDITOR_ME: Me = {
  ...GALLERY_DEMO_ME,
  id: '5eed0000-0000-4000-8000-000000000002',
  email: 'editor@smartworkout.local',
  display_name: 'Biên tập',
  full_name: null,
  roles: ['content_editor'],
  permissions: ['exercise:read', 'exercise:manage', 'media:upload'],
};

export const SESSION_USER = {
  id: GALLERY_DEMO_ME.id,
  email: GALLERY_DEMO_ME.email,
  display_name: GALLERY_DEMO_ME.display_name,
  roles: GALLERY_DEMO_ME.roles,
};

// --- /progress-photos ---
export const P_SIDE: ProgressPhoto = {
  id: 'p-side',
  angle: 'side',
  capture_source: 'library',
  taken_at: '2026-11-26T02:00:00Z',
  taken_date: '2026-11-26',
  note: null,
  processing_status: 'processing',
  original_media_id: 'm-side-o',
  watermarked_media_id: null,
  thumbnail_media_id: null,
  measurement_id: 'ms-6',
  measured_at: '2026-11-25T23:30:00Z',
  weight_kg: 70,
  body_fat_pct: 18.4,
  created_at: '2026-11-26T02:00:05Z',
};

export const P_W06: ProgressPhoto = {
  id: 'p-w06',
  angle: 'front',
  capture_source: 'camera',
  taken_at: '2026-11-26T01:00:00Z',
  taken_date: '2026-11-26',
  note: 'Tuần 6',
  processing_status: 'completed',
  original_media_id: 'm-w06-o',
  watermarked_media_id: 'm-w06-wm',
  thumbnail_media_id: 'm-w06-th',
  measurement_id: 'ms-6',
  measured_at: '2026-11-25T23:30:00Z',
  weight_kg: 70,
  body_fat_pct: 18.4,
  created_at: '2026-11-26T01:00:05Z',
};

export const P_W00: ProgressPhoto = {
  id: 'p-w00',
  angle: 'front',
  capture_source: 'camera',
  taken_at: '2026-10-15T01:00:00Z',
  taken_date: '2026-10-15',
  note: null,
  processing_status: 'completed',
  original_media_id: 'm-w00-o',
  watermarked_media_id: 'm-w00-wm',
  thumbnail_media_id: 'm-w00-th',
  measurement_id: 'ms-0',
  measured_at: '2026-10-14T23:30:00Z',
  weight_kg: 72.4,
  body_fat_pct: 20,
  created_at: '2026-10-15T01:00:05Z',
};

export const P_FAIL: ProgressPhoto = {
  id: 'p-fail',
  angle: 'back',
  capture_source: 'library',
  taken_at: '2026-09-03T00:30:00Z',
  taken_date: '2026-09-03',
  note: null,
  processing_status: 'failed',
  original_media_id: 'm-fail-o',
  watermarked_media_id: null,
  thumbnail_media_id: null,
  measurement_id: null,
  measured_at: null,
  weight_kg: 53,
  body_fat_pct: null,
  created_at: '2026-09-03T00:30:05Z',
};

// --- /photo-comparisons ---
export const C_1: PhotoComparison = {
  id: 'c-1',
  title: '6 tuần giảm mỡ',
  before: P_W00,
  after: P_W06,
  created_at: '2026-11-26T01:05:00Z',
};

export const C_2: PhotoComparison = {
  id: 'c-2',
  title: null,
  before: P_W00,
  after: P_SIDE,
  created_at: '2026-11-26T03:00:00Z',
};

// --- Ảnh chọn từ máy ---
export const ASSET_JPG: PickedAsset = {
  uri: 'file:///cache/a.jpg',
  mimeType: 'image/jpeg',
  fileName: 'a.jpg',
  fileSize: 2_000_000,
  width: 1200,
  height: 1600,
};

export const EMPTY_PAGE: Page<never> = page<never>([]);

// --- /media ---
/** `getMedia(id)` mặc định: ảnh lưu local nên `url` tương đối, không hết hạn. */
export function mediaFor(id: string): MediaFile {
  return {
    id,
    mime_type: 'image/jpeg',
    size_bytes: 42000,
    width_px: 300,
    height_px: 400,
    duration_ms: null,
    url: '/api/v1/media/' + id + '/content',
    url_expires_at: null,
    created_at: '2026-11-26T01:00:05Z',
  };
}
