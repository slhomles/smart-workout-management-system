/** Hook quản lý trạng thái biểu mẫu tạo/sửa bài tập, submit, ánh xạ lỗi 422/409 và cảnh báo rời trang. */
import { useQueryClient } from '@tanstack/react-query';
import { App, Form, type FormInstance } from 'antd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type BlockerFunction, useBlocker, useNavigate } from 'react-router';
import { getErrorCode, getErrorDetails, getErrorMessage } from '@/services/api/errors';
import { updateExercise } from './api';
import { EXERCISE_EDITOR_TABS } from './constants';
import { exerciseKeys, useCreateExercise, useUpdateExercise } from './hooks';
import type {
  AntdNamePath,
  ExerciseAdminResponse,
  ExerciseEditorTabKey,
  ExerciseFormValues,
} from './types';
import {
  buildExerciseCreatePayload,
  buildExerciseUpdatePayload,
  getTabForErrorField,
  hasAnySubResourceInput,
  mapValidationErrors,
  slugifyExerciseName,
} from './utils';

const CREATE_CONFLICT_MESSAGE = 'Slug bài tập đã tồn tại. Vui lòng chọn slug khác.';
const EDIT_CONFLICT_MESSAGE =
  'Không thể lưu thay đổi do xung đột dữ liệu: slug đã tồn tại, mã lỗi sai trùng với bài tập khác hoặc lỗi sai đang được dữ liệu AI tham chiếu.';
const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';

type FormFieldData = Parameters<FormInstance<ExerciseFormValues>['setFields']>[0][number];

export const DEFAULT_CREATE_FORM_VALUES: Partial<ExerciseFormValues> = {
  slug: '',
  name: '',
  name_en: null,
  description: null,
  category: 'strength',
  mechanic: null,
  force_type: null,
  is_unilateral: false,
  met_value: null,
  supports_ai_tracking: false,
  muscles: [],
  equipment: [],
  instructions: [],
  mistakes: [],
  alternatives: [],
};

export function toExerciseFormValues(exercise: ExerciseAdminResponse): ExerciseFormValues {
  return {
    slug: exercise.slug,
    name: exercise.name,
    name_en: exercise.name_en,
    description: exercise.description,
    difficulty_level_id: exercise.difficulty.id,
    category: exercise.category,
    mechanic: exercise.mechanic,
    force_type: exercise.force_type,
    is_unilateral: exercise.is_unilateral,
    met_value: exercise.met_value,
    supports_ai_tracking: exercise.supports_ai_tracking,
    muscles: exercise.muscles.map(({ muscle_group_id, role, activation_ratio }) => ({
      muscle_group_id,
      role,
      activation_ratio,
    })),
    equipment: exercise.equipment.map(({ equipment_id, is_optional }) => ({
      equipment_id,
      is_optional,
    })),
    instructions: [...exercise.instructions]
      .sort((a, b) => a.step_no - b.step_no)
      .map((item) => item.content),
    mistakes: exercise.mistakes.map(
      ({ code, title, description, correction_cue, at_risk_joint, is_ai_detectable, display_order }) => ({
        code,
        title,
        description,
        correction_cue,
        at_risk_joint,
        is_ai_detectable,
        display_order,
      }),
    ),
    alternatives: exercise.alternatives.map(({ exercise_id, slug, name, note }) => ({
      alternative_exercise_id: exercise_id,
      slug,
      name,
      note,
    })),
  };
}

function focusFormField(
  form: FormInstance<ExerciseFormValues>,
  namePath: AntdNamePath | undefined,
): void {
  if (namePath === undefined) return;
  const instance = form.getFieldInstance(namePath) as { focus?: () => void } | undefined;
  instance?.focus?.();
}

interface SubmitErrorContext {
  isCreateMode: boolean;
  form: FormInstance<ExerciseFormValues>;
  setActiveTab: (tab: ExerciseEditorTabKey) => void;
  setFormError: (msg: string | null) => void;
}

function applyValidationErrors(err: unknown, ctx: SubmitErrorContext): void {
  const { fieldErrors, firstErrorTab, generalMessages } = mapValidationErrors(getErrorDetails(err));
  if (fieldErrors.length > 0) {
    const antdFields: FormFieldData[] = fieldErrors.map((item) => ({
      name: item.name as FormFieldData['name'],
      errors: item.errors,
    }));
    ctx.form.setFields(antdFields);
    if (firstErrorTab) ctx.setActiveTab(firstErrorTab);
    focusFormField(ctx.form, fieldErrors[0].name);
  }
  if (generalMessages.length > 0) {
    ctx.setFormError(generalMessages.join('; '));
  } else if (fieldErrors.length === 0) {
    ctx.setFormError(getErrorMessage(err));
  }
}

function applySubmitError(err: unknown, ctx: SubmitErrorContext): void {
  const code = getErrorCode(err);
  if (code === 'validation_error') {
    applyValidationErrors(err, ctx);
    return;
  }
  if (code === 'conflict') {
    ctx.setFormError(ctx.isCreateMode ? CREATE_CONFLICT_MESSAGE : EDIT_CONFLICT_MESSAGE);
    return;
  }
  if (code === 'permission_denied') {
    ctx.setFormError(PERMISSION_DENIED_MESSAGE);
    return;
  }
  ctx.setFormError(getErrorMessage(err));
}

function useUnsavedChangesGuard() {
  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);

  const markDirty = useCallback((next: boolean) => {
    isDirtyRef.current = next;
    setIsDirty(next);
  }, []);

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      isDirtyRef.current &&
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search),
    [],
  );
  const blocker = useBlocker(shouldBlock);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  return { blocker, markDirty };
}

interface SubmitFlowOptions {
  isCreateMode: boolean;
  exerciseId: number;
  form: FormInstance<ExerciseFormValues>;
  markDirty: (next: boolean) => void;
  setActiveTab: (tab: ExerciseEditorTabKey) => void;
  setFormError: (msg: string | null) => void;
  onSuccessMessage: (messageText: string) => void;
}

function useExerciseSubmitFlow(options: SubmitFlowOptions) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const createMutation = useCreateExercise();
  const updateMutation = useUpdateExercise(options.exerciseId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const runSubmit = async (values: ExerciseFormValues) => {
    if (options.isCreateMode) {
      const created = await createMutation.mutateAsync(buildExerciseCreatePayload(values));
      if (hasAnySubResourceInput(values)) {
        const patched = await updateExercise(
          created.id,
          buildExerciseUpdatePayload(values, { subResourcesOnly: true }),
        );
        queryClient.setQueryData(exerciseKeys.detail(created.id), patched);
      }
      options.markDirty(false);
      options.onSuccessMessage('Đã tạo bài tập mới');
      navigate(`/exercises/${created.id}/edit`);
      return;
    }
    const updated = await updateMutation.mutateAsync(buildExerciseUpdatePayload(values));
    options.form.setFieldsValue(toExerciseFormValues(updated));
    options.markDirty(false);
    options.onSuccessMessage('Đã lưu thay đổi bài tập');
  };

  const handleFinish = async (values: ExerciseFormValues) => {
    if (isSubmittingRef.current || createMutation.isPending || updateMutation.isPending) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    options.setFormError(null);
    try {
      await runSubmit(values);
    } catch (err) {
      applySubmitError(err, options);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return {
    isSubmitting: isSubmitting || createMutation.isPending || updateMutation.isPending,
    handleFinish,
  };
}

export interface UseExerciseEditorOptions {
  isCreateMode: boolean;
  exercise?: ExerciseAdminResponse;
  onSuccessMessage: (messageText: string) => void;
}

export function useExerciseEditor({
  isCreateMode,
  exercise,
  onSuccessMessage,
}: UseExerciseEditorOptions) {
  const [form] = Form.useForm<ExerciseFormValues>();
  const { message: appMessage } = App.useApp();
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<ExerciseEditorTabKey>(EXERCISE_EDITOR_TABS.GENERAL);
  const [formError, setFormError] = useState<string | null>(null);
  const hasManualSlugRef = useRef(!isCreateMode);
  const { blocker, markDirty } = useUnsavedChangesGuard();

  const submitFlow = useExerciseSubmitFlow({
    isCreateMode,
    exerciseId: exercise?.id ?? 0,
    form,
    markDirty,
    setActiveTab,
    setFormError,
    onSuccessMessage,
  });

  const handleNameChange = useCallback(
    (name: string) => {
      if (!isCreateMode || hasManualSlugRef.current) return;
      form.setFieldValue('slug', slugifyExerciseName(name));
    },
    [form, isCreateMode],
  );

  const handleSlugManualEdit = useCallback(() => {
    hasManualSlugRef.current = true;
  }, []);

  const handleFinishFailed = useCallback(
    (errorFields: Array<{ name: Array<string | number> }>) => {
      const firstPath = errorFields[0]?.name;
      if (!firstPath?.length) return;
      setActiveTab(getTabForErrorField(String(firstPath[0])));
      focusFormField(form, firstPath);
    },
    [form],
  );

  const handleDeleteSuccess = useCallback(
    (messageText: string) => {
      markDirty(false);
      // Dùng message từ Antd App context (bọc trên router) để toast giữ được khi rời trang mà vẫn unmount sạch.
      void appMessage.success(messageText);
      navigate('/exercises');
    },
    [appMessage, markDirty, navigate],
  );

  return {
    form,
    activeTab,
    setActiveTab,
    formError,
    setFormError,
    isSubmitting: submitFlow.isSubmitting,
    blocker,
    markDirty,
    handleNameChange,
    handleSlugManualEdit,
    handleFinish: submitFlow.handleFinish,
    handleFinishFailed,
    handleDeleteSuccess,
  };
}
