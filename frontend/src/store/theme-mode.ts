/**
 * Store chế độ giao diện Sáng / Tối / Theo hệ thống (spec `fe-theme-pro-compact` §2.1,
 * `docs/ui-refs/pro-dark/README.md` §1). Mặc định `'dark'` (Obsidian Pro); lưu bền vững qua
 * `tokenStore()` (SecureStore trên native, `localStorage` trên web) và dự phòng an toàn trên RAM.
 */
import { create } from 'zustand';

import { tokenStore } from '@/services/api/session-storage';

export type ThemeMode = 'dark' | 'light' | 'system';

const THEME_MODE_KEY = 'theme_mode';

const NEXT_MODE: Record<ThemeMode, ThemeMode> = {
  dark: 'light',
  light: 'system',
  system: 'dark',
};

const MODE_LABELS: Record<ThemeMode, string> = {
  dark: 'Tối',
  light: 'Sáng',
  system: 'Theo hệ thống',
};

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light' || value === 'system';
}

export function themeModeLabel(mode: ThemeMode): string {
  return MODE_LABELS[mode];
}

async function persistMode(mode: ThemeMode): Promise<void> {
  try {
    await tokenStore().set(THEME_MODE_KEY, mode);
  } catch {
    // State trong bộ nhớ là nguồn dự phòng an toàn khi storage không sẵn sàng.
  }
}

type ThemeModeState = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => Promise<void>;
  cycleMode: () => Promise<void>;
  hydrate: () => Promise<void>;
};

export const useThemeMode = create<ThemeModeState>((set, get) => ({
  mode: 'dark',
  setMode: (mode) => {
    set({ mode });
    return persistMode(mode);
  },
  cycleMode: () => get().setMode(NEXT_MODE[get().mode]),
  hydrate: async () => {
    try {
      const saved = await tokenStore().get(THEME_MODE_KEY);
      if (isThemeMode(saved)) set({ mode: saved });
    } catch {
      // Giữ chế độ hiện tại nếu storage gặp lỗi.
    }
  },
}));
