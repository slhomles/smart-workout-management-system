/**
 * Trợ năng của component chung (spec fe-ui-polish §5 UIP-05, UIP-06; frontend-standards §10.1, §10.2):
 * nút chỉ có icon tìm được bằng nhãn tiếng Việt; chip/ô lọc báo đúng trạng thái chọn qua `accessibilityState`.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { View } from 'react-native';

import { AppText, Chip, DetailSheet, FilterTile, FullscreenTimer, LevelChip } from '@/components/common';
import { EquipmentTile } from '@/screens/exercise-wiki/EquipmentTile';
import { MuscleCircle } from '@/screens/exercise-wiki/MuscleCircle';
import { AccountHeader } from '@/screens/profile/AccountHeader';
import type { MuscleGroup } from '@/types/exercise-wiki';

import { withSafeArea } from '../test-utils/fe-workout-fixtures';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

// Dữ liệu danh mục giả (nhóm cơ gốc), không phải dữ liệu người dùng.
const CHEST: MuscleGroup = {
  id: 1,
  code: 'chest',
  name: 'Ngực',
  name_en: 'Chest',
  parent_id: null,
  body_region: null,
  heatmap_region_key: null,
  base_recovery_hours: 48,
  display_order: 1,
  description: null,
  children: [],
};

beforeEach(() => {
  jest.clearAllMocks();
});

describe('UIP-05 nút chỉ có icon có nhãn tiếng Việt', () => {
  it('UIP-05 DetailSheet: nút "Quay lại" và "Tuỳ chọn" là nút, bấm gọi đúng callback', async () => {
    const onBack = jest.fn();
    const onMenu = jest.fn();
    await render(
      withSafeArea(
        <DetailSheet media={<View />} onBack={onBack} onMenu={onMenu}>
          <AppText>Nội dung</AppText>
        </DetailSheet>,
      ),
    );
    const back = screen.getByLabelText('Quay lại');
    const menu = screen.getByLabelText('Tuỳ chọn');
    expect(back.props.accessibilityRole).toBe('button');
    expect(menu.props.accessibilityRole).toBe('button');
    expect(screen.getByRole('button', { name: 'Quay lại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tuỳ chọn' })).toBeTruthy();

    await fireEvent.press(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(onMenu).not.toHaveBeenCalled();
    await fireEvent.press(menu);
    expect(onMenu).toHaveBeenCalledTimes(1);
  });

  it('UIP-05 FullscreenTimer: "+20s" có nhãn "Thêm 20 giây", "Bỏ qua" có nhãn "Bỏ qua nghỉ"', async () => {
    const onAdd = jest.fn();
    const onSkip = jest.fn();
    await render(<FullscreenTimer title="NGHỈ" secondsLeft={90} onAdd={onAdd} onSkip={onSkip} />);
    // Chữ hiển thị giữ nguyên như ảnh mẫu 10; chỉ nhãn trợ năng mô tả rõ hành động.
    expect(screen.getByText('+20s')).toBeTruthy();
    expect(screen.getByText('Bỏ qua')).toBeTruthy();
    const add = screen.getByLabelText('Thêm 20 giây');
    const skip = screen.getByLabelText('Bỏ qua nghỉ');
    expect(add.props.accessibilityRole).toBe('button');
    expect(skip.props.accessibilityRole).toBe('button');

    await fireEvent.press(add);
    expect(onAdd).toHaveBeenCalledTimes(1);
    expect(onSkip).not.toHaveBeenCalled();
    await fireEvent.press(skip);
    expect(onSkip).toHaveBeenCalledTimes(1);
  });

  it('UIP-05 FullscreenTimer: nhãn trợ năng của nút cộng giờ đổi được theo prop', async () => {
    await render(
      <FullscreenTimer
        title="NGHỈ"
        secondsLeft={30}
        onAdd={jest.fn()}
        addLabel="+10s"
        addAccessibilityLabel="Thêm 10 giây"
      />,
    );
    expect(screen.getByText('+10s')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thêm 10 giây' })).toBeTruthy();
    expect(screen.queryByLabelText('Bỏ qua nghỉ')).toBeNull();
  });

  it('UIP-05 AccountHeader: nút "Quay lại" là nút, bấm gọi router.back', async () => {
    await render(<AccountHeader title="Hồ sơ" />);
    const back = screen.getByLabelText('Quay lại');
    expect(back.props.accessibilityRole).toBe('button');
    await fireEvent.press(back);
    expect(router.back).toHaveBeenCalledTimes(1);
  });
});

type ToggleRender = (isSelected: boolean, toggle: () => void) => ReactElement;

/** Giữ trạng thái chọn như màn thật để bấm chọn rồi bấm lại. */
function ToggleHost({ renderItem }: { renderItem: ToggleRender }) {
  const [isSelected, setSelected] = useState(false);
  return renderItem(isSelected, () => setSelected((value) => !value));
}

/** Bấm hai lần vào nút `name`, kiểm `selected` lần lượt true rồi false và vai trò là nút. */
async function expectToggles(renderItem: ToggleRender, name: string): Promise<void> {
  await render(<ToggleHost renderItem={renderItem} />);
  const target = () => screen.getByRole('button', { name });
  expect(target().props.accessibilityRole).toBe('button');
  expect(target().props.accessibilityState).toMatchObject({ selected: false });

  await fireEvent.press(target());
  expect(target().props.accessibilityState).toMatchObject({ selected: true });

  await fireEvent.press(target());
  expect(target().props.accessibilityState).toMatchObject({ selected: false });
}

describe('UIP-06 chip và ô lọc báo trạng thái chọn', () => {
  it('UIP-06 Chip: bấm chọn rồi bấm lại thì selected true rồi false', async () => {
    await expectToggles((isSelected, toggle) => <Chip label="Ngực" selected={isSelected} onPress={toggle} />, 'Ngực');
  });

  it('UIP-06 LevelChip có onPress: bấm chọn rồi bấm lại thì selected true rồi false', async () => {
    await expectToggles(
      (isSelected, toggle) => <LevelChip level="beginner" selected={isSelected} onPress={toggle} />,
      'Người bắt đầu',
    );
  });

  it('UIP-06 FilterTile: bấm chọn rồi bấm lại thì selected true rồi false', async () => {
    await expectToggles(
      (isSelected, toggle) => <FilterTile label="Tạ đơn" icon="barbell-outline" selected={isSelected} onPress={toggle} />,
      'Tạ đơn',
    );
  });

  it('UIP-06 ô thiết bị ở Khám phá: nút ngoài cùng mang selected true rồi false', async () => {
    await expectToggles(
      (isSelected, toggle) => <EquipmentTile label="Tạ đòn" isSelected={isSelected} onPress={toggle} />,
      'Tạ đòn',
    );
  });

  it('UIP-06 chip nhóm cơ ở Khám phá: bấm chọn rồi bấm lại thì selected true rồi false', async () => {
    const onToggleIds: number[] = [];
    await expectToggles(
      (isSelected, toggle) => (
        <MuscleCircle
          group={CHEST}
          isSelected={isSelected}
          onToggle={(id) => {
            onToggleIds.push(id);
            toggle();
          }}
        />
      ),
      'Ngực',
    );
    expect(onToggleIds).toEqual([CHEST.id, CHEST.id]);
  });
});
