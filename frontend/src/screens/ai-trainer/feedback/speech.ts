/**
 * Adapter nạp lười `expo-speech` cho phản hồi giọng nói tiếng Việt (spec fe-ai-trainer-ux-v3 §2.2).
 * Nếu môi trường thiếu module native (web, test, APK cũ), trả bản no-op với `isAvailable: false`.
 */

export const SPEECH_LANGUAGE = 'vi-VN';

export type SpeechCallbacks = {
  onDone?: () => void;
  onStopped?: () => void;
  onError?: () => void;
};

export type SpeechAdapter = {
  readonly isAvailable: boolean;
  speak(text: string, callbacks?: SpeechCallbacks): void;
  stop(): void;
  hasVietnameseVoice(): Promise<boolean>;
};

type SpeechVoiceLike = {
  language?: unknown;
};

type SpeechModuleLike = {
  speak: (text: string, options: { language: string } & SpeechCallbacks) => unknown;
  stop: () => unknown;
  getAvailableVoicesAsync?: () => Promise<unknown>;
};

const VIETNAMESE_LANGUAGE_RE = /^vi([-_]|$)/i;

const NOOP_SPEECH_ADAPTER: SpeechAdapter = {
  isAvailable: false,
  speak: () => undefined,
  stop: () => undefined,
  hasVietnameseVoice: async () => false,
};

function isSpeechModule(mod: unknown): mod is SpeechModuleLike {
  if (typeof mod !== 'object' || mod === null) return false;
  const candidate = mod as Record<string, unknown>;
  return typeof candidate.speak === 'function' && typeof candidate.stop === 'function';
}

function loadSpeechModule(): SpeechModuleLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lười thư viện native để web/test/APK cũ không crash (spec §2.2).
    const mod: unknown = require('expo-speech');
    return isSpeechModule(mod) ? mod : null;
  } catch {
    return null;
  }
}

function isVietnameseVoice(voice: unknown): boolean {
  if (typeof voice !== 'object' || voice === null) return false;
  const language = (voice as SpeechVoiceLike).language;
  return typeof language === 'string' && VIETNAMESE_LANGUAGE_RE.test(language);
}

async function checkVietnameseVoice(mod: SpeechModuleLike): Promise<boolean> {
  if (typeof mod.getAvailableVoicesAsync !== 'function') return true;
  try {
    const voices = await mod.getAvailableVoicesAsync();
    if (!Array.isArray(voices)) return true;
    return voices.some(isVietnameseVoice);
  } catch {
    return false;
  }
}

export function createSpeechAdapter(): SpeechAdapter {
  const mod = loadSpeechModule();
  if (!mod) return NOOP_SPEECH_ADAPTER;

  return {
    isAvailable: true,
    speak(text: string, callbacks?: SpeechCallbacks): void {
      try {
        const options = callbacks ? { language: SPEECH_LANGUAGE, ...callbacks } : { language: SPEECH_LANGUAGE };
        mod.speak(text, options);
      } catch {
        return;
      }
    },
    stop(): void {
      try {
        const result = mod.stop();
        void Promise.resolve(result).catch(() => undefined);
      } catch {
        return;
      }
    },
    hasVietnameseVoice: () => checkVietnameseVoice(mod),
  };
}
