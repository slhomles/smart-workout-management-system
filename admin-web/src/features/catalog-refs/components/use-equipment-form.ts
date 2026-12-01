/** Hook quản lý trạng thái, nạp chi tiết, gửi và xử lý lỗi cho EquipmentFormDrawer. */
import { Form, type FormInstance } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getErrorCode,
  getErrorDetails,
  getErrorMessage,
  toAntdFieldErrors,
} from '@/services/api/errors';
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_CONFLICT_MESSAGE,
  notFoundMessage,
  PERMISSION_DENIED_MESSAGE,
} from '../constants';
import { useCreateEquipment, useEquipmentDetail, useUpdateEquipment } from '../hooks';
import type { EquipmentAdmin, EquipmentFormValues } from '../types';
import { buildEquipmentCreatePayload, diffEquipment, equipmentToFormValues } from '../utils';

export interface UseEquipmentFormOptions {
  open: boolean;
  editingId: number | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onNotFound: (message: string) => void;
}

type EquipmentFieldName = keyof EquipmentFormValues;

const FIELD_MAP: Readonly<Record<string, EquipmentFieldName>> = {
  code: 'code',
  name: 'name',
  name_en: 'name_en',
  category_id: 'category_id',
  description: 'description',
  synonyms: 'synonyms',
  ai_labels: 'ai_labels',
};

const EMPTY_FORM_VALUES: Partial<EquipmentFormValues> = {
  code: '',
  name: '',
  name_en: '',
  description: '',
  category_id: undefined,
  synonyms: [],
  ai_labels: [],
};

function mapFieldName(apiField: string): EquipmentFieldName | null {
  if (apiField === 'aliases' || apiField.startsWith('aliases.')) {
    return 'synonyms';
  }
  return FIELD_MAP[apiField] ?? null;
}

function applyValidationErrors(form: FormInstance<EquipmentFormValues>, err: unknown): string | null {
  const grouped = new Map<EquipmentFieldName, string[]>();
  const unmapped: string[] = [];

  for (const item of toAntdFieldErrors(err)) {
    const target = mapFieldName(item.name);
    if (!target) {
      unmapped.push(...item.errors);
      continue;
    }
    const existing = grouped.get(target);
    grouped.set(target, existing ? [...existing, ...item.errors] : [...item.errors]);
  }

  for (const detail of getErrorDetails(err)) {
    if (!detail.field && detail.message) {
      unmapped.push(detail.message);
    }
  }

  const fieldErrors = Array.from(grouped, ([name, errors]) => ({ name, errors }));
  if (fieldErrors.length > 0) {
    form.setFields(fieldErrors);
    form.scrollToField(fieldErrors[0].name);
  }
  if (unmapped.length > 0) return unmapped.join(' ');
  return fieldErrors.length === 0 ? getErrorMessage(err) : null;
}

function buildCategoryOptions(detail?: EquipmentAdmin) {
  const base = EQUIPMENT_CATEGORIES.map((item) => ({ value: item.id, label: item.name }));
  if (!detail) return base;
  const hasExisting = EQUIPMENT_CATEGORIES.some((item) => item.id === detail.category.id);
  return hasExisting ? base : [...base, { value: detail.category.id, label: detail.category.name }];
}

function resolveSubmitError(
  form: FormInstance<EquipmentFormValues>,
  err: unknown,
  onNotFound: (message: string) => void,
): string | null {
  const code = getErrorCode(err);
  if (code === 'validation_error') return applyValidationErrors(form, err);
  if (code === 'conflict') return EQUIPMENT_CONFLICT_MESSAGE;
  if (code === 'not_found') {
    onNotFound(notFoundMessage('Thiết bị'));
    return null;
  }
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  return getErrorMessage(err);
}

interface SyncDetailFormOptions {
  open: boolean;
  isEditMode: boolean;
  form: FormInstance<EquipmentFormValues>;
  detail: EquipmentAdmin | undefined;
  isError: boolean;
  error: unknown;
  onNotFound: (message: string) => void;
}

function useSyncEquipmentForm(options: SyncDetailFormOptions) {
  const { open, isEditMode, form, detail, isError, error, onNotFound } = options;
  const handledNotFoundRef = useRef(false);

  useEffect(() => {
    if (!open) {
      handledNotFoundRef.current = false;
      return;
    }
    if (!isEditMode) {
      form.resetFields();
      form.setFieldsValue(EMPTY_FORM_VALUES);
    }
  }, [open, isEditMode, form]);

  useEffect(() => {
    if (!open || !isEditMode || !detail) return;
    form.resetFields();
    form.setFieldsValue(equipmentToFormValues(detail));
  }, [open, isEditMode, detail, form]);

  useEffect(() => {
    if (!open || !isEditMode || !isError || handledNotFoundRef.current) return;
    if (getErrorCode(error) === 'not_found') {
      handledNotFoundRef.current = true;
      onNotFound(notFoundMessage('Thiết bị'));
    }
  }, [open, isEditMode, isError, error, onNotFound]);
}

interface SubmitEquipmentOptions {
  form: FormInstance<EquipmentFormValues>;
  isEditMode: boolean;
  detail: EquipmentAdmin | undefined;
  onSuccess: (message: string) => void;
  onClose: () => void;
  onNotFound: (message: string) => void;
  onError: (message: string | null) => void;
  onSaved: () => void;
}

function useEquipmentSubmit(options: SubmitEquipmentOptions) {
  const { form, isEditMode, detail, onSuccess, onClose, onNotFound, onError, onSaved } = options;
  const createMutation = useCreateEquipment();
  const updateMutation = useUpdateEquipment();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);

  const submitValues = useCallback(
    async (values: EquipmentFormValues) => {
      if (submittingRef.current || (isEditMode && !detail)) return;
      submittingRef.current = true;
      setIsSubmitting(true);
      onError(null);
      try {
        if (isEditMode && detail) {
          const patch = diffEquipment(detail, values);
          if (patch) {
            const updated = await updateMutation.mutateAsync({ id: detail.id, patch });
            onSuccess(`Đã cập nhật thiết bị "${updated.name}"`);
          }
        } else {
          const created = await createMutation.mutateAsync(buildEquipmentCreatePayload(values));
          onSuccess(`Đã thêm thiết bị "${created.name}"`);
        }
        onSaved();
        onClose();
      } catch (err) {
        onError(resolveSubmitError(form, err, onNotFound));
      } finally {
        submittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [createMutation, detail, form, isEditMode, onClose, onError, onNotFound, onSaved, onSuccess, updateMutation],
  );

  return { isSubmitting, submittingRef, submitValues };
}

export function useEquipmentForm({
  open,
  editingId,
  onClose,
  onSuccess,
  onNotFound,
}: UseEquipmentFormOptions) {
  const isEditMode = editingId !== null;
  const [form] = Form.useForm<EquipmentFormValues>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isConfirmDiscardOpen, setIsConfirmDiscardOpen] = useState(false);

  const detailQuery = useEquipmentDetail(open && isEditMode ? editingId : null);
  const sessionKey = `${open ? '1' : '0'}:${editingId ?? 'new'}:${detailQuery.dataUpdatedAt}`;
  const [trackedSession, setTrackedSession] = useState(sessionKey);

  // Đồng bộ reset lỗi và cờ chưa lưu ngay khi mở/đổi bản ghi mà không gọi setState trong effect.
  if (trackedSession !== sessionKey) {
    setTrackedSession(sessionKey);
    setSubmitError(null);
    setHasUnsavedChanges(false);
    setIsConfirmDiscardOpen(false);
  }

  useSyncEquipmentForm({
    open,
    isEditMode,
    form,
    detail: detailQuery.data,
    isError: detailQuery.isError,
    error: detailQuery.error,
    onNotFound,
  });

  const clearDirty = useCallback(() => setHasUnsavedChanges(false), []);
  const { isSubmitting, submittingRef, submitValues } = useEquipmentSubmit({
    form,
    isEditMode,
    detail: detailQuery.data,
    onSuccess,
    onClose,
    onNotFound,
    onError: setSubmitError,
    onSaved: clearDirty,
  });

  const categoryOptions = useMemo(
    () => buildCategoryOptions(isEditMode ? detailQuery.data : undefined),
    [detailQuery.data, isEditMode],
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
    categoryOptions,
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
