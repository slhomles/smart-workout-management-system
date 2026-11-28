import { render, screen } from '@testing-library/react-native';
import Body from 'react-native-body-highlighter';

import { HEATMAP_SLUGS, MuscleHeatmap, RECOVERY_INTENSITY, RECOVERY_LABELS, toHeatmapData } from '@/components/common';
import type { RecoveryStatus } from '@/types/workout';

import { RECOVERY_DEMO } from '../test-utils/fe-workout-fixtures';

// Thư viện vẽ SVG không cần thiết khi test; mock trong file test theo spec §5 (không sửa jest.setup.ts).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

const mockedBody = jest.mocked(Body);

function item(heatmap_region_key: string, recovery_status: RecoveryStatus) {
  return { heatmap_region_key, recovery_status };
}

describe('toHeatmapData, HEATMAP_SLUGS (spec fe-workout §2.3, §6 ý 9)', () => {
  it('FEWO-03 gộp theo slug lấy trạng thái nặng nhất, bỏ khoá lạ, sắp theo slug', () => {
    const items = [
      item('chest', 'fatigued'),
      item('front_delts', 'recovering'),
      item('side_delts', 'fatigued'),
      item('triceps', 'ready'),
      item('lats', 'ready'),
      item('upper_back', 'recovering'),
      item('khong-co', 'fatigued'),
    ];

    expect(toHeatmapData(items)).toStrictEqual([
      { slug: 'chest', intensity: 3 },
      { slug: 'deltoids', intensity: 3 },
      { slug: 'triceps', intensity: 1 },
      { slug: 'upper-back', intensity: 2 },
    ]);
    expect(toHeatmapData([])).toEqual([]);
  });

  it('FEWO-03 HEATMAP_SLUGS có đủ 18 heatmap_region_key, map về slug của bản 3.2', () => {
    expect(Object.keys(HEATMAP_SLUGS)).toHaveLength(18);
    expect(HEATMAP_SLUGS).toStrictEqual({
      chest: 'chest',
      lats: 'upper-back',
      traps: 'trapezius',
      upper_back: 'upper-back',
      lower_back: 'lower-back',
      front_delts: 'deltoids',
      side_delts: 'deltoids',
      rear_delts: 'deltoids',
      biceps: 'biceps',
      triceps: 'triceps',
      forearms: 'forearm',
      abs: 'abs',
      obliques: 'obliques',
      quads: 'quadriceps',
      hamstrings: 'hamstring',
      glutes: 'gluteal',
      calves: 'calves',
      adductors: 'adductors',
    });
  });

  it('FEWO-03 RECOVERY_INTENSITY và RECOVERY_LABELS đúng theo spec', () => {
    expect(RECOVERY_INTENSITY).toStrictEqual({ ready: 1, recovering: 2, fatigued: 3 });
    expect(RECOVERY_LABELS).toStrictEqual({ fatigued: 'Cần nghỉ', recovering: 'Đang hồi phục', ready: 'Sẵn sàng' });
  });
});

describe('MuscleHeatmap (spec fe-workout §2.3)', () => {
  beforeEach(() => mockedBody.mockClear());

  it('FEWO-03 vẽ 2 Body trước/sau cùng data và màu theme, có nhãn trợ năng và chú giải', async () => {
    await render(<MuscleHeatmap items={RECOVERY_DEMO.data} />);

    expect(mockedBody).toHaveBeenCalledTimes(2);
    const [frontProps, backProps] = mockedBody.mock.calls.map((call) => call[0]);
    const expectedData = [
      { slug: 'biceps', intensity: 1 },
      { slug: 'chest', intensity: 3 },
      { slug: 'triceps', intensity: 2 },
    ];
    const expectedColors = ['#1E5EFF', '#FFD84D', '#FF4D4F'];
    expect(frontProps?.side).toBe('front');
    expect(backProps?.side).toBe('back');
    for (const props of [frontProps, backProps]) {
      expect(props?.data).toStrictEqual(expectedData);
      expect(props?.colors).toStrictEqual(expectedColors);
    }

    expect(screen.getByLabelText('Bản đồ phục hồi: 1 nhóm cần nghỉ, 1 nhóm đang hồi phục')).toBeTruthy();
    expect(screen.getByText('Cần nghỉ')).toBeTruthy();
    expect(screen.getByText('Đang hồi phục')).toBeTruthy();
    expect(screen.getByText('Sẵn sàng')).toBeTruthy();
  });

  it('FEWO-03 chú giải theo thứ tự cần nghỉ, đang hồi phục, sẵn sàng; danh sách rỗng đếm 0', async () => {
    await render(<MuscleHeatmap items={[]} />);

    expect(screen.getByLabelText('Bản đồ phục hồi: 0 nhóm cần nghỉ, 0 nhóm đang hồi phục')).toBeTruthy();
    const labels = screen.getAllByText(/^(Cần nghỉ|Đang hồi phục|Sẵn sàng)$/).map((node) => node.props.children);
    expect(labels).toEqual(['Cần nghỉ', 'Đang hồi phục', 'Sẵn sàng']);
    expect(mockedBody.mock.calls.map((call) => call[0].data)).toEqual([[], []]);
  });
});
