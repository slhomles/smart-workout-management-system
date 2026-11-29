// Stack cho màn Camera AI (spec fe-ai-trainer §2.1, §6 ý 3): chưa đăng nhập thì chuyển về /login,
// giống `workout/_layout.tsx`. Màn tự có nút "Quay lại" nên ẩn header mặc định.
import { Redirect, Stack } from 'expo-router';

import { AUTH_REQUIRED } from '@/constants/features';
import { useSession } from '@/store/session';

export default function AiTrainerLayout() {
  const status = useSession((state) => state.status);
  if (AUTH_REQUIRED && status === 'signedOut') return <Redirect href="/login" />;
  return <Stack screenOptions={{ headerShown: false }} />;
}
