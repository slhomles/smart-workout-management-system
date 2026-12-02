/** Các hàm thuần cho thiết bị, nhóm cơ, đường dẫn lỗi form và re-export tiện ích giáo án mẫu. */
import { normalizeOptionalText } from './plan-utils';
import type {
  AliasType,
  AntdNamePath,
  EquipmentAdmin,
  EquipmentAliasInput,
  EquipmentCreate,
  EquipmentFormValues,
  EquipmentUpdate,
  MuscleGroup,
  MuscleGroupAdmin,
  MuscleGroupCreate,
  MuscleGroupFormValues,
  MuscleGroupUpdate,
  ParentOption,
} from './types';

export {
  buildPlanTemplatePayload,
  diffPlanTemplate,
  parsePlanStatus,
  planDetailToFormValues,
  validatePlanExercise,
} from './plan-utils';

const NON_NEGATIVE_INT_PATTERN = /^\d+$/;

function normalizeAliasGroup(
  items: readonly string[] | undefined,
  aliasType: AliasType,
): EquipmentAliasInput[] {
  if (!items) return [];
  const seen = new Set<string>();
  const result: EquipmentAliasInput[] = [];
  for (const raw of items) {
    const normalized = raw.trim().toLowerCase();
    if (normalized.length > 0 && !seen.has(normalized)) {
      seen.add(normalized);
      result.push({ alias: normalized, alias_type: aliasType });
    }
  }
  return result;
}

export function splitAliases(
  aliases: readonly EquipmentAliasInput[] | undefined,
): { synonyms: string[]; aiLabels: string[] } {
  const synonyms: string[] = [];
  const aiLabels: string[] = [];
  for (const item of aliases ?? []) {
    if (item.alias_type === 'synonym') {
      synonyms.push(item.alias);
    } else if (item.alias_type === 'ai_label') {
      aiLabels.push(item.alias);
    }
  }
  return { synonyms, aiLabels };
}

export function buildAliases(
  synonyms: readonly string[] | undefined,
  aiLabels: readonly string[] | undefined,
): EquipmentAliasInput[] {
  return [
    ...normalizeAliasGroup(synonyms, 'synonym'),
    ...normalizeAliasGroup(aiLabels, 'ai_label'),
  ];
}

function areAliasesEqual(
  first: readonly EquipmentAliasInput[],
  second: readonly EquipmentAliasInput[],
): boolean {
  if (first.length !== second.length) return false;
  const firstKeys = new Set(first.map((item) => `${item.alias_type}:${item.alias}`));
  return second.every((item) => firstKeys.has(`${item.alias_type}:${item.alias}`));
}

export function equipmentToFormValues(detail: EquipmentAdmin): EquipmentFormValues {
  const { synonyms, aiLabels } = splitAliases(detail.aliases);
  return {
    code: detail.code,
    name: detail.name,
    name_en: detail.name_en,
    description: detail.description,
    category_id: detail.category.id,
    synonyms,
    ai_labels: aiLabels,
  };
}

export function buildEquipmentCreatePayload(values: EquipmentFormValues): EquipmentCreate {
  const payload: EquipmentCreate = {
    code: values.code.trim(),
    name: values.name.trim(),
    category_id: values.category_id,
    aliases: buildAliases(values.synonyms, values.ai_labels),
  };
  const nameEn = normalizeOptionalText(values.name_en);
  if (nameEn) payload.name_en = nameEn;
  const description = normalizeOptionalText(values.description);
  if (description) payload.description = description;
  return payload;
}

export function diffEquipment(
  initial: EquipmentAdmin,
  values: EquipmentFormValues,
): EquipmentUpdate | null {
  const patch: EquipmentUpdate = {};
  const nextCode = values.code.trim();
  if (nextCode !== initial.code) patch.code = nextCode;

  const nextName = values.name.trim();
  if (nextName !== initial.name) patch.name = nextName;

  const nextNameEn = normalizeOptionalText(values.name_en);
  if (nextNameEn !== (initial.name_en ?? null)) patch.name_en = nextNameEn;

  const nextDesc = normalizeOptionalText(values.description);
  if (nextDesc !== (initial.description ?? null)) patch.description = nextDesc;

  if (values.category_id !== initial.category.id) patch.category_id = values.category_id;

  const initialSplit = splitAliases(initial.aliases);
  const initialAliases = buildAliases(initialSplit.synonyms, initialSplit.aiLabels);
  const nextAliases = buildAliases(values.synonyms, values.ai_labels);
  if (!areAliasesEqual(initialAliases, nextAliases)) {
    patch.aliases = nextAliases;
  }

  return Object.keys(patch).length > 0 ? patch : null;
}

export function getParentOptions(
  tree: readonly MuscleGroup[],
  editingId?: number | null,
): ParentOption[] {
  const result: ParentOption[] = [];
  for (const node of tree) {
    if (editingId != null && node.id === editingId) {
      continue;
    }
    result.push({ value: node.id, label: node.name });
    if (node.children.length > 0) {
      result.push(...getParentOptions(node.children, editingId));
    }
  }
  return result;
}

export function muscleGroupToFormValues(detail: MuscleGroupAdmin): MuscleGroupFormValues {
  return {
    code: detail.code,
    name: detail.name,
    name_en: detail.name_en,
    node_type: detail.parent_id !== null ? 'child' : 'root',
    body_region_id: detail.body_region?.id ?? null,
    parent_id: detail.parent_id,
    heatmap_region_key: detail.heatmap_region_key,
    base_recovery_hours: detail.base_recovery_hours,
    display_order: detail.display_order,
    description: detail.description,
  };
}

export function buildMuscleGroupCreatePayload(values: MuscleGroupFormValues): MuscleGroupCreate {
  const payload: MuscleGroupCreate = {
    code: values.code.trim(),
    name: values.name.trim(),
    base_recovery_hours: values.base_recovery_hours,
    display_order: values.display_order,
  };
  if (values.node_type === 'root') {
    payload.body_region_id = values.body_region_id ?? null;
  } else {
    payload.parent_id = values.parent_id ?? null;
  }
  const nameEn = normalizeOptionalText(values.name_en);
  if (nameEn) payload.name_en = nameEn;
  const heatmapKey = normalizeOptionalText(values.heatmap_region_key);
  if (heatmapKey) payload.heatmap_region_key = heatmapKey;
  const description = normalizeOptionalText(values.description);
  if (description) payload.description = description;
  return payload;
}

function applySameNodeTypeDiff(
  patch: MuscleGroupUpdate,
  initial: MuscleGroupAdmin,
  values: MuscleGroupFormValues,
): void {
  if (values.node_type === 'root') {
    const nextRegion = values.body_region_id ?? null;
    const prevRegion = initial.body_region ? initial.body_region.id : null;
    if (nextRegion !== prevRegion) patch.body_region_id = nextRegion;
    return;
  }
  const nextParent = values.parent_id ?? null;
  if (nextParent !== initial.parent_id) patch.parent_id = nextParent;
}

function applyMuscleNodeDiff(
  patch: MuscleGroupUpdate,
  initial: MuscleGroupAdmin,
  values: MuscleGroupFormValues,
): void {
  const isInitialRoot = initial.parent_id === null;
  const isNextRoot = values.node_type === 'root';
  if (isInitialRoot !== isNextRoot) {
    // Backend kiểm ràng buộc gốc/con trên trạng thái sau gộp nên đổi loại nút phải gửi đủ cả cặp.
    patch.parent_id = isNextRoot ? null : (values.parent_id ?? null);
    patch.body_region_id = isNextRoot ? (values.body_region_id ?? null) : null;
    return;
  }
  applySameNodeTypeDiff(patch, initial, values);
}

function applyMuscleTextDiff(
  patch: MuscleGroupUpdate,
  initial: MuscleGroupAdmin,
  values: MuscleGroupFormValues,
): void {
  const nextCode = values.code.trim();
  if (nextCode !== initial.code) patch.code = nextCode;

  const nextName = values.name.trim();
  if (nextName !== initial.name) patch.name = nextName;

  const nextNameEn = normalizeOptionalText(values.name_en);
  if (nextNameEn !== initial.name_en) patch.name_en = nextNameEn;

  const nextHeatmap = normalizeOptionalText(values.heatmap_region_key);
  if (nextHeatmap !== initial.heatmap_region_key) patch.heatmap_region_key = nextHeatmap;

  const nextDesc = normalizeOptionalText(values.description);
  if (nextDesc !== initial.description) patch.description = nextDesc;
}

export function diffMuscleGroup(
  initial: MuscleGroupAdmin,
  values: MuscleGroupFormValues,
): MuscleGroupUpdate | null {
  const patch: MuscleGroupUpdate = {};
  applyMuscleTextDiff(patch, initial, values);

  if (values.base_recovery_hours !== initial.base_recovery_hours) {
    patch.base_recovery_hours = values.base_recovery_hours;
  }
  if (values.display_order !== initial.display_order) {
    patch.display_order = values.display_order;
  }
  applyMuscleNodeDiff(patch, initial, values);
  return Object.keys(patch).length > 0 ? patch : null;
}

export function fieldPathFromApi(field: string): AntdNamePath {
  return field
    .split('.')
    .map((segment) => (NON_NEGATIVE_INT_PATTERN.test(segment) ? Number(segment) : segment));
}
