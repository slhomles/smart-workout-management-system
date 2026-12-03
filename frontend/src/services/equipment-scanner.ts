/**
 * Service nhận diện thiết bị `/ai/equipment-scans` (spec fe-equipment-scanner §2.3; §6 ý 2, ý 8).
 * Trả thẳng `res.data`, không có `.data.data` (`Claude_api_respone.md` §1).
 */
import { Platform } from 'react-native';

import type { EquipmentScan, ScanUploadFile } from '@/types/equipment-scanner';

import { api } from './api/client';

// Ảnh tới 10 MB trên mạng di động cộng thời gian backend gọi AI, nên 20 giây mặc định có thể không đủ (spec §6 ý 8).
export const SCAN_TIMEOUT_MS = 60_000;

async function toWebBlob(file: ScanUploadFile): Promise<Blob> {
  const response = await fetch(file.uri);
  const blob = await response.blob();
  if (blob.type && blob.type !== 'application/octet-stream') return blob;
  return new Blob([blob], { type: file.type });
}

export async function createEquipmentScan(file: ScanUploadFile): Promise<EquipmentScan> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    // Trên trình duyệt, FormData không nhận object `{ uri, name, type }` của React Native; cần đọc thành Blob thật
    // và không ép cứng `Content-Type` để trình duyệt tự gắn boundary cho multipart.
    form.append('image', await toWebBlob(file), file.name);
    const res = await api.post<EquipmentScan>('/ai/equipment-scans', form, { timeout: SCAN_TIMEOUT_MS });
    return res.data;
  }
  // FormData của React Native gửi object `{ uri, name, type }` thành phần file; kiểu DOM chỉ khai báo Blob.
  form.append('image', file as unknown as Blob);
  const res = await api.post<EquipmentScan>('/ai/equipment-scans', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: SCAN_TIMEOUT_MS,
  });
  return res.data;
}
