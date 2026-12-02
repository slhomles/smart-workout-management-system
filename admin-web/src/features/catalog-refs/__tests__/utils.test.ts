/** Unit test cho các hàm thuần trong utils.ts và plan-utils.ts (ADMCR-01 + biên/lỗi). */
import { describe, expect, it } from 'vitest';
import {
  buildAliases,
  buildEquipmentCreatePayload,
  buildMuscleGroupCreatePayload,
  buildPlanTemplatePayload,
  diffEquipment,
  diffMuscleGroup,
  diffPlanTemplate,
  equipmentToFormValues,
  fieldPathFromApi,
  getParentOptions,
  muscleGroupToFormValues,
  parsePlanStatus,
  planDetailToFormValues,
  splitAliases,
  validatePlanExercise,
} from '../utils';
import {
  BACK_MUSCLE_ADMIN,
  CABLE_CROSSOVER_EQUIPMENT,
  LATS_MUSCLE_ADMIN,
  MUSCLE_GROUP_TREE_FIXTURE,
  PLAN_DRAFT_DETAIL,
} from './fixtures';

describe('catalog-refs utils', () => {
  it('ADMCR-01 (a) splitAliases và buildAliases chuẩn hoá và tách đúng loại', () => {
    const split = splitAliases(CABLE_CROSSOVER_EQUIPMENT.aliases);
    expect(split).toEqual({
      synonyms: ['máy cáp', 'tạ cáp'],
      aiLabels: ['cable_crossover_machine'],
    });

    const built = buildAliases(['  Cáp Đôi ', 'cáp đôi', ''], ['Cable_Crossover_Machine']);
    expect(built).toEqual([
      { alias: 'cáp đôi', alias_type: 'synonym' },
      { alias: 'cable_crossover_machine', alias_type: 'ai_label' },
    ]);

    expect(splitAliases(undefined)).toEqual({ synonyms: [], aiLabels: [] });
    expect(buildAliases(['  '], ['  A ', 'a'])).toEqual([
      { alias: 'a', alias_type: 'ai_label' },
    ]);
  });

  it('ADMCR-01 (b) diffEquipment chỉ trả field thay đổi và luôn gửi đủ tập aliases', () => {
    const baseValues = equipmentToFormValues(CABLE_CROSSOVER_EQUIPMENT);

    // Không đổi gì → null
    expect(diffEquipment(CABLE_CROSSOVER_EQUIPMENT, baseValues)).toBeNull();

    // Chỉ đổi name
    const nameOnly = diffEquipment(CABLE_CROSSOVER_EQUIPMENT, {
      ...baseValues,
      name: '  Máy kéo cáp đôi (sửa)  ',
    });
    expect(nameOnly).toEqual({ name: 'Máy kéo cáp đôi (sửa)' });
    expect(nameOnly).not.toHaveProperty('image_media_id');

    // Chỉ đổi synonym → gửi đủ aliases gồm cả ai_label
    const synonymOnly = diffEquipment(CABLE_CROSSOVER_EQUIPMENT, {
      ...baseValues,
      synonyms: ['máy cáp', 'tạ cáp', 'cáp đôi'],
    });
    expect(synonymOnly).toEqual({
      aliases: [
        { alias: 'máy cáp', alias_type: 'synonym' },
        { alias: 'tạ cáp', alias_type: 'synonym' },
        { alias: 'cáp đôi', alias_type: 'synonym' },
        { alias: 'cable_crossover_machine', alias_type: 'ai_label' },
      ],
    });

    // Xoá name_en/description về rỗng → gửi null
    const cleared = diffEquipment(CABLE_CROSSOVER_EQUIPMENT, {
      ...baseValues,
      name_en: '   ',
      description: '',
    });
    expect(cleared).toEqual({ name_en: null, description: null });
  });

  it('ADMCR-01 (c) getParentOptions loại chính nút đang sửa và mọi hậu duệ', () => {
    const editingBack = getParentOptions(MUSCLE_GROUP_TREE_FIXTURE, 2);
    expect(editingBack.map((o) => o.value)).toEqual([1]);
    expect(editingBack).toEqual([{ value: 1, label: 'Ngực' }]);

    const creating = getParentOptions(MUSCLE_GROUP_TREE_FIXTURE);
    expect(creating.map((o) => o.value)).toEqual([2, 7, 9, 1]);
  });

  it('ADMCR-01 (d) validatePlanExercise kiểm 3 ràng buộc chéo của bài tập', () => {
    // Thiếu cả target_reps_min lẫn target_duration_seconds
    const missingTarget = validatePlanExercise({ exercise_id: 10, target_sets: 3 });
    expect(typeof missingTarget).toBe('string');
    expect(missingTarget).toBeTruthy();

    // reps_max 6 < reps_min 8
    const invalidReps = validatePlanExercise({
      exercise_id: 10,
      target_sets: 3,
      target_reps_min: 8,
      target_reps_max: 6,
    });
    expect(typeof invalidReps).toBe('string');
    expect(invalidReps).toBeTruthy();

    // Tempo chỉ 2/4 pha
    const partialTempo = validatePlanExercise({
      exercise_id: 10,
      target_sets: 3,
      target_reps_min: 8,
      target_reps_max: 10,
      tempo_eccentric_s: 3,
      tempo_pause_bottom_s: 1,
    });
    expect(typeof partialTempo).toBe('string');
    expect(partialTempo).toBeTruthy();

    // Bài hợp lệ 3×8–10
    expect(
      validatePlanExercise({
        exercise_id: 10,
        target_sets: 3,
        target_reps_min: 8,
        target_reps_max: 10,
      }),
    ).toBeNull();

    // Hợp lệ: giữ tĩnh (duration) và tempo đủ 4 pha kể cả pha 0
    expect(
      validatePlanExercise({
        exercise_id: 40,
        target_sets: 3,
        target_duration_seconds: 45,
        tempo_eccentric_s: 3,
        tempo_pause_bottom_s: 1,
        tempo_concentric_s: 1,
        tempo_pause_top_s: 0,
      }),
    ).toBeNull();
  });

  it('ADMCR-01 (e) buildPlanTemplatePayload trim tên, bỏ field rỗng và không gửi day_no/order_no', () => {
    const payload = buildPlanTemplatePayload({
      name: '  Giáo án test 2 buổi  ',
      description: '   ',
      goal_type_id: 2,
      difficulty_level_id: null,
      duration_weeks: 6,
      status: 'draft',
      days: [
        {
          name: '  Kéo lưng  ',
          notes: '',
          exercises: [
            {
              exercise_id: 10,
              target_sets: 3,
              target_reps_min: 8,
              target_reps_max: 10,
              target_duration_seconds: undefined,
              target_weight_kg: 15,
              target_rpe: 8,
              rest_seconds: 90,
              tempo_eccentric_s: 3,
              tempo_pause_bottom_s: 1,
              tempo_concentric_s: 1,
              tempo_pause_top_s: 0,
              notes: '   ',
            },
          ],
        },
        {
          name: 'Core',
          exercises: [
            {
              exercise_id: 40,
              target_sets: 3,
              target_duration_seconds: 45,
              target_reps_min: null,
              notes: '',
            },
          ],
        },
      ],
    });

    expect(payload).toEqual({
      name: 'Giáo án test 2 buổi',
      goal_type_id: 2,
      duration_weeks: 6,
      status: 'draft',
      days: [
        {
          name: 'Kéo lưng',
          exercises: [
            {
              exercise_id: 10,
              target_sets: 3,
              target_reps_min: 8,
              target_reps_max: 10,
              target_weight_kg: 15,
              target_rpe: 8,
              rest_seconds: 90,
              tempo_eccentric_s: 3,
              tempo_pause_bottom_s: 1,
              tempo_concentric_s: 1,
              tempo_pause_top_s: 0,
            },
          ],
        },
        {
          name: 'Core',
          exercises: [
            {
              exercise_id: 40,
              target_sets: 3,
              target_duration_seconds: 45,
            },
          ],
        },
      ],
    });
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('difficulty_level_id');
    expect(payload.days[0]).not.toHaveProperty('day_no');
    expect(payload.days[0]).not.toHaveProperty('notes');
    expect(payload.days[0].exercises[0]).not.toHaveProperty('order_no');
    expect(payload.days[0].exercises[0]).not.toHaveProperty('target_duration_seconds');
  });

  it('ADMCR-01 (f) parsePlanStatus chuẩn hoá trạng thái hợp lệ và mặc định active', () => {
    expect(parsePlanStatus('xyz')).toBe('active');
    expect(parsePlanStatus('draft')).toBe('draft');
    expect(parsePlanStatus('active')).toBe('active');
    expect(parsePlanStatus('archived')).toBe('archived');
    expect(parsePlanStatus(null)).toBe('active');
    expect(parsePlanStatus(undefined)).toBe('active');
  });

  it('buildEquipmentCreatePayload trim chuỗi, bỏ ô trống và không bao giờ gửi image_media_id', () => {
    const payload = buildEquipmentCreatePayload({
      code: ' test_belt_squat ',
      name: '  Máy Squat Đai  ',
      name_en: 'Belt Squat',
      description: '   ',
      category_id: 2,
      synonyms: ['Máy squat đai'],
      ai_labels: ['belt_squat_machine'],
    });
    expect(payload).toEqual({
      code: 'test_belt_squat',
      name: 'Máy Squat Đai',
      name_en: 'Belt Squat',
      category_id: 2,
      aliases: [
        { alias: 'máy squat đai', alias_type: 'synonym' },
        { alias: 'belt_squat_machine', alias_type: 'ai_label' },
      ],
    });
    expect(payload).not.toHaveProperty('description');
    expect(payload).not.toHaveProperty('image_media_id');
  });

  it('buildMuscleGroupCreatePayload không gửi key thừa theo loại nút và bỏ heatmap trống', () => {
    const rootPayload = buildMuscleGroupCreatePayload({
      code: 'test_neck_root',
      name: '  Cổ ',
      node_type: 'root',
      body_region_id: 1,
      parent_id: 2,
      heatmap_region_key: '   ',
      base_recovery_hours: 36,
      display_order: 10,
    });
    expect(rootPayload).toEqual({
      code: 'test_neck_root',
      name: 'Cổ',
      body_region_id: 1,
      base_recovery_hours: 36,
      display_order: 10,
    });
    expect(rootPayload).not.toHaveProperty('parent_id');
    expect(rootPayload).not.toHaveProperty('heatmap_region_key');

    const childPayload = buildMuscleGroupCreatePayload({
      code: 'test_neck_front',
      name: 'Cơ cổ trước',
      node_type: 'child',
      parent_id: 2,
      body_region_id: 1,
      heatmap_region_key: ' test_neck_front ',
      base_recovery_hours: 48,
      display_order: 0,
    });
    expect(childPayload).toEqual({
      code: 'test_neck_front',
      name: 'Cơ cổ trước',
      parent_id: 2,
      heatmap_region_key: 'test_neck_front',
      base_recovery_hours: 48,
      display_order: 0,
    });
    expect(childPayload).not.toHaveProperty('body_region_id');
  });

  it('diffMuscleGroup gửi cặp parent_id/body_region_id khi đổi loại nút và null khi xoá heatmap', () => {
    const latsForm = muscleGroupToFormValues(LATS_MUSCLE_ADMIN);
    expect(diffMuscleGroup(LATS_MUSCLE_ADMIN, latsForm)).toBeNull();

    // Đổi nút con → nút gốc
    expect(
      diffMuscleGroup(LATS_MUSCLE_ADMIN, {
        ...latsForm,
        node_type: 'root',
        body_region_id: 1,
      }),
    ).toEqual({ parent_id: null, body_region_id: 1 });

    // Đổi nút gốc → nút con
    const backForm = muscleGroupToFormValues(BACK_MUSCLE_ADMIN);
    expect(
      diffMuscleGroup(BACK_MUSCLE_ADMIN, {
        ...backForm,
        node_type: 'child',
        parent_id: 1,
      }),
    ).toEqual({ body_region_id: null, parent_id: 1 });

    // Xoá heatmap_region_key khi sửa → gửi null
    expect(
      diffMuscleGroup(LATS_MUSCLE_ADMIN, {
        ...latsForm,
        heatmap_region_key: '  ',
      }),
    ).toEqual({ heatmap_region_key: null });
  });

  it('diffPlanTemplate chỉ gửi field đổi và chỉ gửi days khi buổi/bài đổi', () => {
    const baseValues = planDetailToFormValues(PLAN_DRAFT_DETAIL);
    expect(diffPlanTemplate(PLAN_DRAFT_DETAIL, baseValues)).toBeNull();

    // Chỉ đổi metadata và status → không gửi days
    const metaPatch = diffPlanTemplate(PLAN_DRAFT_DETAIL, {
      ...baseValues,
      name: '  Mẫu mới kích hoạt  ',
      status: 'active',
    });
    expect(metaPatch).toEqual({ name: 'Mẫu mới kích hoạt', status: 'active' });
    expect(metaPatch).not.toHaveProperty('days');

    // Đổi chỉ tiêu bài tập → gửi days đủ cấu trúc
    const daysPatch = diffPlanTemplate(PLAN_DRAFT_DETAIL, {
      ...baseValues,
      days: [
        {
          ...baseValues.days[0],
          exercises: [
            {
              ...baseValues.days[0].exercises![0],
              target_sets: 4,
            },
          ],
        },
      ],
    });
    expect(daysPatch).toEqual({
      days: [
        {
          name: 'Ngày 1',
          exercises: [
            {
              exercise_id: 10,
              target_sets: 4,
              target_reps_min: 8,
              target_reps_max: 10,
              target_weight_kg: 15,
              rest_seconds: 90,
            },
          ],
        },
      ],
    });

    // Xoá các field tuỳ chọn về rỗng/null → gửi null
    const clearedPatch = diffPlanTemplate(PLAN_DRAFT_DETAIL, {
      ...baseValues,
      description: '',
      goal_type_id: null,
      difficulty_level_id: null,
      duration_weeks: null,
    });
    expect(clearedPatch).toEqual({
      description: null,
      goal_type_id: null,
      difficulty_level_id: null,
      duration_weeks: null,
    });
  });

  it('fieldPathFromApi đổi field dạng chấm sang mảng name path với chỉ số kiểu số', () => {
    expect(fieldPathFromApi('days.0.exercises.1.target_reps_max')).toEqual([
      'days',
      0,
      'exercises',
      1,
      'target_reps_max',
    ]);
    expect(fieldPathFromApi('code')).toEqual(['code']);
    expect(fieldPathFromApi('days.0.name')).toEqual(['days', 0, 'name']);
  });
});
