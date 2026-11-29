/**
 * Chụp hoặc chọn ảnh bằng `expo-image-picker` (spec fe-progress-gallery §2.2 "Thêm ảnh" bước 1; §6 ý 1).
 * Trả kết quả đã kiểm định dạng và dung lượng để màn chỉ việc hiện lỗi hoặc chuyển sang bước 2.
 */
import * as ImagePicker from 'expo-image-picker';

import type { CaptureSource, PickedAsset } from '@/types/progress-gallery';

import { validateAsset } from './gallery-utils';

/**
 * `exif: false` vì không gửi `taken_at` (spec §6 ý 4, Q4); `quality < 1` để picker iOS thường trả JPEG
 * thay vì HEIC (Q5).
 */
export const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };

export const CAMERA_PERMISSION_MESSAGE = 'Cần quyền truy cập camera để chụp ảnh';

export type PickOutcome =
  | { kind: 'picked'; asset: PickedAsset }
  | { kind: 'error'; message: string }
  | { kind: 'canceled' };

const CANCELED: PickOutcome = { kind: 'canceled' };

/** Camera phải xin quyền trước; thư viện dùng picker hệ thống nên không cần (spec §2.2 "Thêm ảnh"). */
async function launchPicker(source: CaptureSource): Promise<ImagePicker.ImagePickerResult | null> {
  if (source === 'library') return ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return null;
  return ImagePicker.launchCameraAsync(PICKER_OPTIONS);
}

/** `null` từ `launchPicker` nghĩa là camera bị từ chối quyền. */
export async function pickPhoto(source: CaptureSource): Promise<PickOutcome> {
  const result = await launchPicker(source);
  if (result === null) return { kind: 'error', message: CAMERA_PERMISSION_MESSAGE };
  const asset = result.canceled ? undefined : result.assets[0];
  if (asset === undefined) return CANCELED;
  const message = validateAsset(asset);
  return message === null ? { kind: 'picked', asset } : { kind: 'error', message };
}
