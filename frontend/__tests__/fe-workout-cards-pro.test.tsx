import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';

import { PlanCardPro } from '@/screens/home/PlanCardPro';
import { SectionCard } from '@/screens/home/SectionCard';
import { useThemeMode } from '@/store/theme-mode';
import { palettes, radius, sizes, spacing } from '@/styles/theme';

beforeEach(() => {
  useThemeMode.setState({ mode: 'dark' });
});

afterEach(() => {
  useThemeMode.setState({ mode: 'dark' });
});

describe('SectionCard (pro-dark)', () => {
  it('FWCP-01 render SectionCard đúng token nền, viền, bo góc ở cả chế độ tối và sáng cùng đủ children', async () => {
    for (const mode of ['dark', 'light'] as const) {
      useThemeMode.setState({ mode });
      const palette = palettes[mode];
      const { unmount } = await render(
        <SectionCard>
          <Text>Mục con 1</Text>
          <Text>Mục con 2</Text>
        </SectionCard>,
      );

      expect(screen.getByText('Mục con 1')).toBeTruthy();
      expect(screen.getByText('Mục con 2')).toBeTruthy();

      const cardStyle = StyleSheet.flatten(screen.getByTestId('section-card').props.style);
      expect(cardStyle).toMatchObject({
        backgroundColor: palette.surface,
        borderColor: palette.border,
        borderWidth: 1,
        borderRadius: radius.card,
        padding: spacing.md,
      });
      expect(radius.card).toBe(14);
      await unmount();
    }
  });
});

describe('PlanCardPro (pro-dark)', () => {
  it('FWCP-02 hiển thị tiêu đề, badge, pill, nút hành động chuẩn chạm và gọi onPress đúng 1 lần khi bấm thẻ hoặc nút', async () => {
    const onPress = jest.fn();
    await render(
      <PlanCardPro
        title="PPL 4 ngày"
        subtitle="Tập trung thân trên và thân dưới"
        pills={['4 ngày/tuần', 'Tăng cơ']}
        badge="Nháp"
        tag="Trung bình"
        difficultyRank={2}
        actionLabel="Mở"
        actionIcon="arrow-forward"
        onPress={onPress}
        testID="plan-card-ppl"
      />,
    );

    expect(screen.getByText('PPL 4 ngày')).toBeTruthy();
    expect(screen.getByText('Tập trung thân trên và thân dưới')).toBeTruthy();
    expect(screen.getByText('Nháp')).toBeTruthy();
    expect(screen.getByText('Trung bình')).toBeTruthy();
    expect(screen.getByText('4 ngày/tuần')).toBeTruthy();
    expect(screen.getByText('Tăng cơ')).toBeTruthy();
    expect(screen.getByLabelText('Độ khó 2/3')).toBeTruthy();

    const actionStyle = StyleSheet.flatten(screen.getByTestId('plan-card-action').props.style);
    expect(actionStyle.minHeight).toBeGreaterThanOrEqual(sizes.touch);
    expect(actionStyle).toMatchObject({
      borderWidth: 1,
      borderColor: palettes.dark.primary,
      backgroundColor: palettes.dark.primarySoft,
    });

    await fireEvent.press(screen.getByText('PPL 4 ngày'));
    expect(onPress).toHaveBeenCalledTimes(1);

    onPress.mockClear();
    await fireEvent.press(screen.getByRole('button', { name: 'Mở' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('FWCP-03 không gọi onPress và đặt accessibilityState.disabled khi loading hoặc disabled', async () => {
    const onLoadingPress = jest.fn();
    const { unmount } = await render(
      <PlanCardPro
        title="Upper Lower"
        actionLabel="Dùng giáo án"
        onPress={onLoadingPress}
        loading
      />,
    );

    const loadingButton = screen.getByRole('button', { name: 'Dùng giáo án' });
    expect(loadingButton.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    await fireEvent.press(loadingButton);
    await fireEvent.press(screen.getByText('Upper Lower'));
    expect(onLoadingPress).not.toHaveBeenCalled();
    await unmount();

    const onDisabledPress = jest.fn();
    await render(
      <PlanCardPro
        title="Full Body"
        actionLabel="Mở"
        onPress={onDisabledPress}
        disabled
      />,
    );

    const disabledButton = screen.getByRole('button', { name: 'Mở' });
    expect(disabledButton.props.accessibilityState).toMatchObject({ disabled: true, busy: false });
    await fireEvent.press(disabledButton);
    await fireEvent.press(screen.getByText('Full Body'));
    expect(onDisabledPress).not.toHaveBeenCalled();
  });
});
