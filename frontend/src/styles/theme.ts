/**
 * Design system chuẩn hoá `pro-dark` (spec `fe-theme-pro-compact` §2.2,
 * `docs/ui-refs/pro-dark/README.md` §1–§2). File core.
 * Màn hình CHỈ lấy màu, chữ, khoảng cách, bo góc từ đây; không viết mã màu hay số pixel rời rạc.
 */
import { useColorScheme, type ColorSchemeName } from 'react-native';

import { useThemeMode, type ThemeMode } from '@/store/theme-mode';

type Gradient = readonly [string, string];

const brand = {
  primary: '#1E5EFF',
  primaryGradient: ['#2B6BFF', '#1E5EFF'] as Gradient,
  accentOrange: '#FF7A2F',
  flame: '#FF4D4F',
  badgeYellow: '#FFD84D',
  tagPeach: '#FBE3C4',
  onPrimary: '#FFFFFF',
  // Chữ trên nhãn tagPeach/badgeYellow: nền nhãn giữ nguyên ở cả chế độ sáng lẫn tối nên chữ luôn tối.
  onTag: '#111318',
  link: '#1E5EFF',
  // Nền trắng sạch phía sau GIF / ảnh bài tập để hình luôn sắc nét trên nền tối (README pro-dark §1).
  mediaCanvas: '#FFFFFF',
  glass: 'rgba(255,255,255,0.22)', // nút/ô mờ trên nền gradient
  scrim: 'rgba(0,0,0,0.35)', // nút tròn mờ trên ảnh
};

// Slate Clean (spec §2.2)
const light = {
  ...brand,
  heroGradient: ['#1D3B8B', '#142654'] as Gradient,
  orangeGradient: ['#C2410C', '#9A3412'] as Gradient,
  boltOff: '#D5D9E0',
  background: '#F6F8FB',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EEF2F7',
  border: '#E2E8F0',
  divider: '#E2E8F0',
  primarySoft: '#EAF0FF',
  text: '#0F172A',
  textMuted: '#64748B',
  accentSuccess: '#16A34A',
  tooltip: '#3B3F48',
};

// Obsidian Pro — chế độ mặc định (spec §2.2)
const dark: typeof light = {
  ...brand,
  heroGradient: ['#182442', '#121722'] as Gradient,
  orangeGradient: ['#2B2118', '#1A1614'] as Gradient,
  boltOff: '#222A3A',
  background: '#090C12',
  surface: '#121722',
  surfaceElevated: '#171E2E',
  surfaceMuted: '#1A2130',
  border: '#222A3A',
  divider: '#222A3A',
  primarySoft: '#162344',
  text: '#F4F7FB',
  textMuted: '#8B95A8',
  accentSuccess: '#22C55E',
  tooltip: '#E7E9EE',
};

export type Palette = typeof light;
export type LevelCode = 'beginner' | 'intermediate' | 'advanced';

export const levelColors: Record<LevelCode, { bg: string; fg: string; label: string }> = {
  beginner: { bg: '#E8EEFF', fg: '#1E5EFF', label: 'Người bắt đầu' },
  intermediate: { bg: '#FFF1E4', fg: '#FF8A1E', label: 'Trung bình' },
  advanced: { bg: '#FFE9EC', fg: '#F0384F', label: 'Nâng cao' },
};

export const fonts = {
  regular: 'BeVietnamPro_400Regular',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  extrabold: 'BeVietnamPro_800ExtraBold',
};

// Thang chữ gọn theo `docs/ui-refs/pro-dark/README.md` §2.
export const typography = {
  display: { fontFamily: fonts.extrabold, fontSize: 21, lineHeight: 27 },
  title: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 24 },
  itemTitle: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20 },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 20 },
  meta: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 17 },
  label: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 15 },
  button: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20 },
  number: { fontFamily: fonts.extrabold, fontSize: 30, lineHeight: 36 },
  numberXL: { fontFamily: fonts.extrabold, fontSize: 48, lineHeight: 54 },
};

export const radius = { card: 14, hero: 18, thumb: 12, icon: 10, pill: 999 };
export const spacing = { xs: 4, sm: 6, md: 10, lg: 14, xl: 18, section: 24 };
export const sizes = { touch: 44, button: 46, thumb: 64, thumbSmall: 48, tabIcon: 22 };
// Độ mờ phản hồi khi nhấn và khi nút bị khoá (frontend-standards §10.2): đổi opacity, không xê dịch bố cục.
export const opacity = { pressed: 0.85, disabled: 0.5 };

export const palettes = { light, dark };

export function resolveIsDark(mode: ThemeMode, scheme: ColorSchemeName | null): boolean {
  if (mode === 'dark') return true;
  if (mode === 'light') return false;
  return scheme === 'dark';
}

export function useIsDarkTheme(): boolean {
  const mode = useThemeMode((state) => state.mode);
  const scheme = useColorScheme();
  return resolveIsDark(mode, scheme);
}

export function useTheme(): Palette {
  return useIsDarkTheme() ? dark : light;
}
