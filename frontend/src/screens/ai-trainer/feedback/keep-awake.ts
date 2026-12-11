/**
 * Adapter nạp lười `expo-keep-awake` để giữ màn hình sáng khi đang tập (spec fe-ai-trainer-ux-v3 §2.2).
 * Nếu môi trường thiếu module native (web, test, APK cũ), trả bản no-op với `isAvailable: false`.
 */

export const TRAINER_KEEP_AWAKE_TAG = 'ai-trainer';

export type KeepAwakeAdapter = {
  readonly isAvailable: boolean;
  activate(tag?: string): Promise<void>;
  deactivate(tag?: string): Promise<void>;
};

type KeepAwakeFn = (tag: string) => unknown;

type KeepAwakeModuleLike = {
  activate: KeepAwakeFn;
  deactivate: KeepAwakeFn;
};

const NOOP_KEEP_AWAKE_ADAPTER: KeepAwakeAdapter = {
  isAvailable: false,
  activate: async () => undefined,
  deactivate: async () => undefined,
};

function pickActivateFn(candidate: Record<string, unknown>): KeepAwakeFn | null {
  if (typeof candidate.activateKeepAwakeAsync === 'function') {
    return candidate.activateKeepAwakeAsync as KeepAwakeFn;
  }
  if (typeof candidate.activateKeepAwake === 'function') {
    return candidate.activateKeepAwake as KeepAwakeFn;
  }
  return null;
}

function loadKeepAwakeModule(): KeepAwakeModuleLike | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lười thư viện native để web/test/APK cũ không crash (spec §2.2).
    const mod: unknown = require('expo-keep-awake');
    if (typeof mod !== 'object' || mod === null) return null;
    const candidate = mod as Record<string, unknown>;
    const activate = pickActivateFn(candidate);
    if (!activate || typeof candidate.deactivateKeepAwake !== 'function') return null;
    return {
      activate,
      deactivate: candidate.deactivateKeepAwake as KeepAwakeFn,
    };
  } catch {
    return null;
  }
}

async function runSafely(fn: KeepAwakeFn, tag: string): Promise<void> {
  try {
    await fn(tag);
  } catch {
    return;
  }
}

export function createKeepAwakeAdapter(): KeepAwakeAdapter {
  const mod = loadKeepAwakeModule();
  if (!mod) return NOOP_KEEP_AWAKE_ADAPTER;

  return {
    isAvailable: true,
    activate: (tag = TRAINER_KEEP_AWAKE_TAG) => runSafely(mod.activate, tag),
    deactivate: (tag = TRAINER_KEEP_AWAKE_TAG) => runSafely(mod.deactivate, tag),
  };
}
