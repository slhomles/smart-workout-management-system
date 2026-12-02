/** Hằng tra cứu tĩnh khớp database/postgresql/seeds/02_reference.sql và thông báo lỗi theo ngữ cảnh. */
import type { BodyRegion, Difficulty, EquipmentCategory, PlanTemplateStatus } from './types';

export const PAGE_LIMIT = 20;
export const EXERCISE_SEARCH_DEBOUNCE_MS = 300;
export const CODE_PATTERN = /^[a-z][a-z0-9_]*$/;

export const DEFAULT_RECOVERY_HOURS = 48;
export const MIN_RECOVERY_HOURS = 12;
export const MAX_RECOVERY_HOURS = 168;
export const DEFAULT_DISPLAY_ORDER = 0;
export const MAX_DISPLAY_ORDER = 32767;

export const EQUIPMENT_CATEGORIES: readonly EquipmentCategory[] = [
  { id: 1, code: 'free_weight', name: 'Tạ tự do' },
  { id: 2, code: 'machine', name: 'Máy tập' },
  { id: 3, code: 'cable', name: 'Hệ thống cáp' },
  { id: 4, code: 'bench_rack', name: 'Ghế & khung' },
  { id: 5, code: 'bodyweight', name: 'Dụng cụ tự thân' },
  { id: 6, code: 'cardio', name: 'Cardio' },
  { id: 7, code: 'accessory', name: 'Phụ kiện' },
];

export const BODY_REGIONS: readonly BodyRegion[] = [
  { id: 1, code: 'upper_body', name: 'Thân trên' },
  { id: 2, code: 'core', name: 'Thân giữa (Core)' },
  { id: 3, code: 'lower_body', name: 'Thân dưới' },
];

export const DIFFICULTY_LEVELS: readonly Difficulty[] = [
  { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 },
  { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  { id: 3, code: 'advanced', name: 'Nâng cao', rank: 3 },
];

export const PLAN_STATUS_LABELS: Readonly<Record<PlanTemplateStatus, string>> = {
  active: 'Đang áp dụng',
  draft: 'Nháp',
  archived: 'Ngừng áp dụng',
};

export const PLAN_STATUS_OPTIONS: ReadonlyArray<{ value: PlanTemplateStatus; label: string }> = [
  { value: 'active', label: PLAN_STATUS_LABELS.active },
  { value: 'draft', label: PLAN_STATUS_LABELS.draft },
  { value: 'archived', label: PLAN_STATUS_LABELS.archived },
];

export const EQUIPMENT_CONFLICT_MESSAGE =
  'Mã thiết bị hoặc nhãn AI đã được dùng cho thiết bị khác (kể cả thiết bị đã xoá). Hãy đổi mã hoặc nhãn AI.';

export const MUSCLE_GROUP_CONFLICT_MESSAGE =
  'Mã nhóm cơ hoặc khoá vùng heatmap đã tồn tại.';

export function muscleGroupDeleteConflictMessage(name: string): string {
  return (
    `Không thể xoá nhóm cơ ${name} vì đang được tham chiếu: còn nhóm cơ con, ` +
    'hoặc đang gắn với bài tập, dự đoán phục hồi hay báo cáo đau cơ. Hãy gỡ các liên kết này trước.'
  );
}

export const PLAN_TEMPLATE_CONFLICT_MESSAGE =
  'Không thể bỏ buổi đang được người dùng xếp lịch tập. Hãy giữ nguyên số buổi và chỉ sửa nội dung buổi.';

export const EXERCISE_NOT_FOUND_MESSAGE =
  'Có bài tập không tồn tại, chưa xuất bản hoặc đã bị xoá. Hãy chọn bài khác.';

export function notFoundMessage(entityLabel: string): string {
  return `${entityLabel} không còn tồn tại`;
}

export const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';
