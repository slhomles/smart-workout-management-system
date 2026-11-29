// Stack cho màn quét thiết bị (spec fe-equipment-scanner §2.1): chưa đăng nhập thì chuyển về /login,
// giống `account/_layout.tsx`. Màn quét tự có nút "Quay lại" nên ẩn header mặc định.
import { Redirect, Stack } from 'expo-router';

import { AUTH_REQUIRED } from '@/constants/features';
import { useSession } from '@/store/session';

export default function EquipmentScannerLayout() {
  const status = useSession((state) => state.status);
  if (AUTH_REQUIRED && status === 'signedOut') return <Redirect href="/login" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
