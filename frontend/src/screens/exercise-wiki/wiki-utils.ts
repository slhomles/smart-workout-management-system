/**
 * Hàm thuần của thư viện bài tập (spec fe-exercise-wiki §2.3 "Hàm thuần").
 * Không gọi API, không đọc state; màn hình và hook dùng lại để test được riêng.
 */
import { API_BASE_URL } from '@/services/api/client';
import type { Me } from '@/types/auth';
import type {
  AlternativesParams,
  ExerciseEquipment,
  ExerciseFilters,
  ExerciseMedia,
  ExerciseMuscle,
  ExerciseSearchParams,
  MediaRole,
  MuscleRole,
} from '@/types/exercise-wiki';
import { formatNumber } from '@/utils/format';

export const SEARCH_DEBOUNCE_MS = 300;
export const PAGE_LIMIT = 20;
export const ALTERNATIVES_LIMIT = 10;

// Khớp `max_length=100` của `ExerciseSearchQuery.q` để client không bao giờ gây 422 (spec §6 ý 11).
const MAX_QUERY_LENGTH = 100;
const API_PREFIX_PATTERN = /\/api\/v1\/?$/;
const ABSOLUTE_URL_PATTERN = /^https?:\/\//;

export type LevelOption = { code: string; label: string; rank: number };

// Backend chưa có `/difficulty-levels`; nhãn và hạng theo `seeds/02_reference.sql` (spec §6 ý 5).
export const LEVEL_OPTIONS: readonly LevelOption[] = [
  { code: 'beginner', label: 'Cơ bản', rank: 1 },
  { code: 'intermediate', label: 'Trung cấp', rank: 2 },
  { code: 'advanced', label: 'Nâng cao', rank: 3 },
];

/** Bản sao sắp tăng dần: query key và URL ổn định cho cùng bộ lọc, không đổi mảng của state. */
function sortedCopy(ids: readonly number[]): number[] {
  return [...ids].sort((a, b) => a - b);
}

export function buildSearchParams(filters: ExerciseFilters): ExerciseSearchParams {
  const params: ExerciseSearchParams = { limit: PAGE_LIMIT };
  const q = filters.q.trim().slice(0, MAX_QUERY_LENGTH);
  if (q !== '') params.q = q;
  const hasMuscleGroups = filters.muscleGroupIds.length > 0;
  if (hasMuscleGroups) params.muscle_group_id = sortedCopy(filters.muscleGroupIds);
  // `is_primary_only` chỉ có nghĩa khi đã chọn nhóm cơ (spec §6 ý 6).
  if (filters.isPrimaryOnly && hasMuscleGroups) params.is_primary_only = true;
  if (filters.equipmentIds.length > 0) params.available_equipment_id = sortedCopy(filters.equipmentIds);
  if (filters.maxDifficultyRank !== null) params.max_difficulty_rank = filters.maxDifficultyRank;
  return params;
}

export function buildAlternativesParams(busyIds: number[], cursor?: string): AlternativesParams {
  const params: AlternativesParams = { limit: ALTERNATIVES_LIMIT };
  if (busyIds.length > 0) params.unavailable_equipment_id = sortedCopy(busyIds);
  if (cursor !== undefined) params.cursor = cursor;
  return params;
}

/**
 * S3 trả presigned URL tuyệt đối; chế độ local trả đường dẫn `/api/v1/...` nên ghép với gốc của
 * `API_BASE_URL`, không dựng URL từ host khác (spec §6 ý 8).
 */
export function resolveMediaUrl(url: string, apiBaseUrl: string = API_BASE_URL): string | null {
  if (ABSOLUTE_URL_PATTERN.test(url)) return url;
  if (url.startsWith('/')) return apiBaseUrl.replace(API_PREFIX_PATTERN, '') + url;
  return null;
}

function firstOfRole(media: ExerciseMedia[], role: MediaRole, isPrimaryOnly: boolean): ExerciseMedia | undefined {
  return media.find((item) => item.media_role === role && (!isPrimaryOnly || item.is_primary));
}

/** Ưu tiên GIF → thumbnail → ảnh; bỏ qua video vì chưa có `expo-video` (spec §3, §6 ý 8). */
export function pickHeroMedia(media: ExerciseMedia[]): ExerciseMedia | null {
  return (
    firstOfRole(media, 'gif', true) ??
    firstOfRole(media, 'gif', false) ??
    firstOfRole(media, 'thumbnail', true) ??
    firstOfRole(media, 'thumbnail', false) ??
    firstOfRole(media, 'image', false) ??
    null
  );
}

export function groupMusclesByRole(muscles: ExerciseMuscle[]): Record<MuscleRole, string[]> {
  const groups: Record<MuscleRole, string[]> = { primary: [], secondary: [], stabilizer: [] };
  for (const muscle of muscles) groups[muscle.role].push(muscle.name);
  return groups;
}

export function equipmentLine(equipment: ExerciseEquipment[]): string {
  if (equipment.length === 0) return 'Không cần thiết bị';
  return equipment.map((item) => (item.is_optional ? `${item.name} (tuỳ chọn)` : item.name)).join(', ');
}

export function overlapLabel(overlap: number): string {
  return 'Trùng nhóm cơ ' + formatNumber(overlap * 100, 0) + '%';
}

/** Ẩn/hiện chức năng theo `me.permissions`, không suy từ tên role (doc 04 §7 ý 7). */
export function hasPermission(me: Me | undefined, permission: string): boolean {
  return me?.permissions.includes(permission) ?? false;
}
