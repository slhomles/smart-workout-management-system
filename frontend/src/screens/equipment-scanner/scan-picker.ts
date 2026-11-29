/**
 * Chụp hoặc chọn ảnh máy tập bằng `expo-image-picker` (spec fe-equipment-scanner §2.2 "Chụp ảnh / chọn ảnh").
 * Trả kết quả đã kiểm định dạng và dung lượng để màn chỉ việc hiện lỗi hoặc gửi ảnh đi nhận diện.
 * Không dùng `progress-gallery/photo-picker.ts`: thông điệp quyền camera và cách kiểm ảnh khác module đó.
 */
import * as ImagePicker from 'expo-image-picker';

import type { PickedAsset, ScanUploadFile } from '@/types/equipment-scanner';

import { PICKER_OPTIONS, toScanUpload } from './scan-utils';

export type ScanSource = 'camera' | 'library';

export const CAMERA_PERMISSION_MESSAGE = 'Cần quyền truy cập camera để chụp ảnh. Bạn có thể chọn ảnh từ thư viện';

export type ScanPickOutcome =
  | { kind: 'picked'; asset: PickedAsset; file: ScanUploadFile }
  | { kind: 'error'; message: string }
  | { kind: 'canceled' };

const CANCELED: ScanPickOutcome = { kind: 'canceled' };

/** Camera phải xin quyền trước; thư viện dùng picker hệ thống nên không xin quyền camera. `null` là bị từ chối. */
async function launchPicker(source: ScanSource): Promise<ImagePicker.ImagePickerResult | null> {
  if (source === 'library') return ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (permission.granted !== true) return null;
  return ImagePicker.launchCameraAsync(PICKER_OPTIONS);
}

export async function pickScanImage(source: ScanSource): Promise<ScanPickOutcome> {
  const result = await launchPicker(source);
  if (result === null) return { kind: 'error', message: CAMERA_PERMISSION_MESSAGE };
  // Một số nền tảng trả `assets: null` hoặc mảng rỗng khi người dùng thoát picker.
  const asset = result.canceled ? undefined : result.assets?.[0];
  if (asset === undefined) return CANCELED;
  const upload = toScanUpload(asset);
  return upload.ok ? { kind: 'picked', asset, file: upload.file } : { kind: 'error', message: upload.error };
}
