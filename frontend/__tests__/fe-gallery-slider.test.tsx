/**
 * `ComparisonSlider` (spec fe-progress-gallery §2.2 "ComparisonSlider", §5 FEGAL-15).
 * Thanh trượt tự dựng bằng View + responder, không dùng thư viện slider (spec §6 ý 1).
 */
import { fireEvent, render, screen } from '@testing-library/react-native';

import { ComparisonSlider } from '@/screens/progress-gallery/ComparisonSlider';

function slider() {
  return screen.getByLabelText('Thanh trượt so sánh');
}

describe('ComparisonSlider', () => {
  it('FEGAL-15 (a) kéo theo locationX và chỉnh bằng accessibilityAction ±10, kẹp 0–100', async () => {
    await render(<ComparisonSlider beforeUri="file:///b.jpg" afterUri="file:///a.jpg" />);

    expect(slider().props.accessibilityRole).toBe('adjustable');
    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 50 });

    await fireEvent(slider(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 300, height: 400 } } });
    await fireEvent(slider(), 'responderMove', { nativeEvent: { locationX: 75, locationY: 10 } });
    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 25 });

    await fireEvent(slider(), 'responderMove', { nativeEvent: { locationX: 400, locationY: 10 } });
    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });

    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 90 });

    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'increment' } });
    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });

    expect(screen.getByText('Trước')).toBeTruthy();
    expect(screen.getByText('Sau')).toBeTruthy();
  });

  it('FEGAL-15 (b) không có ảnh: render được, vị trí đầu 0,3 và hiện 2 khối dự phòng', async () => {
    await render(<ComparisonSlider beforeUri={null} afterUri={null} initialPosition={0.3} />);

    expect(slider().props.accessibilityValue).toEqual({ min: 0, max: 100, now: 30 });
    expect(screen.getAllByLabelText('Chưa có ảnh').length).toBeGreaterThanOrEqual(2);
  });

  it('khai báo hành động increment/decrement, nhận chạm và responderGrant đặt vị trí', async () => {
    await render(<ComparisonSlider beforeUri="file:///b.jpg" afterUri="file:///a.jpg" />);

    expect(slider().props.accessibilityActions).toEqual([{ name: 'increment' }, { name: 'decrement' }]);
    expect(slider().props.onStartShouldSetResponder()).toBe(true);
    expect(slider().props.onMoveShouldSetResponder()).toBe(true);

    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(slider().props.accessibilityValue.now).toBe(40);

    await fireEvent(slider(), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 200, height: 300 } } });
    await fireEvent(slider(), 'responderGrant', { nativeEvent: { locationX: -20, locationY: 0 } });
    expect(slider().props.accessibilityValue.now).toBe(0);

    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'decrement' } });
    expect(slider().props.accessibilityValue.now).toBe(0);

    await fireEvent(slider(), 'accessibilityAction', { nativeEvent: { actionName: 'activate' } });
    expect(slider().props.accessibilityValue.now).toBe(0);
  });
});
