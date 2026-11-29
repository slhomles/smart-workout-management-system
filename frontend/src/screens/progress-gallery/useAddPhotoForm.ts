/** Trạng thái và thao tác của màn Thêm ảnh (spec fe-progress-gallery §2.2 "Thêm ảnh"). */
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { useSingleFlight } from '@/hooks/auth/useSingleFlight';
import { emptyFormErrors } from '@/screens/auth/form-errors';
import { uploadProgressPhoto } from '@/services/progress-gallery';
import type { CaptureSource, PhotoAngle, UploadPhotoInput } from '@/types/progress-gallery';

import {
  buildUploadInput,
  toAddPhotoErrors,
  validateNote,
  type AddPhotoErrors,
  type PhotoDraft,
} from './add-photo-form';
import { pickPhoto } from './photo-picker';

// Tiền tố của mọi bộ lọc góc trong `useProgressPhotos`: invalidate tiền tố là lưới tải lại ở mọi góc.
const PROGRESS_PHOTOS_KEY = ['progress-photos'];
const DEFAULT_ANGLE: PhotoAngle = 'front';

/** Trả lỗi để hiện trên form nếu tải lên lỗi; thành công (kể cả `processing_status = 'failed'`) thì đánh dấu lưới cần tải lại. */
async function savePhoto(queryClient: QueryClient, input: UploadPhotoInput): Promise<AddPhotoErrors | null> {
  try {
    await uploadProgressPhoto(input);
  } catch (err) {
    return toAddPhotoErrors(err);
  }
  // Không chờ tải lại: lưới bên dưới tự cập nhật sau khi quay lại.
  void queryClient.invalidateQueries({ queryKey: PROGRESS_PHOTOS_KEY });
  return null;
}

/** Bước 1: chọn nguồn. Lỗi quyền camera hoặc ảnh không hợp lệ thì vẫn ở bước 1 và hiện thông điệp. */
function usePhotoDraft() {
  const [draft, setDraft] = useState<PhotoDraft | null>(null);
  const [pickError, setPickError] = useState<string | null>(null);
  // Ref thay state: `run` gọi tác vụ ngay trong cùng lượt bấm, state mới chưa kịp render.
  const sourceRef = useRef<CaptureSource>('library');

  // Chặn mở hai picker cùng lúc khi bấm liên tiếp.
  const { run, isPending } = useSingleFlight(async () => {
    const source = sourceRef.current;
    const outcome = await pickPhoto(source);
    if (outcome.kind === 'canceled') return;
    if (outcome.kind === 'error') {
      setPickError(outcome.message);
      return;
    }
    setPickError(null);
    setDraft({ asset: outcome.asset, captureSource: source });
  });

  const pick = (next: CaptureSource) => {
    sourceRef.current = next;
    void run();
  };
  return { draft, setDraft, pickError, isPicking: isPending, pick };
}

export type AddPhotoForm = ReturnType<typeof useAddPhotoForm>;

export function useAddPhotoForm() {
  const queryClient = useQueryClient();
  const photo = usePhotoDraft();
  const [angle, setAngle] = useState<PhotoAngle>(DEFAULT_ANGLE);
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<AddPhotoErrors>(emptyFormErrors);

  const { run, isPending } = useSingleFlight(async () => {
    if (photo.draft === null) return;
    const clientErrors = validateNote(note);
    setErrors(clientErrors);
    if (clientErrors.fields.note) return;
    const serverErrors = await savePhoto(queryClient, buildUploadInput(photo.draft, angle, note));
    if (serverErrors) setErrors(serverErrors);
    else router.back();
  });

  /** Về bước chọn nguồn: xoá ảnh và mọi lỗi; giữ góc chụp và ghi chú đã nhập. */
  const pickAgain = () => {
    photo.setDraft(null);
    setErrors(emptyFormErrors());
  };

  return { ...photo, angle, setAngle, note, setNote, errors, isSaving: isPending, save: run, pickAgain };
}
