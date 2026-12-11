/**
 * Hook đọc/lưu lựa chọn tắt tiếng phản hồi AI trong SecureStore (spec fe-ai-trainer-ux-v3 §2.2).
 * Mọi lỗi đọc/ghi được xử lý an toàn, không throw và không log.
 */
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useRef, useState } from 'react';

export const AI_TRAINER_MUTED_KEY = 'ai_trainer_muted_v1';

export type MutePreference = {
  isMuted: boolean;
  isLoaded: boolean;
  toggleMute: () => void;
};

async function loadStoredMuted(): Promise<boolean> {
  try {
    const raw = await SecureStore.getItemAsync(AI_TRAINER_MUTED_KEY);
    return raw === 'true';
  } catch {
    return false;
  }
}

async function saveStoredMuted(isMuted: boolean): Promise<void> {
  try {
    await SecureStore.setItemAsync(AI_TRAINER_MUTED_KEY, isMuted ? 'true' : 'false');
  } catch {
    return;
  }
}

export function useMutePreference(): MutePreference {
  const [isMuted, setIsMuted] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const isMutedRef = useRef(false);
  const hasToggledRef = useRef(false);

  useEffect(() => {
    let isCancelled = false;

    async function hydrate(): Promise<void> {
      const stored = await loadStoredMuted();
      if (isCancelled) return;
      if (!hasToggledRef.current) {
        isMutedRef.current = stored;
        setIsMuted(stored);
      }
      setIsLoaded(true);
    }

    void hydrate();
    return () => {
      isCancelled = true;
    };
  }, []);

  const toggleMute = useCallback(() => {
    hasToggledRef.current = true;
    const next = !isMutedRef.current;
    isMutedRef.current = next;
    setIsMuted(next);
    void saveStoredMuted(next);
  }, []);

  return { isMuted, isLoaded, toggleMute };
}
