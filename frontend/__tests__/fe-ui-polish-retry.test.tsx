/**
 * Trạng thái lỗi có "Thử lại" ở các màn gọi API của 4 tab (spec fe-ui-polish §5 UIP-14; frontend-standards §4,
 * §10.5): API giả lỗi lần đầu rồi thành công; nút `ErrorState` tìm bằng role + tên, bấm thì gọi lại đúng API đó.
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';

import ReportScreen from '@/screens/dashboard/ReportScreen';
import ExploreScreen from '@/screens/exercise-wiki/ExploreScreen';
import HomeScreen from '@/screens/home/HomeScreen';
import ProfileScreen from '@/screens/profile/ProfileScreen';
import GalleryScreen from '@/screens/progress-gallery/GalleryScreen';
import { getMe } from '@/services/auth';
import {
  getBodyProfile,
  getDashboard,
  getWeightTrend,
  listMuscleRecovery as listDashboardRecovery,
} from '@/services/dashboard';
import { getMedia as getWikiMedia, listEquipment, listMuscleGroups, searchExercises } from '@/services/exercise-wiki';
import { getMedia as getPhotoMedia, listProgressPhotos } from '@/services/progress-gallery';
import {
  listMuscleRecovery as listWorkoutRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
} from '@/services/workout';
import { useSession } from '@/store/session';
import type { Me } from '@/types/auth';

import { mediaById, MUSCLE_GROUPS, EQUIPMENT_LIST, RESULT_PAGE_1, WIKI_ME, WIKI_SESSION_USER } from '../test-utils/exercise-wiki-fixtures';
import {
  cleanupClients,
  DASHBOARD_DEMO,
  networkError,
  page,
  PROFILE_DEMO,
  RECOVERY_DEMO as DASHBOARD_RECOVERY,
  renderWithClient,
  TREND_DEMO,
} from '../test-utils/fe-dashboard-fixtures';
import { mediaFor, P_W06 } from '../test-utils/fe-gallery-fixtures';
import { PLAN_PPL, RECOVERY_DEMO as WORKOUT_RECOVERY, T1, T2, WEEK_SCHEDULES } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/dashboard');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/progress-gallery');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test (như fe-workout-home.test.tsx).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));
// Dùng `createElement` vì factory của `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy cả suite song song với --coverage,
// test đầu có thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mocked = {
  search: jest.mocked(searchExercises),
  muscleGroups: jest.mocked(listMuscleGroups),
  equipment: jest.mocked(listEquipment),
  wikiMedia: jest.mocked(getWikiMedia),
  photos: jest.mocked(listProgressPhotos),
  photoMedia: jest.mocked(getPhotoMedia),
  dashboard: jest.mocked(getDashboard),
  trend: jest.mocked(getWeightTrend),
  bodyProfile: jest.mocked(getBodyProfile),
  dashboardRecovery: jest.mocked(listDashboardRecovery),
  sessions: jest.mocked(listSessions),
  schedules: jest.mocked(listSchedules),
  plans: jest.mocked(listWorkoutPlans),
  templates: jest.mocked(listPlanTemplates),
  workoutRecovery: jest.mocked(listWorkoutRecovery),
};

// Chuỗi kỳ vọng chép nguyên từ frontend-standards §8.2 và thông điệp lỗi mạng của core (không dùng lại hằng của code).
const RETRY = 'Thử lại';
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const WAIT = { timeout: 5000 };
// Persona seed "demo" đủ quyền của cả 4 tab, để mọi mục gọi API đều được mount.
const ALL_ME: Me = {
  ...WIKI_ME,
  permissions: [...WIKI_ME.permissions, 'progress_photo:manage_own', 'report:export_own', 'ai:use'],
};

/** Bấm "Thử lại" của `ErrorState` (trong mục `testID` nếu có) và chờ API được gọi thêm đúng một lần. */
async function pressRetry(api: jest.Mock, sectionTestID?: string) {
  // Mục chỉ mount sau khi `/auth/me` về, nên chờ mục xuất hiện trước khi tìm trong đó.
  const scope = sectionTestID === undefined ? screen : within(await screen.findByTestId(sectionTestID, {}, WAIT));
  expect(await scope.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
  const before = api.mock.calls.length;
  await fireEvent.press(scope.getByRole('button', { name: RETRY }));
  await waitFor(() => expect(api).toHaveBeenCalledTimes(before + 1), WAIT);
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn`.
  useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
  mockedGetMe.mockResolvedValue(ALL_ME);
  mocked.search.mockResolvedValue(RESULT_PAGE_1);
  mocked.muscleGroups.mockResolvedValue(MUSCLE_GROUPS);
  mocked.equipment.mockResolvedValue(EQUIPMENT_LIST);
  mocked.wikiMedia.mockImplementation(mediaById);
  mocked.photos.mockResolvedValue(page([P_W06]));
  mocked.photoMedia.mockImplementation(async (id: string) => mediaFor(id));
  mocked.dashboard.mockResolvedValue(DASHBOARD_DEMO);
  mocked.trend.mockResolvedValue(TREND_DEMO);
  mocked.bodyProfile.mockResolvedValue(PROFILE_DEMO);
  mocked.dashboardRecovery.mockResolvedValue(DASHBOARD_RECOVERY);
  mocked.sessions.mockResolvedValue(page([]));
  mocked.schedules.mockResolvedValue(WEEK_SCHEDULES);
  mocked.plans.mockResolvedValue(page([PLAN_PPL]));
  mocked.templates.mockResolvedValue(page([T1, T2]));
  mocked.workoutRecovery.mockResolvedValue(WORKOUT_RECOVERY);
});

afterEach(async () => {
  await cleanupClients();
});

describe('Lỗi có "Thử lại" ở 4 tab (UIP-14)', () => {
  it('UIP-14 Tập luyện: GET /auth/me lỗi hiện ErrorState, "Thử lại" gọi lại và hiện trang chủ', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError());
    await renderWithClient(<HomeScreen />);

    await pressRetry(mockedGetMe);
    expect(await screen.findByText('Mục tiêu tuần', {}, WAIT)).toBeTruthy();
    expect(await within(screen.getByTestId('my-plans-section')).findByText('PPL của An', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Tập luyện: mục "Giáo án của tôi" lỗi riêng, "Thử lại" trong mục gọi lại GET /workout-plans', async () => {
    mocked.plans.mockRejectedValueOnce(networkError());
    await renderWithClient(<HomeScreen />);

    await pressRetry(mocked.plans, 'my-plans-section');
    expect(await within(screen.getByTestId('my-plans-section')).findByText('PPL của An', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Tập luyện: mục "Mục tiêu tuần" lỗi riêng, "Thử lại" gọi lại GET /scheduled-workouts', async () => {
    mocked.schedules.mockRejectedValueOnce(networkError());
    await renderWithClient(<HomeScreen />);

    await pressRetry(mocked.schedules, 'week-goal-section');
    const weekGoal = within(screen.getByTestId('week-goal-section'));
    expect(await weekGoal.findByText(/^Đã tập \d+\/\d+ buổi theo lịch$/, {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('UIP-14 Tập luyện: mục "Giáo án mẫu" lỗi riêng, "Thử lại" gọi lại GET /plan-templates', async () => {
    mocked.templates.mockRejectedValueOnce(networkError());
    await renderWithClient(<HomeScreen />);

    await pressRetry(mocked.templates, 'plan-templates-section');
    const templates = within(screen.getByTestId('plan-templates-section'));
    expect(await templates.findAllByRole('button', { name: 'Dùng giáo án' }, WAIT)).toHaveLength(2);
  });

  it('UIP-14 Tập luyện: mục "Trạng thái phục hồi" lỗi riêng, "Thử lại" gọi lại GET /muscle-recovery', async () => {
    mocked.workoutRecovery.mockRejectedValueOnce(networkError());
    await renderWithClient(<HomeScreen />);

    await pressRetry(mocked.workoutRecovery, 'recovery-section');
    expect(await within(screen.getByTestId('recovery-section')).findByText('Ngực', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Khám phá: GET /auth/me lỗi hiện ErrorState, "Thử lại" gọi lại rồi tải danh sách bài tập', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError());
    await renderWithClient(<ExploreScreen />);

    await pressRetry(mockedGetMe);
    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Khám phá: danh sách bài tập lỗi hiện ErrorState, "Thử lại" gọi lại GET /exercises', async () => {
    mocked.search.mockRejectedValueOnce(networkError());
    await renderWithClient(<ExploreScreen />);

    await pressRetry(mocked.search);
    expect(await screen.findByText('Chèo tạ đơn một tay', {}, WAIT)).toBeTruthy();
    expect(mocked.search.mock.calls.map(([params]) => params)).toEqual([{ limit: 20 }, { limit: 20 }]);
  });

  it('UIP-14 Báo cáo: GET /dashboard lỗi hiện ErrorState, "Thử lại" gọi lại và hiện báo cáo', async () => {
    mocked.dashboard.mockRejectedValueOnce(networkError());
    await renderWithClient(<ReportScreen />);

    await pressRetry(mocked.dashboard);
    expect(await screen.findByText('Hôm nay', {}, WAIT)).toBeTruthy();
    expect(await screen.findByText('172 cm', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Báo cáo: mục "Phục hồi" lỗi riêng, "Thử lại" trong mục gọi lại GET /muscle-recovery', async () => {
    mocked.dashboardRecovery.mockRejectedValueOnce(networkError());
    await renderWithClient(<ReportScreen />);

    await pressRetry(mocked.dashboardRecovery, 'recovery-section');
    expect(await within(screen.getByTestId('recovery-section')).findByText('Ngực', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Báo cáo: nhật ký ảnh lỗi hiện ErrorState, "Thử lại" gọi lại GET /progress-photos', async () => {
    mocked.photos.mockRejectedValueOnce(networkError());
    await renderWithClient(<GalleryScreen />);

    await pressRetry(mocked.photos);
    expect(await screen.findByLabelText('Ảnh 26/11/2026, Mặt trước', {}, WAIT)).toBeTruthy();
  });

  it('UIP-14 Cá nhân: GET /auth/me lỗi hiện ErrorState, "Thử lại" gọi lại và hiện thẻ tài khoản', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError());
    await renderWithClient(<ProfileScreen />);

    await pressRetry(mockedGetMe);
    expect(await screen.findByText('demo@smartworkout.local', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });
});
