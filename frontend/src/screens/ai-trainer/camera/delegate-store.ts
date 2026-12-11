/**
 * Lớp lưu lựa chọn delegate GPU/CPU trong SecureStore (spec fe-pose-engine-v3 §2.5).
 * Mọi lỗi đọc/ghi (kể cả trên web không có SecureStore) đều được xử lý an toàn, không throw và không log.
 */
import * as SecureStore from 'expo-secure-store';

import {
  POSE_DELEGATE_STORE_KEY,
  parseStoredDelegate,
  type StoredDelegate,
} from './delegate-policy';

export async function loadStoredDelegate(): Promise<StoredDelegate | null> {
  try {
    const raw = await SecureStore.getItemAsync(POSE_DELEGATE_STORE_KEY);
    return parseStoredDelegate(raw);
  } catch {
    return null;
  }
}

export async function saveStoredDelegate(value: StoredDelegate): Promise<void> {
  try {
    await SecureStore.setItemAsync(POSE_DELEGATE_STORE_KEY, value);
  } catch {
    return;
  }
}
