/** Hook quản lý trạng thái, nạp chi tiết, gửi và xử lý lỗi cho MuscleGroupFormDrawer. */
import { Form, type FormInstance } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getErrorCode } from '@/services/api/errors';
import { notFoundMessage } from '../constants';
import { useCreateMuscleGroup, useMuscleGroupDetail, useUpdateMuscleGroup } from '../hooks';
import type { MuscleGroup, MuscleGroupAdmin, MuscleGroupFormValues } from '../types';
import {
  buildMuscleGroupCreatePayload,
  diffMuscleGroup,
  getParentOptions,
  muscleGroupToFormValues,
} from '../utils';
import {
  buildBodyRegionOptions,
  EMPTY_MUSCLE_GROUP_FORM_VALUES,
  resolveMuscleGroupSubmitError,
} from './muscle-group-form-helpers';

export interface UseMuscleGroupFormOptions {
  open: boolean;
  editingId: number | null;
  tree: readonly MuscleGroup[];
  onClose: () => void;
  onSuccess: (message: string) => void;
  onNotFound: (message: string) => void;
}

interface SyncDetailFormOptions {
  open: boolean;
  isEditMode: boolean;
  form: FormInstance<MuscleGroupFormValues>;
  detail: MuscleGroupAdmin | undefined;
  isError: boolean;
  error: unknown;
  onNotFound: (message: string) => void;
}

function useSyncMuscleGroupForm(options: SyncDetailFormOptions) {
  const { open, isEditMode, form, detail, isError, error, onNotFound } = options;
  const handledNotFoundRef = useRef(false);

  useEffect(() => {
    if (!open) {
      handledNotFoundRef.current = false;
      return;
    }
    if (!isEditMode) {
      form.resetFields();
      form.setFieldsValue(EMPTY_MUSCLE_GROUP_FORM_VALUES);
    }
  }, [open, isEditMode, form]);

  useEffect(() => {
    if (!open || !isEditMode || !detail) return;
    form.resetFields();
    form.setFieldsValue(muscleGroupToFormValues(detail));
  }, [open, isEditMode, detail, form]);

  useEffect(() => {
    if (!open || !isEditMode || !isError || handledNotFoundRef.current) return;
    if (getErrorCode(error) === 'not_found') {
      handledNotFoundRef.current = true;
      onNotFound(notFoundMessage('Nhóm cơ'));
    }
  }, [open, isEditMode, isError, error, onNotFound]);
}

interface SubmitMuscleGroupOptions {
  form: FormInstance<MuscleGroupFormValues>;
  isEditMode: boolean;
  detail: MuscleGroupAdmin | undefined;
  onSuccess: (message: string) => void;
  onClose: () => void;
  onNotFound: (message: string) => void;
  onError: (message: string | null) => void;
  onSaved: () => void;
}

function useMuscleGroupSubmit(options: SubmitMuscleGroupOptions) {
  const { form, isEditMode, detail, onSuccess, onClose, onNotFound, onError, onSaved } = options;
  const createMutation = useCreateMuscleGroup();
  const updateMutation = useUpdateMuscleGroup();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const submitValues = useCallback(
    async (values: MuscleGroupFormValues) => {
      if (submittingRef.current || (isEditMode && !detail)) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      onError(null);
      try {
        if (isEditMode && detail) {
          const patch = diffMuscleGroup(detail, values);
          if (patch) {
            const updated = await updateMutation.mutateAsync({ id: detail.id, patch });
            onSuccess(`Đã cập nhật nhóm cơ "${updated.name}"`);
          }
        } else {
          const created = await createMutation.mutateAsync(buildMuscleGroupCreatePayload(values));
          onSuccess(`Đã thêm nhóm cơ "${created.name}"`);
        }
        onSaved();
        onClose();
      } catch (err) {
        onError(resolveMuscleGroupSubmitError(form, err, onNotFound));
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [
      createMutation,
      detail,
      form,
      isEditMode,
      onClose,
      onError,
      onNotFound,
      onSaved,
      onSuccess,
      updateMutation,
    ],
  );

  return { isSubmitting, submittingRef, submitValues };
}

export function useMuscleGroupForm({
  open,
  editingId,
  tree,
  onClose,
  onSuccess,
  onNotFound,
}: UseMuscleGroupFormOptions) {
  const isEditMode = editingId !== null;
  const [form] = Form.useForm<MuscleGroupFormValues>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isConfirmDiscardOpen, setIsConfirmDiscardOpen] = useState(false);

  const detailQuery = useMuscleGroupDetail(open && isEditMode ? editingId : null);
  const sessionKey = `${open ? '1' : '0'}:${editingId ?? 'new'}:${detailQuery.dataUpdatedAt}`;
  const [trackedSession, setTrackedSession] = useState(sessionKey);

  // Đồng bộ reset lỗi và cờ chưa lưu ngay khi mở/đổi bản ghi mà không gọi setState trong effect.
  if (trackedSession !== sessionKey) {
    setTrackedSession(sessionKey);
    setSubmitError(null);
    setHasUnsavedChanges(false);
    setIsConfirmDiscardOpen(false);
  }

  useSyncMuscleGroupForm({
    open,
    isEditMode,
    form,
    detail: detailQuery.data,
    isError: detailQuery.isError,
    error: detailQuery.error,
    onNotFound,
  });

  const clearDirty = useCallback(() => setHasUnsavedChanges(false), []);
  const { isSubmitting, submittingRef, submitValues } = useMuscleGroupSubmit({
    form,
    isEditMode,
    detail: detailQuery.data,
    onSuccess,
    onClose,
    onNotFound,
    onError: setSubmitError,
    onSaved: clearDirty,
  });

  const bodyRegionOptions = useMemo(
    () => buildBodyRegionOptions(isEditMode ? detailQuery.data : undefined),
    [detailQuery.data, isEditMode],
  );

  const parentOptions = useMemo(
    () => getParentOptions(tree, isEditMode ? editingId : null),
    [tree, isEditMode, editingId],
  );

  const requestClose = useCallback(() => {
    if (submittingRef.current) return;
    if (hasUnsavedChanges) {
      setIsConfirmDiscardOpen(true);
      return;
    }
    onClose();
  }, [hasUnsavedChanges, onClose, submittingRef]);

  const confirmDiscard = useCallback(() => {
    setIsConfirmDiscardOpen(false);
    setHasUnsavedChanges(false);
    onClose();
  }, [onClose]);

  return {
    form,
    isEditMode,
    detailQuery,
    bodyRegionOptions,
    parentOptions,
    submitError,
    isSubmitting,
    isConfirmDiscardOpen,
    markDirty: () => setHasUnsavedChanges(true),
    clearSubmitError: () => setSubmitError(null),
    submitValues,
    requestClose,
    confirmDiscard,
    cancelDiscard: () => setIsConfirmDiscardOpen(false),
  };
}
