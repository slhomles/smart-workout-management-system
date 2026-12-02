/** Provider quản lý chế độ sáng/tối và bọc Ant Design ConfigProvider (locale vi_VN) + App. */
import { App as AntdApp, ConfigProvider } from 'antd';
import viVN from 'antd/locale/vi_VN';
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getThemeConfig, type ThemeMode } from '@/styles/theme';

export const THEME_MODE_STORAGE_KEY = 'sw_admin_theme_mode';

export type ThemeModeContextValue = {
  mode: ThemeMode;
  toggleMode: () => void;
  setMode: (mode: ThemeMode) => void;
};

const ThemeModeContext = createContext<ThemeModeContextValue | null>(null);

function readStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light';
  const stored = window.localStorage.getItem(THEME_MODE_STORAGE_KEY);
  return stored === 'dark' ? 'dark' : 'light';
}

function persistThemeMode(mode: ThemeMode): void {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(THEME_MODE_STORAGE_KEY, mode);
  }
}

export type ThemeModeProviderProps = {
  children: ReactNode;
  initialMode?: ThemeMode;
};

export function ThemeModeProvider({ children, initialMode }: ThemeModeProviderProps) {
  const [mode, setModeState] = useState<ThemeMode>(() => initialMode ?? readStoredThemeMode());

  const setMode = useCallback((nextMode: ThemeMode) => {
    setModeState(nextMode);
    persistThemeMode(nextMode);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      persistThemeMode(next);
      return next;
    });
  }, []);

  const contextValue = useMemo(
    () => ({ mode, toggleMode, setMode }),
    [mode, toggleMode, setMode],
  );
  const themeConfig = useMemo(() => getThemeConfig(mode), [mode]);

  return (
    <ThemeModeContext.Provider value={contextValue}>
      <ConfigProvider locale={viVN} theme={themeConfig}>
        <AntdApp component={false}>{children}</AntdApp>
      </ConfigProvider>
    </ThemeModeContext.Provider>
  );
}

export function useThemeMode(): ThemeModeContextValue {
  const context = useContext(ThemeModeContext);
  if (!context) {
    throw new Error('useThemeMode must be used within ThemeModeProvider');
  }
  return context;
}
