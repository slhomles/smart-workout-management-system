/** Hook đăng nhập Google dùng chung cho màn Đăng nhập và Đăng ký (doc 04 §4.11, §7 ý 9). */
import { router } from 'expo-router';
import { useRef, useState } from 'react';

import { toLoginErrors } from './login-errors';
import { signInWithGoogle } from './sign-in';

export function useGoogleSignIn() {
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  // Chặn bấm lặp trong cùng khung hình trước khi React kịp render trạng thái disabled.
  const isLoadingRef = useRef(false);

  const clearError = () => setError(null);

  const submit = async () => {
    if (isLoadingRef.current) return;
    isLoadingRef.current = true;
    setIsLoading(true);
    setError(null);
    try {
      const res = await signInWithGoogle();
      if (res) router.replace('/');
    } catch (err) {
      setError(toLoginErrors(err).form ?? 'Đã có lỗi, vui lòng thử lại');
    } finally {
      isLoadingRef.current = false;
      setIsLoading(false);
    }
  };

  return { error, isLoading, submit, clearError };
}
