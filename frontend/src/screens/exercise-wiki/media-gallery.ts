// Hàm thuần gallery + nhãn thông số (spec fe-exercise-gallery-rich §2.2, §2.4).
import type { ExerciseMedia, ForceType, MechanicType, MediaRole } from '@/types/exercise-wiki';
import type { ExerciseMode } from '@/types/pose';
import { formatNumber } from '@/utils/format';

export type GallerySlideRole = Exclude<MediaRole, 'video'>;

export type GallerySlide = {
  media_id: string;
  role: GallerySlideRole;
  label: string;
};

// Gồm cả enum DB `04_catalog.sql` (`stretching`, `plyometric` — DB thắng theo CLAUDE.md §3)
// và các khoá bổ sung trong spec §2.4 (`flexibility`, `plyometrics`, `warmup`).
const CATEGORY_LABELS: Record<string, string> = {
  strength: 'Sức mạnh',
  cardio: 'Cardio',
  stretching: 'Giãn cơ',
  plyometric: 'Bật nhảy',
  mobility: 'Linh hoạt',
  flexibility: 'Giãn cơ',
  plyometrics: 'Bật nhảy',
  warmup: 'Khởi động',
};

const MECHANIC_LABELS: Record<MechanicType, string> = {
  compound: 'Đa khớp',
  isolation: 'Cô lập',
};

const FORCE_TYPE_LABELS: Record<ForceType, string> = {
  push: 'Đẩy',
  pull: 'Kéo',
  static: 'Giữ tĩnh',
};

// `formatNumber` của `@/utils/format` chỉ đặt maximumFractionDigits nên 5 → '5', chưa ra 'MET 5,0' (FEGAL-09).
const MET_FORMATTER = new Intl.NumberFormat('vi-VN', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

function compareByOrder(a: ExerciseMedia, b: ExerciseMedia): number {
  return a.display_order - b.display_order;
}

function comparePrimaryFirst(a: ExerciseMedia, b: ExerciseMedia): number {
  if (a.is_primary !== b.is_primary) return a.is_primary ? -1 : 1;
  return compareByOrder(a, b);
}

function toSlides(
  items: ExerciseMedia[],
  role: GallerySlideRole,
  fallbackLabel: (index: number, total: number) => string,
): GallerySlide[] {
  return items.map((item, index) => ({
    media_id: item.media_id,
    role,
    label: item.caption?.trim() || fallbackLabel(index, items.length),
  }));
}

/**
 * Dựng danh sách slide gallery từ `detail.media` (không đổi mảng đầu vào):
 * `gif` → `image` → `thumbnail` (chỉ khi không có `gif` và `image`); bỏ `video`.
 */
export function buildExerciseGallery(media: ExerciseMedia[]): GallerySlide[] {
  const gifs = media.filter((item) => item.media_role === 'gif').sort(comparePrimaryFirst);
  const images = media.filter((item) => item.media_role === 'image').sort(compareByOrder);

  if (gifs.length > 0 || images.length > 0) {
    return [
      ...toSlides(gifs, 'gif', (idx, total) => (total > 1 ? `Ảnh động ${idx + 1}` : 'Ảnh động')),
      ...toSlides(images, 'image', (idx) => `Người thật ${idx + 1}`),
    ];
  }

  const thumbnails = media.filter((item) => item.media_role === 'thumbnail').sort(comparePrimaryFirst);
  return toSlides(thumbnails, 'thumbnail', () => 'Ảnh minh hoạ');
}

export function formatCategory(category: string): string {
  return Object.hasOwn(CATEGORY_LABELS, category) ? (CATEGORY_LABELS[category] ?? category) : category;
}

export function formatMechanic(mechanic: MechanicType | null): string | null {
  return mechanic === null ? null : MECHANIC_LABELS[mechanic];
}

export function formatForceType(forceType: ForceType | null): string | null {
  return forceType === null ? null : FORCE_TYPE_LABELS[forceType];
}

export function formatLaterality(isUnilateral: boolean): string {
  return isUnilateral ? 'Từng bên' : 'Hai bên';
}

export function formatMetValue(metValue: number | null): string | null {
  if (metValue === null) return null;
  return 'MET ' + MET_FORMATTER.format(metValue);
}

export function formatAiMode(mode: ExerciseMode | undefined): string {
  return mode === 'isometric' ? 'AI · Giữ tĩnh' : 'AI · Đếm rep';
}

export function formatActivationPct(ratio: number): string {
  return formatNumber(ratio * 100, 0) + '%';
}
