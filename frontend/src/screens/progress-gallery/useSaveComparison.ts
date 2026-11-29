/** Trạng thái và thao tác lưu cặp so sánh của màn So sánh (spec fe-progress-gallery §2.2 "So sánh"). */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { useSingleFlight } from '@/hooks/auth/useSingleFlight';
import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import { emptyFormErrors } from '@/screens/auth/form-errors';
import { createPhotoComparison } from '@/services/progress-gallery';
import type { CreatePhotoComparisonRequest, PhotoComparison, ProgressPhoto } from '@/types/progress-gallery';

import { buildComparisonRequest, toCompareErrors, validateTitle, type CompareErrors } from './compare-form';

// Cùng key với `usePhotoComparisons`: danh sách "Cặp so sánh đã lưu" tải lại sau khi lưu cặp mới.
const PHOTO_COMPARISONS_KEY = ['photo-comparisons'];

export type PhotoPair = { before: ProgressPhoto; after: ProgressPhoto };

type SaveOutcome = { comparison: PhotoComparison; errors: null } | { comparison: null; errors: CompareErrors };

/** Lỗi thì trả lỗi để hiện trên form; thành công thì đánh dấu danh sách cặp đã lưu cần tải lại. */
async function saveComparison(queryClient: QueryClient, body: CreatePhotoComparisonRequest): Promise<SaveOutcome> {
  try {
    const comparison = await createPhotoComparison(body);
    // Không chờ tải lại: danh sách chỉ cần mới khi người dùng mở lại.
    void queryClient.invalidateQueries({ queryKey: PHOTO_COMPARISONS_KEY });
    return { comparison, errors: null };
  } catch (err) {
    return { comparison: null, errors: toCompareErrors(err) };
  }
}

export type SaveComparisonForm = ReturnType<typeof useSaveComparison>;

export function useSaveComparison({ before, after }: PhotoPair) {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [errors, setErrors] = useState<CompareErrors>(emptyFormErrors);
  // Chỉ báo "Đã lưu" khi lưu ngay tại màn này; cặp mở từ danh sách đã lưu thì không cần báo.
  const [isJustSaved, setIsJustSaved] = useState(false);

  const { run, isPending } = useSingleFlight(async () => {
    const clientErrors = validateTitle(title);
    setErrors(clientErrors);
    if (clientErrors.fields.title) return;
    const outcome = await saveComparison(queryClient, buildComparisonRequest(before, after, title));
    if (outcome.errors) {
      setErrors(outcome.errors);
      return;
    }
    setIsJustSaved(true);
    // Có `comparisonId` thì màn ẩn ô tiêu đề và nút lưu, tránh lưu trùng cặp (409 `conflict`).
    const { id, title: savedTitle } = outcome.comparison;
    useComparePair.getState().setPair({ before, after, comparisonId: id, title: savedTitle });
  });

  return { title, setTitle, errors, isSaving: isPending, isJustSaved, save: run };
}
