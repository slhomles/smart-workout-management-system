/**
 * Thứ tự khối của các tab và chữ đi kèm màu (spec fe-ui-polish §5 UIP-10..13; frontend-standards §8.3, §10.1;
 * ảnh mẫu 01, 11, 12, 13). Thứ tự so theo vị trí trong cây render: tiêu đề mục (`accessibilityRole="header"`)
 * và chuỗi chữ của `toJSON()` lấy theo thứ tự duyệt cây, đúng thứ tự trình đọc màn hình đọc.
 */
import { screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { LevelChip } from '@/components/common';
import ReportScreen from '@/screens/dashboard/ReportScreen';
import { recoveryStatusLabel } from '@/screens/dashboard/report-utils';
import { LevelSection } from '@/screens/exercise-wiki/LevelSection';
import HomeScreen from '@/screens/home/HomeScreen';
import ProfileScreen from '@/screens/profile/ProfileScreen';
import { getMe } from '@/services/auth';
import {
  getBodyProfile,
  getDashboard,
  getWeightTrend,
  listMuscleRecovery as listDashboardRecovery,
} from '@/services/dashboard';
import {
  listMuscleRecovery as listWorkoutRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
} from '@/services/workout';
import { palettes, type LevelCode } from '@/styles/theme';

import {
  cleanupClients,
  DASHBOARD_DEMO,
  DEMO_ME as DASHBOARD_ME,
  page,
  PROFILE_DEMO,
  RECOVERY_DEMO as DASHBOARD_RECOVERY,
  renderWithClient,
  TREND_DEMO,
} from '../test-utils/fe-dashboard-fixtures';
import {
  DEMO_ME as WORKOUT_ME,
  fakeDateOnly,
  NOW,
  PLAN_PPL,
  RECOVERY_DEMO as WORKOUT_RECOVERY,
  resetWorkoutState,
  T1,
  T2,
  toSummary,
  WEEK_SCHEDULES,
  WS_CUR,
} from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/dashboard');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test (như fe-workout-home.test.tsx).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; cổng chạy cả suite song song nên nâng timeout tại đây
// (jest.config.js là file core).
jest.setTimeout(20_000);

const WAIT = { timeout: 5000 };
const LIGHT = palettes.light;

/** Gom mọi chuỗi chữ dưới một nút (JSON của `toJSON()` hoặc phần tử trả về từ query) theo thứ tự duyệt cây. */
function collectTexts(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((child) => collectTexts(child, out));
  else if (node !== null && typeof node === 'object' && 'children' in node) collectTexts(node.children, out);
  return out;
}

function renderedTexts(): string[] {
  return collectTexts(screen.toJSON());
}

function headerTitles(): string[] {
  return screen.getAllByRole('header').map((node) => collectTexts(node).join(''));
}

/** Vị trí đầu tiên của từng chuỗi trong danh sách chữ; chuỗi thiếu thì test báo rõ tên chuỗi. */
function positionsOf(texts: string[], expected: string[]): number[] {
  return expected.map((text) => {
    const index = texts.indexOf(text);
    if (index < 0) throw new Error(`Không thấy "${text}" trong cây render`);
    return index;
  });
}

function expectIncreasing(positions: number[]) {
  const sorted = [...positions].sort((a, b) => a - b);
  expect(positions).toEqual(sorted);
  expect(new Set(positions).size).toBe(positions.length);
}

function textColor(node: { props: { style?: unknown } }): unknown {
  return StyleSheet.flatten(node.props.style as Parameters<typeof StyleSheet.flatten>[0])?.color;
}

// --- Mock API theo dữ liệu giả có sẵn ---
function mockWorkoutApis() {
  jest.mocked(listSessions).mockResolvedValue(page([toSummary(WS_CUR)]));
  jest.mocked(listSchedules).mockResolvedValue(WEEK_SCHEDULES);
  jest.mocked(listWorkoutPlans).mockResolvedValue(page([PLAN_PPL]));
  jest.mocked(listPlanTemplates).mockResolvedValue(page([T1, T2]));
  jest.mocked(listWorkoutRecovery).mockResolvedValue(WORKOUT_RECOVERY);
}

function mockDashboardApis() {
  jest.mocked(getDashboard).mockResolvedValue(DASHBOARD_DEMO);
  jest.mocked(getWeightTrend).mockResolvedValue(TREND_DEMO);
  jest.mocked(getBodyProfile).mockResolvedValue(PROFILE_DEMO);
  jest.mocked(listDashboardRecovery).mockResolvedValue(DASHBOARD_RECOVERY);
}

async function renderHomeLoaded() {
  jest.mocked(getMe).mockResolvedValue(WORKOUT_ME);
  mockWorkoutApis();
  await renderWithClient(<HomeScreen />);
  await screen.findByText('Buổi tập đang dở', {}, WAIT);
  await within(screen.getByTestId('my-plans-section')).findByText('PPL của An', {}, WAIT);
  await within(screen.getByTestId('recovery-section')).findByText('Ngực', {}, WAIT);
  await waitFor(() => expect(screen.queryAllByLabelText('Đang tải...')).toHaveLength(0), WAIT);
}

/** Chờ các mục tự tải riêng (trend, hồ sơ, phục hồi) như `fe-dashboard-report.test.tsx`. */
async function renderReportLoaded() {
  jest.mocked(getMe).mockResolvedValue(DASHBOARD_ME);
  mockDashboardApis();
  await renderWithClient(<ReportScreen />);
  await screen.findByLabelText('23/11: 70', {}, WAIT);
  await screen.findByText('172 cm', {}, WAIT);
  await screen.findByText('Ngực', {}, WAIT);
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` chỉ chạy khi phiên `signedIn`; hàm này cũng xoá buổi tập trong bộ nhớ.
  resetWorkoutState();
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Chữ đi kèm màu: phục hồi và cấp độ (frontend-standards §10.1)', () => {
  it('UIP-10 trang chủ: nhóm chưa hồi phục có chữ trạng thái cùng màu, chú giải heatmap đủ 3 nhãn', async () => {
    fakeDateOnly(NOW);
    await renderHomeLoaded();

    const recovery = within(screen.getByTestId('recovery-section'));
    const fatigued = recovery.getByText('Cần nghỉ • còn 59 giờ');
    const recovering = recovery.getByText('Đang hồi phục • còn 10 giờ');
    expect(textColor(fatigued)).toBe(LIGHT.flame);
    expect(textColor(recovering)).toBe(LIGHT.accentOrange);
    for (const label of ['Cần nghỉ', 'Đang hồi phục', 'Sẵn sàng']) {
      expect(recovery.getByText(label)).toBeTruthy();
    }
  });

  it('UIP-10 Báo cáo: mục "Phục hồi" có chữ trạng thái cùng màu; nhãn "ready" là "Sẵn sàng"', async () => {
    await renderReportLoaded();

    const recovery = within(screen.getByTestId('recovery-section'));
    expect(textColor(recovery.getByText('Mệt mỏi'))).toBe(LIGHT.flame);
    expect(textColor(recovery.getByText('Đang hồi phục'))).toBe(LIGHT.accentOrange);
    // Danh sách chỉ liệt kê nhóm chưa sẵn sàng; nhãn của "ready" kiểm qua hàm dùng chung của mục.
    expect(recovery.queryByText('Tay trước')).toBeNull();
    const labels = (['fatigued', 'recovering', 'ready'] as const).map(recoveryStatusLabel);
    expect(labels).toEqual(['Mệt mỏi', 'Đang hồi phục', 'Sẵn sàng']);
  });

  it('UIP-10 cấp độ: LevelChip mặc định và mục "Cấp độ tối đa" đều hiện chữ, không chỉ màu', async () => {
    const levels: LevelCode[] = ['beginner', 'intermediate', 'advanced'];
    await renderWithClient(
      <>
        {levels.map((level) => (
          <LevelChip key={level} level={level} />
        ))}
        <LevelSection selectedRank={null} onToggle={jest.fn()} />
      </>,
    );

    for (const label of ['Người bắt đầu', 'Trung bình', 'Nâng cao']) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    for (const label of ['Cơ bản', 'Trung cấp', 'Nâng cao']) {
      const chip = screen.getByRole('button', { name: label });
      expect(collectTexts(chip).join('')).toBe(label);
    }
  });
});

describe('Thứ tự khối các tab (frontend-standards §8.3)', () => {
  it('UIP-11 trang chủ: buổi dở → "Mục tiêu tuần" → "Hôm nay" → "Giáo án mẫu" → "Trạng thái phục hồi" (khối §8.3 đã có)', async () => {
    fakeDateOnly(NOW);
    await renderHomeLoaded();

    const sections = ['Mục tiêu tuần', 'Hôm nay', 'Giáo án mẫu', 'Trạng thái phục hồi'];
    expect(headerTitles().filter((title) => sections.includes(title))).toEqual(sections);
    expect(headerTitles()[0]).toBe('Tập luyện');
    // Thẻ buổi đang dở (chỉ hiện khi có) đứng trên cùng, trước "Mục tiêu tuần".
    expectIncreasing(positionsOf(renderedTexts(), ['Tập luyện', 'Buổi tập đang dở', ...sections]));

    // "Giáo án của tôi" không có trong §8.3: giữ vị trí cũ của fe-workout (giữa "Hôm nay" và "Giáo án mẫu")
    // để câu trạng thái rỗng "Chọn một giáo án mẫu bên dưới…" vẫn đúng.
    const headers = headerTitles();
    const myPlansAt = headers.indexOf('Giáo án của tôi');
    expect(myPlansAt).toBeGreaterThan(headers.indexOf('Hôm nay'));
    expect(myPlansAt).toBeLessThan(headers.indexOf('Giáo án mẫu'));
  });

  it('UIP-12 Báo cáo: StatCard → "Lịch sử" → "Cân nặng" → BMI → "Phục hồi" → "Xuất báo cáo tuần"; StatCard không có kcal', async () => {
    await renderReportLoaded();

    const sections = ['Hôm nay', 'Lịch sử', 'Cân nặng', 'BMI', 'Phục hồi'];
    expect(headerTitles()).toEqual(['Báo cáo', ...sections]);
    const texts = renderedTexts();
    const order = ['Hôm nay', 'Buổi tập', 'Khối lượng (kg)', 'Phút', 'Lịch sử', 'Cân nặng', 'BMI', 'Phục hồi', 'Xuất báo cáo tuần'];
    expectIncreasing(positionsOf(texts, order));

    // Khối StatCard (giữa "Hôm nay" và "Lịch sử") không có kcal, không hiện `est_calories_burned_kcal`.
    const [todayAt, historyAt] = positionsOf(texts, ['Hôm nay', 'Lịch sử']);
    const statTexts = texts.slice(todayAt, historyAt);
    expect(DASHBOARD_DEMO.today.est_calories_burned_kcal).toBe(320);
    expect(statTexts.some((text) => /kcal/i.test(text) || text.includes('320'))).toBe(false);
    // Chữ kcal chỉ còn ở BMR/TDEE trong khối BMI (fe-dashboard), không ở khối nào khác.
    const allKcal = screen.getAllByText(/kcal/);
    expect(within(screen.getByTestId('bmi-section')).getAllByText(/kcal/)).toHaveLength(allKcal.length);
  });

  it('UIP-13 Cá nhân: thẻ tài khoản rồi Hồ sơ, Mục tiêu, Đơn vị đo, Thiết bị đăng nhập, Đổi mật khẩu, Đăng xuất (role button)', async () => {
    jest.mocked(getMe).mockResolvedValue(DASHBOARD_ME);
    await renderWithClient(<ProfileScreen />);
    await screen.findByText(DASHBOARD_ME.email, {}, WAIT);

    const rows = ['Hồ sơ', 'Mục tiêu', 'Đơn vị đo', 'Thiết bị đăng nhập', 'Đổi mật khẩu', 'Đăng xuất'];
    for (const label of rows) {
      expect(screen.getByRole('button', { name: label }).props.accessibilityRole).toBe('button');
    }
    const buttonNames = screen.getAllByRole('button').map((node) => node.props.accessibilityLabel as unknown);
    expect(buttonNames.filter((name) => rows.includes(name as string))).toEqual(rows);
    const account = [DASHBOARD_ME.display_name ?? '', DASHBOARD_ME.email];
    expectIncreasing(positionsOf(renderedTexts(), ['Cá nhân', ...account, ...rows]));
  });
});
