import { fireEvent, render, screen } from '@testing-library/react-native';

import { LevelChip } from '@/components/common';

describe('LevelChip', () => {
  it('FEWIKI-18 chip có onPress và selected là nút đang chọn, bấm gọi onPress một lần', async () => {
    const onPress = jest.fn();
    await render(<LevelChip level="intermediate" label="Trung cấp" selected onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Trung cấp' });
    expect(button.props.accessibilityState).toMatchObject({ selected: true });
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('FEWIKI-18 chip có onPress nhưng không truyền selected thì selected = false', async () => {
    await render(<LevelChip level="beginner" label="Cơ bản" onPress={jest.fn()} />);
    const button = screen.getByRole('button', { name: 'Cơ bản' });
    expect(button.props.accessibilityState).toMatchObject({ selected: false });
  });

  it('FEWIKI-18 chip không có onPress hiện nhãn mặc định và không là nút', async () => {
    await render(<LevelChip level="advanced" />);
    expect(screen.getByText('Nâng cao')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
