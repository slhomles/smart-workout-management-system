/**
 * Kiểm thử module `fe-theme-pro-compact` (spec `docs/features/fe-theme-pro-compact.md` §5).
 * Tổ chức theo nhóm `describe` để các task tiếp theo bổ sung FTHM-07..12 vào cùng file.
 */
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { StyleSheet, useColorScheme } from 'react-native';

import {
  AppText,
  Chip,
  DifficultyBolts,
  GradientButton,
  HeroCard,
  ListItem,
  MediaThumb,
  ScreenHeader,
  SearchBar,
  SectionHeader,
} from '@/components/common';
import { ProfileSettings } from '@/screens/profile/ProfileSettings';
import { isThemeMode, themeModeLabel, useThemeMode } from '@/store/theme-mode';
import {
  fonts,
  levelColors,
  opacity,
  palettes,
  radius,
  sizes,
  spacing,
  typography,
  useIsDarkTheme,
  useTheme,
} from '@/styles/theme';
import type { Me } from '@/types/auth';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

jest.mock('react-native/Libraries/Utilities/useColorScheme', () => ({
  __esModule: true,
  default: jest.fn(() => 'light'),
}));

const mockedColorScheme = jest.mocked(useColorScheme);

beforeEach(() => {
  jest.clearAllMocks();
  mockedColorScheme.mockReturnValue('light');
  useThemeMode.setState({ mode: 'dark' });
});

describe('Theme tokens pro-dark', () => {
  it('FTHM-01 typography dùng thang cỡ chữ gọn mới và bỏ ép viết hoa ở display', () => {
    expect(typography.display).toMatchObject({ fontSize: 21, lineHeight: 27 });
    expect('textTransform' in typography.display).toBe(false);
    expect(typography.title).toMatchObject({ fontSize: 18, lineHeight: 24 });
    expect(typography.itemTitle).toMatchObject({ fontSize: 15, lineHeight: 20 });
    expect(typography.body).toMatchObject({ fontSize: 14, lineHeight: 20 });
    expect(typography.meta).toMatchObject({ fontSize: 12, lineHeight: 17 });
    expect(typography.label).toMatchObject({ fontSize: 11, lineHeight: 15 });
    expect(typography.button).toMatchObject({ fontSize: 15, lineHeight: 20 });
    expect(typography.number).toMatchObject({ fontSize: 30, lineHeight: 36 });
    expect(typography.numberXL).toMatchObject({ fontSize: 48, lineHeight: 54 });
  });

  it('FTHM-02 sizes, radius và spacing khớp thang kích thước gọn mới', () => {
    expect(sizes).toEqual({
      touch: 44,
      button: 46,
      thumb: 64,
      thumbSmall: 48,
      tabIcon: 22,
    });
    expect(radius).toEqual({
      card: 14,
      hero: 18,
      thumb: 12,
      icon: 10,
      pill: 999,
    });
    expect(spacing).toEqual({
      xs: 4,
      sm: 6,
      md: 10,
      lg: 14,
      xl: 18,
      section: 24,
    });
  });

  it('FTHM-03 palettes.dark và palettes.light khớp bảng màu pro-dark và giữ màu tương thích MuscleHeatmap', () => {
    expect(palettes.dark).toMatchObject({
      primary: '#1E5EFF',
      badgeYellow: '#FFD84D',
      flame: '#FF4D4F',
      background: '#090C12',
      surface: '#121722',
      surfaceElevated: '#171E2E',
      surfaceMuted: '#1A2130',
      border: '#222A3A',
      divider: '#222A3A',
      boltOff: '#222A3A',
      primarySoft: '#162344',
      text: '#F4F7FB',
      textMuted: '#8B95A8',
      mediaCanvas: '#FFFFFF',
      accentSuccess: '#22C55E',
      primaryGradient: ['#2B6BFF', '#1E5EFF'],
      heroGradient: ['#182442', '#121722'],
      orangeGradient: ['#2B2118', '#1A1614'],
      tooltip: '#E7E9EE',
    });

    expect(palettes.light).toMatchObject({
      primary: '#1E5EFF',
      badgeYellow: '#FFD84D',
      flame: '#FF4D4F',
      background: '#F6F8FB',
      surface: '#FFFFFF',
      surfaceElevated: '#FFFFFF',
      surfaceMuted: '#EEF2F7',
      border: '#E2E8F0',
      divider: '#E2E8F0',
      boltOff: '#D5D9E0',
      primarySoft: '#EAF0FF',
      text: '#0F172A',
      textMuted: '#64748B',
      mediaCanvas: '#FFFFFF',
      accentSuccess: '#16A34A',
      primaryGradient: ['#2B6BFF', '#1E5EFF'],
      heroGradient: ['#1D3B8B', '#142654'],
      orangeGradient: ['#C2410C', '#9A3412'],
      tooltip: '#3B3F48',
    });

    expect(Object.keys(palettes.dark).sort()).toEqual(Object.keys(palettes.light).sort());
  });
});

describe('useThemeMode store', () => {
  it('FTHM-04 mặc định dark, setMode/cycleMode xoay vòng đúng và themeModeLabel trả nhãn tiếng Việt', async () => {
    expect(useThemeMode.getState().mode).toBe('dark');
    expect(themeModeLabel('dark')).toBe('Tối');
    expect(themeModeLabel('light')).toBe('Sáng');
    expect(themeModeLabel('system')).toBe('Theo hệ thống');

    expect(isThemeMode('dark')).toBe(true);
    expect(isThemeMode('light')).toBe(true);
    expect(isThemeMode('system')).toBe(true);
    expect(isThemeMode('purple')).toBe(false);
    expect(isThemeMode(null)).toBe(false);

    await useThemeMode.getState().cycleMode();
    expect(useThemeMode.getState().mode).toBe('light');

    await useThemeMode.getState().cycleMode();
    expect(useThemeMode.getState().mode).toBe('system');

    await useThemeMode.getState().cycleMode();
    expect(useThemeMode.getState().mode).toBe('dark');

    await useThemeMode.getState().setMode('light');
    expect(useThemeMode.getState().mode).toBe('light');
  });

  it('FTHM-05 hydrate khôi phục đúng chế độ đã lưu, bỏ qua giá trị rác và không ném lỗi khi storage lỗi', async () => {
    await useThemeMode.getState().setMode('light');
    useThemeMode.setState({ mode: 'dark' });
    await useThemeMode.getState().hydrate();
    expect(useThemeMode.getState().mode).toBe('light');

    await useThemeMode.getState().setMode('system');
    useThemeMode.setState({ mode: 'dark' });
    await useThemeMode.getState().hydrate();
    expect(useThemeMode.getState().mode).toBe('system');

    await useThemeMode.getState().setMode('dark');
    useThemeMode.setState({ mode: 'light' });
    await useThemeMode.getState().hydrate();
    expect(useThemeMode.getState().mode).toBe('dark');

    await SecureStore.setItemAsync('theme_mode', 'purple');
    useThemeMode.setState({ mode: 'dark' });
    await expect(useThemeMode.getState().hydrate()).resolves.toBeUndefined();
    expect(useThemeMode.getState().mode).toBe('dark');

    jest.mocked(SecureStore.getItemAsync).mockRejectedValueOnce(new Error('storage read failed'));
    useThemeMode.setState({ mode: 'dark' });
    await expect(useThemeMode.getState().hydrate()).resolves.toBeUndefined();
    expect(useThemeMode.getState().mode).toBe('dark');

    jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('storage write failed'));
    await expect(useThemeMode.getState().setMode('light')).resolves.toBeUndefined();
    expect(useThemeMode.getState().mode).toBe('light');
  });
});

describe('useTheme và useIsDarkTheme', () => {
  it('FTHM-06 trả đúng palette và boolean theo mode dark, light và system khi hệ thống sáng hoặc tối', async () => {
    mockedColorScheme.mockReturnValue('light');
    useThemeMode.setState({ mode: 'dark' });

    const { result, rerender } = await renderHook(() => ({
      palette: useTheme(),
      isDark: useIsDarkTheme(),
    }));

    // mode = 'dark' luôn trả palettes.dark bất kể hệ thống sáng hay tối.
    expect(result.current.palette).toBe(palettes.dark);
    expect(result.current.isDark).toBe(true);

    mockedColorScheme.mockReturnValue('dark');
    await rerender(undefined);
    expect(result.current.palette).toBe(palettes.dark);
    expect(result.current.isDark).toBe(true);

    // mode = 'light' luôn trả palettes.light bất kể hệ thống sáng hay tối.
    await act(async () => {
      await useThemeMode.getState().setMode('light');
    });
    expect(result.current.palette).toBe(palettes.light);
    expect(result.current.isDark).toBe(false);

    mockedColorScheme.mockReturnValue('light');
    await rerender(undefined);
    expect(result.current.palette).toBe(palettes.light);
    expect(result.current.isDark).toBe(false);

    // mode = 'system' đi theo useColorScheme().
    await act(async () => {
      await useThemeMode.getState().setMode('system');
    });
    expect(result.current.palette).toBe(palettes.light);
    expect(result.current.isDark).toBe(false);

    mockedColorScheme.mockReturnValue('dark');
    await rerender(undefined);
    expect(result.current.palette).toBe(palettes.dark);
    expect(result.current.isDark).toBe(true);
  });
});

// Dữ liệu giả theo persona seed (spec fe-auth §5), không phải người dùng thật.
const DEMO_ME: Me = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-05T08:00:00Z',
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  permissions: ['body_metric:manage_own'],
};

describe('ProfileSettings – chuyển giao diện', () => {
  it('FTHM-10 hiện dòng Giao diện với nhãn Tối, bấm lần 1 sang Sáng, lần 2 sang Theo hệ thống', async () => {
    await render(<ProfileSettings me={DEMO_ME} onLogout={jest.fn()} />);

    const themeRow = screen.getByRole('button', { name: 'Giao diện' });
    expect(themeRow).toBeTruthy();
    expect(screen.getByText('Tối')).toBeTruthy();
    expect(useThemeMode.getState().mode).toBe('dark');

    const labels = screen.getAllByRole('button').map((node) => node.props.accessibilityLabel as string);
    const passwordIndex = labels.indexOf('Đổi mật khẩu');
    expect(passwordIndex).toBeGreaterThanOrEqual(0);
    expect(labels[passwordIndex + 1]).toBe('Giao diện');
    expect(labels[passwordIndex + 2]).toBe('Đăng xuất');

    await fireEvent.press(themeRow);
    expect(await screen.findByText('Sáng')).toBeTruthy();
    expect(screen.queryByText('Tối')).toBeNull();
    expect(useThemeMode.getState().mode).toBe('light');

    await fireEvent.press(themeRow);
    expect(await screen.findByText('Theo hệ thống')).toBeTruthy();
    expect(screen.queryByText('Sáng')).toBeNull();
    expect(useThemeMode.getState().mode).toBe('system');

    await waitFor(async () => {
      expect(await SecureStore.getItemAsync('theme_mode')).toBe('system');
    });
  });

  it('FTHM-10 dòng Giao diện vẫn hiện khi chưa có me', async () => {
    await render(<ProfileSettings me={undefined} onLogout={jest.fn()} />);

    const labels = screen.getAllByRole('button').map((node) => node.props.accessibilityLabel as string);
    expect(labels).toEqual(['Giao diện', 'Đăng xuất']);
    expect(screen.getByText('Tối')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Giao diện' }));
    expect(await screen.findByText('Sáng')).toBeTruthy();
    expect(useThemeMode.getState().mode).toBe('light');
  });
});

describe('MediaThumb, DifficultyBolts và ListItem (pro-dark)', () => {
  it('FTHM-07 MediaThumb có uri dùng nền mediaCanvas, viền border và rộng 64 mặc định; không có ảnh vẫn hiện nhãn Chưa có ảnh', async () => {
    const { rerender } = await render(<MediaThumb uri="https://example.com/a.gif" />);

    expect(StyleSheet.flatten(screen.getByTestId('media-thumb').props.style)).toMatchObject({
      backgroundColor: palettes.dark.mediaCanvas,
      width: 64,
      borderColor: palettes.dark.border,
    });

    await rerender(<MediaThumb uri="https://example.com/a.gif" size={48} />);
    expect(StyleSheet.flatten(screen.getByTestId('media-thumb').props.style)).toMatchObject({
      backgroundColor: palettes.dark.mediaCanvas,
      width: 48,
      borderColor: palettes.dark.border,
    });

    await rerender(<MediaThumb />);
    expect(screen.getByLabelText('Chưa có ảnh')).toBeTruthy();
    expect(screen.queryByTestId('media-thumb')).toBeNull();
  });

  it('FTHM-08 DifficultyBolts giới hạn rank trong 0..3, giữ nhãn độ khó và tô đúng số thanh', async () => {
    const cases: readonly [number, number][] = [
      [1, 1],
      [2, 2],
      [3, 3],
      [0, 0],
      [5, 3],
    ];
    const { rerender } = await render(<DifficultyBolts rank={1} />);

    for (const [rank, clamped] of cases) {
      await rerender(<DifficultyBolts rank={rank} />);
      expect(screen.getByLabelText(`Độ khó ${clamped}/3`)).toBeTruthy();

      const bars = screen.getAllByTestId('difficulty-bar');
      expect(bars).toHaveLength(3);

      const colors = bars.map((bar) => StyleSheet.flatten(bar.props.style).backgroundColor);
      expect(colors.filter((color) => color === palettes.dark.primary)).toHaveLength(clamped);
      expect(colors.filter((color) => color === palettes.dark.boltOff)).toHaveLength(3 - clamped);
    }
  });

  it('FTHM-09 ListItem hiển thị đủ nội dung, subtitleExtra, chevron và bấm gọi onPress đúng 1 lần', async () => {
    const onPress = jest.fn();
    await render(
      <ListItem
        title="Chống đẩy"
        meta="Cơ ngực"
        difficultyRank={2}
        showArrow
        subtitleExtra={<AppText testID="subtitle-extra">AI gợi ý</AppText>}
        onPress={onPress}
      />,
    );

    expect(screen.getByText('Chống đẩy')).toBeTruthy();
    expect(screen.getByText('Cơ ngực')).toBeTruthy();
    expect(screen.getByLabelText('Độ khó 2/3')).toBeTruthy();
    expect(screen.getByTestId('subtitle-extra')).toBeTruthy();
    expect(screen.getByText('AI gợi ý')).toBeTruthy();
    expect(screen.getByTestId('list-item-chevron')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('FTHM-09 ListItem ẩn chevron và không gán role button khi không truyền showArrow và onPress', async () => {
    await render(<ListItem title="Plank" meta="Cơ bụng" />);

    expect(screen.getByText('Plank')).toBeTruthy();
    expect(screen.getByText('Cơ bụng')).toBeTruthy();
    expect(screen.queryByTestId('list-item-chevron')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('HeroCard và GradientButton (pro-dark)', () => {
  it('FTHM-11 HeroCard hiển thị đủ title, tag viết hoa, stats, viền border gọn và CTA đạt vùng chạm >= 44', async () => {
    const onPress = jest.fn();
    const stats = [
      { icon: 'time-outline' as const, value: '8 tuần', label: 'Thời lượng' },
      { icon: 'barbell-outline' as const, value: '3 buổi', label: 'Mỗi tuần' },
    ];
    const { rerender } = await render(
      <HeroCard
        title="Full Body cho người mới"
        tag="Cơ bản"
        stats={stats}
        ctaLabel="Dùng giáo án"
        onPress={onPress}
      />,
    );

    expect(screen.getByText('Full Body cho người mới')).toBeTruthy();
    expect(screen.getByText('CƠ BẢN')).toBeTruthy();
    expect(screen.getByText('8 tuần')).toBeTruthy();
    expect(screen.getByText('Thời lượng')).toBeTruthy();
    expect(screen.getByText('3 buổi')).toBeTruthy();
    expect(screen.getByText('Mỗi tuần')).toBeTruthy();

    expect(StyleSheet.flatten(screen.getByTestId('hero-card').props.style)).toMatchObject({
      padding: spacing.lg,
      borderColor: palettes.dark.border,
    });

    const ctaButton = screen.getByRole('button', { name: 'Dùng giáo án' });
    const ctaStyle = StyleSheet.flatten(ctaButton.props.style);
    expect(ctaStyle.minHeight).toBeGreaterThanOrEqual(44);
    expect(ctaStyle.minHeight).toBe(sizes.button);

    await fireEvent.press(ctaButton);
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<HeroCard title="Full Body cho người mới" tag="Cơ bản" stats={stats} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('FTHM-11 GradientButton bấm gọi onPress, đạt chiều cao >= 44 và khoá bấm khi loading', async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<GradientButton label="Bắt đầu" onPress={onPress} />);

    const button = screen.getByRole('button', { name: 'Bắt đầu' });
    const buttonStyle = StyleSheet.flatten(button.props.style);
    expect(buttonStyle.minHeight).toBeGreaterThanOrEqual(44);
    expect(buttonStyle.minHeight).toBe(sizes.button);

    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);

    await rerender(<GradientButton label="Bắt đầu" onPress={onPress} loading />);
    const loadingButton = screen.getByRole('button', { name: 'Bắt đầu' });
    expect(loadingButton.props.accessibilityState).toMatchObject({ busy: true, disabled: true });

    await fireEvent.press(loadingButton);
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('Tương thích ngược toàn app (pro-dark)', () => {
  it('FTHM-12 giữ nguyên các export cũ của theme.ts', () => {
    expect(palettes).toBeDefined();
    expect(levelColors).toBeDefined();
    expect(fonts).toBeDefined();
    expect(typography).toBeDefined();
    expect(radius).toBeDefined();
    expect(spacing).toBeDefined();
    expect(sizes).toBeDefined();
    expect(opacity).toBeDefined();
    expect(typeof useTheme).toBe('function');
  });

  it('FTHM-12 SearchBar, SectionHeader, ScreenHeader giữ nguyên props và nhãn trợ năng', async () => {
    const onChangeText = jest.fn();
    const onCancel = jest.fn();
    const onSearchPress = jest.fn();
    const onMore = jest.fn();

    const { rerender } = await render(
      <>
        <ScreenHeader title="Tập luyện" streakDays={5} />
        <SearchBar value="" onChangeText={onChangeText} onCancel={onCancel} />
        <SectionHeader title="Gần đây" isNew onMore={onMore} />
      </>,
    );

    expect(screen.getByRole('header', { name: 'Tập luyện' })).toBeTruthy();
    expect(screen.getByLabelText('Chuỗi 5 ngày tập')).toBeTruthy();
    expect(screen.getByLabelText('Ô tìm kiếm')).toBeTruthy();

    const cancelButton = screen.getByRole('button', { name: 'Huỷ' });
    expect(StyleSheet.flatten(cancelButton.props.style).minHeight).toBeGreaterThanOrEqual(44);
    await fireEvent.press(cancelButton);
    expect(onCancel).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('header', { name: 'Gần đây' })).toBeTruthy();
    expect(screen.getByText('MỚI')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thêm' }));
    expect(onMore).toHaveBeenCalledTimes(1);

    await rerender(<SearchBar value="" onChangeText={onChangeText} onPress={onSearchPress} />);
    expect(screen.getByRole('search')).toBeTruthy();
  });

  it('FTHM-12 Chip giữ trạng thái selected và dùng viền border mảnh khi chưa chọn', async () => {
    const onPress = jest.fn();
    await render(
      <>
        <Chip label="Ngực" selected onPress={onPress} />
        <Chip label="Chân" selected solid />
        <Chip label="Lưng" />
      </>,
    );

    const selectedChip = screen.getByRole('button', { name: 'Ngực' });
    expect(selectedChip.props.accessibilityState).toMatchObject({ selected: true });
    expect(StyleSheet.flatten(selectedChip.props.style)).toMatchObject({
      borderColor: palettes.dark.primary,
      borderWidth: 1,
    });
    await fireEvent.press(selectedChip);
    expect(onPress).toHaveBeenCalledTimes(1);

    const solidChip = screen.getByRole('button', { name: 'Chân' });
    expect(StyleSheet.flatten(solidChip.props.style)).toMatchObject({
      backgroundColor: palettes.dark.primary,
      borderColor: 'transparent',
    });

    const unselectedChip = screen.getByRole('button', { name: 'Lưng' });
    expect(unselectedChip.props.accessibilityState).toMatchObject({ selected: false });
    expect(StyleSheet.flatten(unselectedChip.props.style)).toMatchObject({
      borderColor: palettes.dark.border,
      borderWidth: 1,
    });
  });
});
