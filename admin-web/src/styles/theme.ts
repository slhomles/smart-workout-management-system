/** Token thương hiệu và cấu hình theme Ant Design sáng/tối (admin-web-standards.md §5). File core. */
import { theme, type ThemeConfig } from 'antd';

export type ThemeMode = 'light' | 'dark';

export const THEME_TOKENS = {
  colorPrimary: '#1E5EFF',
  fontFamily: "'Be Vietnam Pro', sans-serif",
  borderRadius: 8,
} as const;

export function getThemeConfig(mode: ThemeMode): ThemeConfig {
  return {
    algorithm: mode === 'dark' ? theme.darkAlgorithm : theme.defaultAlgorithm,
    token: {
      colorPrimary: THEME_TOKENS.colorPrimary,
      fontFamily: THEME_TOKENS.fontFamily,
      borderRadius: THEME_TOKENS.borderRadius,
    },
  };
}
