/** Hook quản lý trạng thái biểu mẫu tạo/sửa giáo án mẫu, gửi POST/PATCH, xoá và chặn rời trang. */
import { Form, message, type FormInstance } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { type BlockerFunction, useBlocker, useNavigate } from 'react-router';
import {
  useCreatePlanTemplate,
  useDeletePlanTemplate,
  useUpdatePlanTemplate,
} from '../hooks';
import {
  buildPlanTemplatePayload,
  diffPlanTemplate,
  planDetailToFormValues,
} from '../plan-utils';
import type { PlanTemplateDetail, PlanTemplateFormValues } from '../types';
import {
  extractKnownExerciseLabels,
  focusPlanField,
  resolvePlanDeleteError,
  resolvePlanSubmitError,
} from './plan-template-editor-helpers';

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

function useKnownExerciseLabels(detail?: PlanTemplateDetail) {
  const [extraLabels, setExtraLabels] = useState<ReadonlyMap<number, string>>(() => new Map());

  const knownLabels = useMemo(() => {
    const merged = extractKnownExerciseLabels(detail);
    for (const [id, label] of extraLabels) {
      merged.set(id, label);
    }
    return merged;
  }, [detail, extraLabels]);

  const rememberLabel = useCallback((id: number, label: string) => {
    setExtraLabels((prev) => {
      if (prev.get(id) === label) return prev;
      const next = new Map(prev);
      next.set(id, label);
      return next;
    });
  }, []);

  return { knownLabels, rememberLabel };
}

interface SubmitFlowOptions {
  isCreateMode: boolean;
  detail?: PlanTemplateDetail;
  form: FormInstance<PlanTemplateFormValues>;
  markDirty: (next: boolean) => void;
  setFormError: (text: string | null) => void;
  onSuccessMessage: (text: string) => void;
  onInfoMessage: (text: string) => void;
}

function usePlanSubmitFlow(options: SubmitFlowOptions) {
  const navigate = useNavigate();
  const createMutation = useCreatePlanTemplate();
  const updateMutation = useUpdatePlanTemplate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);

  const runSubmit = async (values: PlanTemplateFormValues) => {
    if (options.isCreateMode) {
      const created = await createMutation.mutateAsync(buildPlanTemplatePayload(values));
      options.markDirty(false);
      // Dùng message toàn cục để toast không bị huỷ khi chuyển từ /new sang /:id/edit.
      void message.success(`Đã tạo giáo án mẫu "${created.name}"`);
      navigate(`/plan-templates/${created.id}/edit`);
      return;
    }
    if (!options.detail) return;
    const patch = diffPlanTemplate(options.detail, values);
    if (!patch) {
      options.markDirty(false);
      options.onInfoMessage('Không có thay đổi');
      return;
    }
    const updated = await updateMutation.mutateAsync({ id: options.detail.id, patch });
    options.form.setFieldsValue(planDetailToFormValues(updated));
    options.markDirty(false);
    options.onSuccessMessage(`Đã lưu thay đổi giáo án mẫu "${updated.name}"`);
  };

  const handleFinish = async (values: PlanTemplateFormValues) => {
    if (isSubmittingRef.current || createMutation.isPending || updateMutation.isPending) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    options.setFormError(null);
    try {
      await runSubmit(values);
    } catch (err) {
      options.setFormError(resolvePlanSubmitError(options.form, err));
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

export interface UsePlanTemplateEditorOptions {
  isCreateMode: boolean;
  detail?: PlanTemplateDetail;
  onSuccessMessage: (text: string) => void;
  onInfoMessage: (text: string) => void;
}

export function usePlanTemplateEditor({
  isCreateMode,
  detail,
  onSuccessMessage,
  onInfoMessage,
}: UsePlanTemplateEditorOptions) {
  const [form] = Form.useForm<PlanTemplateFormValues>();
  const navigate = useNavigate();
  const deleteMutation = useDeletePlanTemplate();
  const [formError, setFormError] = useState<string | null>(null);
  const { blocker, markDirty } = useUnsavedChangesGuard();
  const { knownLabels, rememberLabel } = useKnownExerciseLabels(detail);

  const submitFlow = usePlanSubmitFlow({
    isCreateMode,
    detail,
    form,
    markDirty,
    setFormError,
    onSuccessMessage,
    onInfoMessage,
  });

  const handleDelete = useCallback(async () => {
    if (!detail) return;
    setFormError(null);
    try {
      await deleteMutation.mutateAsync(detail.id);
      markDirty(false);
      void message.success(`Đã xoá giáo án mẫu "${detail.name}"`);
      navigate('/plan-templates');
    } catch (err) {
      setFormError(resolvePlanDeleteError(err));
    }
  }, [deleteMutation, detail, markDirty, navigate]);

  const handleFinishFailed = useCallback(
    (errorFields: Array<{ name: Array<string | number> }>) => {
      focusPlanField(form, errorFields[0]?.name);
    },
    [form],
  );

  return {
    form,
    formError,
    setFormError,
    isSubmitting: submitFlow.isSubmitting,
    blocker,
    markDirty,
    knownLabels,
    rememberLabel,
    handleFinish: submitFlow.handleFinish,
    handleFinishFailed,
    handleDelete,
  };
}
