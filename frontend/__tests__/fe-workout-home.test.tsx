import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';

import HomeScreen from '@/screens/home/HomeScreen';
import { getMe } from '@/services/auth';
import {
  createWorkoutPlan,
  listMuscleRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
} from '@/services/workout';
import type { WorkoutPlan } from '@/types/workout';

import {
  apiError,
  cleanupClients,
  deferred,
  DEMO_ME,
  EDITOR_ME,
  flushPromises,
  meWithout,
  networkError,
  neverResolves,
  NOW,
  page,
  PLAN_DRAFT,
  PLAN_OLD,
  PLAN_PPL,
  RECOVERY_DEMO,
  recoveryItem,
  renderWithClient,
  resetWorkoutState,
  SC_4,
  schedule,
  T1,
  T2,
  toSummary,
  WEEK_SCHEDULES,
  WS_CUR,
} from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Thư viện vẽ SVG không cần khi test; mock trong file test theo spec §5 (không sửa jest.setup.ts).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy cả suite song song với --coverage,
// test đầu có thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedListSessions = jest.mocked(listSessions);
const mockedListSchedules = jest.mocked(listSchedules);
const mockedListWorkoutPlans = jest.mocked(listWorkoutPlans);
const mockedListPlanTemplates = jest.mocked(listPlanTemplates);
const mockedListMuscleRecovery = jest.mocked(listMuscleRecovery);
const mockedCreateWorkoutPlan = jest.mocked(createWorkoutPlan);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const LOADING = 'Đang tải...';
const WAIT = { timeout: 5000 };

// Chỉ giả `Date` (spec §5: thời điểm NOW); timer thật để React Query và testing-library chạy như thường.
const REAL_TIMER_APIS = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

function section(testID: string) {
  return within(screen.getByTestId(testID));
}

function renderHome() {
  return renderWithClient(<HomeScreen />);
}

/** Chờ `/auth/me` và mọi mục tự tải xong, để không có cập nhật state ngoài `act` khi test kết thúc. */
async function waitForHomeLoaded() {
  await screen.findByText('Mục tiêu tuần', {}, WAIT);
  await waitFor(() => expect(screen.queryAllByLabelText(LOADING)).toHaveLength(0), WAIT);
}

function expectNoWorkoutApiCalled() {
  for (const fn of [mockedListSchedules, mockedListWorkoutPlans, mockedListPlanTemplates, mockedListMuscleRecovery, mockedListSessions]) {
    expect(fn).not.toHaveBeenCalled();
  }
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ doNotFake: [...REAL_TIMER_APIS] });
  jest.setSystemTime(NOW);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedListSessions.mockResolvedValue(page([]));
  mockedListSchedules.mockResolvedValue(WEEK_SCHEDULES);
  mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
  mockedListPlanTemplates.mockResolvedValue(page([T1, T2]));
  mockedListMuscleRecovery.mockResolvedValue(RECOVERY_DEMO);
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Trang chủ: tải, lỗi, quyền (spec §2.2 "Quyền", "Trang chủ")', () => {
  it('FEWO-05 (a) /auth/me đang tải: hiện LoadingState, chưa gọi API tập luyện', async () => {
    mockedGetMe.mockReturnValue(neverResolves());
    await renderHome();

    expect(screen.getByText('Tập luyện')).toBeTruthy();
    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expectNoWorkoutApiCalled();
  });

  it('FEWO-05 (b) /auth/me lỗi mạng: hiện thông điệp, bấm "Thử lại" thì gọi lại và hiện trang chủ', async () => {
    mockedGetMe.mockRejectedValueOnce(networkError());
    mockedGetMe.mockResolvedValueOnce(DEMO_ME);
    await renderHome();

    expect(await screen.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Mục tiêu tuần', {}, WAIT)).toBeTruthy();
    expect(mockedGetMe).toHaveBeenCalledTimes(2);
    await waitForHomeLoaded();
  });

  it('FEWO-05 (c) editor thiếu workout:manage_own: chỉ ScreenHeader và EmptyState, không gọi API tập luyện', async () => {
    mockedGetMe.mockResolvedValue(EDITOR_ME);
    await renderHome();

    expect(await screen.findByText('Bạn không có quyền dùng tính năng tập luyện', {}, WAIT)).toBeTruthy();
    expect(screen.getByText('Tập luyện')).toBeTruthy();
    for (const title of ['Mục tiêu tuần', 'Hôm nay', 'Giáo án của tôi', 'Giáo án mẫu', 'Trạng thái phục hồi']) {
      expect(screen.queryByText(title)).toBeNull();
    }
    await flushPromises();
    expectNoWorkoutApiCalled();
  });

  it('FEWO-05 (d) thiếu plan_template:read: ẩn "Giáo án mẫu", không gọi listPlanTemplates', async () => {
    mockedGetMe.mockResolvedValue(meWithout('plan_template:read'));
    await renderHome();
    await waitForHomeLoaded();

    expect(screen.queryByText('Giáo án mẫu')).toBeNull();
    expect(mockedListPlanTemplates).not.toHaveBeenCalled();
    expect(screen.getByText('Giáo án của tôi')).toBeTruthy();
    expect(await section('my-plans-section').findByText('PPL của An', {}, WAIT)).toBeTruthy();
  });

  it('FEWO-05 (e) lỗi riêng mục "Giáo án của tôi": mục khác vẫn hiện, "Thử lại" tải lại mục đó', async () => {
    mockedListWorkoutPlans.mockRejectedValueOnce(networkError());
    mockedListWorkoutPlans.mockResolvedValueOnce(page([PLAN_PPL]));
    await renderHome();
    await waitForHomeLoaded();

    const plans = section('my-plans-section');
    expect(plans.getByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(screen.getAllByText(NETWORK_MESSAGE)).toHaveLength(1);
    expect(screen.getByText('Mục tiêu tuần')).toBeTruthy();
    expect(screen.getByText('Đã tập 1/4 buổi theo lịch')).toBeTruthy();
    expect(screen.getByText('Trạng thái phục hồi')).toBeTruthy();
    expect(screen.getByText('Ngực')).toBeTruthy();

    await fireEvent.press(plans.getByRole('button', { name: 'Thử lại' }));

    expect(await section('my-plans-section').findByText('PPL của An', {}, WAIT)).toBeTruthy();
    expect(mockedListWorkoutPlans).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });
});

describe('Trang chủ: Mục tiêu tuần và Hôm nay (spec §2.2 ý 2, 3)', () => {
  it('FEWO-06 tuần 23–29/11: "Đã tập 1/4", WeekStrip tick T2, thẻ hôm nay và đúng 1 nút "Xem buổi tập"', async () => {
    await renderHome();
    await waitForHomeLoaded();

    expect(mockedListSchedules).toHaveBeenCalledWith({ from: '2026-11-23', to: '2026-11-29', limit: 100 });
    expect(screen.getByText('Đã tập 1/4 buổi theo lịch')).toBeTruthy();
    expect(screen.getByLabelText('T2 ngày 23, đã tập')).toBeTruthy();

    const today = section('today-section');
    expect(today.getByText('Tập bù Push')).toBeTruthy();
    expect(today.getByText('PPL của An')).toBeTruthy();
    expect(today.getByText('Đã xác nhận tập dù nhóm cơ chưa hồi phục')).toBeTruthy();
    expect(today.getByText('Chạy bộ công viên')).toBeTruthy();
    expect(today.getByText('Buổi tự do')).toBeTruthy();
    expect(screen.queryByText('Legs – Chân/Mông')).toBeNull();

    const buttons = screen.getAllByRole('button', { name: 'Xem buổi tập' });
    expect(buttons).toHaveLength(1);
    await fireEvent.press(buttons[0]!);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-ppl?day=day-push');
  });

  it('FEWO-06 (b) tuần không có lịch: "Hôm nay chưa có lịch tập" và "Đã tập 0/0 buổi theo lịch"', async () => {
    mockedListSchedules.mockResolvedValue(page([]));
    await renderHome();
    await waitForHomeLoaded();

    expect(section('today-section').getByText('Hôm nay chưa có lịch tập')).toBeTruthy();
    expect(screen.getByText('Đã tập 0/0 buổi theo lịch')).toBeTruthy();
  });

  it('FEWO-06 (c) lịch xếp thẳng từ giáo án mẫu: hiện tên buổi và giáo án, không có nút "Xem buổi tập"', async () => {
    const fromTemplate = schedule({
      id: 'sc-9',
      scheduled_date: '2026-11-26',
      plan_day: { id: 't1-d1', plan_id: T1.id, plan_name: 'Full Body cho người mới', day_no: 1, name: 'Toàn thân A' },
    });
    mockedListSchedules.mockResolvedValue(page([SC_4, fromTemplate]));
    await renderHome();
    await waitForHomeLoaded();

    const today = section('today-section');
    expect(today.getByText('Toàn thân A')).toBeTruthy();
    expect(today.getByText('Full Body cho người mới')).toBeTruthy();
    expect(today.getByText('Chạy bộ công viên')).toBeTruthy();
    expect(screen.queryByLabelText('Xem buổi tập')).toBeNull();
  });
});

describe('Trang chủ: Giáo án của tôi, Giáo án mẫu (spec §2.2 ý 4, 5)', () => {
  it('FEWO-07 (a) bỏ giáo án archived, meta và badge "Nháp", HeroCard giáo án mẫu; bấm giáo án mở chi tiết', async () => {
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL, PLAN_OLD, PLAN_DRAFT]));
    await renderHome();
    await waitForHomeLoaded();

    expect(mockedListWorkoutPlans).toHaveBeenCalledWith({ limit: 100 });
    expect(mockedListPlanTemplates).toHaveBeenCalledWith({ limit: 20 });

    const plans = section('my-plans-section');
    expect(plans.getByText('PPL của An')).toBeTruthy();
    expect(plans.getByText('3 buổi • 12 tuần')).toBeTruthy();
    expect(plans.getByText('Giáo án cho khách mới (nháp)')).toBeTruthy();
    expect(plans.getByText('1 buổi')).toBeTruthy();
    expect(plans.getByText('Nháp')).toBeTruthy();
    expect(screen.queryByText('PPL (giai đoạn trước)')).toBeNull();

    const templates = section('plan-templates-section');
    for (const text of ['Full Body cho người mới', 'CƠ BẢN', '8 tuần', '2 buổi', 'Push / Pull / Legs', 'TRUNG CẤP', '12 tuần', '3 buổi']) {
      expect(templates.getByText(text)).toBeTruthy();
    }
    expect(templates.getAllByRole('button', { name: 'Dùng giáo án' })).toHaveLength(2);

    await fireEvent.press(plans.getByText('PPL của An'));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-ppl');
  });

  it('FEWO-07 (b) newbie: mọi danh sách rỗng hiện thông điệp rỗng, không có thẻ buổi dở', async () => {
    mockedListSchedules.mockResolvedValue(page([]));
    mockedListWorkoutPlans.mockResolvedValue(page([]));
    mockedListPlanTemplates.mockResolvedValue(page([]));
    mockedListMuscleRecovery.mockResolvedValue(page([]));
    await renderHome();
    await waitForHomeLoaded();

    expect(screen.getByText('Bạn chưa có giáo án')).toBeTruthy();
    expect(screen.getByText('Chọn một giáo án mẫu bên dưới để bắt đầu')).toBeTruthy();
    expect(screen.getByText('Chưa có giáo án mẫu')).toBeTruthy();
    expect(screen.getByText('Hôm nay chưa có lịch tập')).toBeTruthy();
    expect(screen.getByText('Chưa có dữ liệu phục hồi')).toBeTruthy();
    expect(screen.queryByText('Buổi tập đang dở')).toBeNull();
    expect(screen.queryByTestId('in-progress-card')).toBeNull();
  });
});

describe('Trang chủ: nhân bản giáo án mẫu (spec §2.2 ý 5, §2.4)', () => {
  beforeEach(() => {
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL, PLAN_OLD, PLAN_DRAFT]));
  });

  it('FEWO-08 bấm 2 lần khi đang chờ chỉ gửi 1 lần; thành công thì invalidate ["workout-plans"] rồi mở giáo án mới', async () => {
    const pending = deferred<WorkoutPlan>();
    mockedCreateWorkoutPlan.mockReturnValue(pending.promise);
    const { client } = await renderHome();
    await waitForHomeLoaded();
    const invalidateSpy = jest.spyOn(client, 'invalidateQueries');

    const useButton = section('plan-templates-section').getAllByRole('button', { name: 'Dùng giáo án' })[0]!;
    await fireEvent.press(useButton);
    await fireEvent.press(useButton);
    await flushPromises();

    expect(mockedCreateWorkoutPlan).toHaveBeenCalledTimes(1);
    expect(mockedCreateWorkoutPlan).toHaveBeenCalledWith({ source_plan_id: '5eed1000-0000-4000-8000-000000000001' });
    expect(router.push).not.toHaveBeenCalled();

    pending.resolve({ ...PLAN_PPL, id: 'plan-new' });

    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1), WAIT);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-new');
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ['workout-plans'] });
    // Invalidate trước rồi mới điều hướng (spec §2.2 ý 5).
    const pushOrder = jest.mocked(router.push).mock.invocationCallOrder[0]!;
    expect(invalidateSpy.mock.invocationCallOrder[0]!).toBeLessThan(pushOrder);
    expect(mockedCreateWorkoutPlan).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(mockedListWorkoutPlans).toHaveBeenCalledTimes(2), WAIT);
  });

  it('FEWO-08 lỗi 422, 403, mạng: hiện thông điệp trong mục "Giáo án mẫu", không điều hướng', async () => {
    const sourceDetail = { field: 'source_plan_id', message: 'Không tìm thấy giáo án mẫu', code: 'value_error' };
    const cases: [Error, string][] = [
      [apiError(422, 'validation_error', 'Giáo án mẫu không dùng được', [sourceDetail]), 'Giáo án mẫu không dùng được'],
      [apiError(403, 'permission_denied'), 'Bạn không có quyền thực hiện thao tác này'],
      [networkError(), NETWORK_MESSAGE],
    ];

    for (const [index, [err, message]] of cases.entries()) {
      mockedCreateWorkoutPlan.mockRejectedValueOnce(err);
      await renderHome();
      await waitForHomeLoaded();

      await fireEvent.press(section('plan-templates-section').getAllByRole('button', { name: 'Dùng giáo án' })[0]!);

      expect(await section('plan-templates-section').findByText(message, {}, WAIT)).toBeTruthy();
      expect(mockedCreateWorkoutPlan).toHaveBeenCalledTimes(index + 1);
      expect(mockedCreateWorkoutPlan).toHaveBeenLastCalledWith({ source_plan_id: T1.id });
      expect(router.push).not.toHaveBeenCalled();
      await cleanupClients();
    }
  });
});

describe('Trang chủ: buổi dở và trạng thái phục hồi (spec §2.2 ý 1, 6)', () => {
  it('FEWO-09 (a) có buổi in_progress: thẻ "Buổi tập đang dở", bấm "Tiếp tục" mở buổi tập', async () => {
    mockedListSessions.mockResolvedValue(page([toSummary(WS_CUR)]));
    await renderHome();
    await waitForHomeLoaded();

    expect(mockedListSessions).toHaveBeenCalledWith({ status: 'in_progress', limit: 1 });
    expect(mockedListMuscleRecovery).toHaveBeenCalledWith({ limit: 100 });
    const card = section('in-progress-card');
    expect(card.getByText('Buổi tập đang dở')).toBeTruthy();
    expect(card.getByText('Push – Ngực/Vai/Tay sau')).toBeTruthy();

    await fireEvent.press(card.getByRole('button', { name: 'Tiếp tục' }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/workout/session/ws-cur');
  });

  it('FEWO-09 (b) heatmap và nhóm chưa hồi phục sắp recovery_pct tăng dần, bỏ nhóm ready', async () => {
    // Đảo thứ tự đầu vào để chứng minh màn tự sắp, không dựa vào thứ tự server trả.
    mockedListMuscleRecovery.mockResolvedValue(page([...RECOVERY_DEMO.data].reverse()));
    await renderHome();
    await waitForHomeLoaded();

    const recovery = section('recovery-section');
    expect(recovery.getByLabelText('Bản đồ phục hồi: 1 nhóm cần nghỉ, 1 nhóm đang hồi phục')).toBeTruthy();
    expect(recovery.getByText('Ngực')).toBeTruthy();
    expect(recovery.getByText('Cần nghỉ • còn 59 giờ')).toBeTruthy();
    expect(recovery.getByText('Tay sau')).toBeTruthy();
    expect(recovery.getByText('Đang hồi phục • còn 10 giờ')).toBeTruthy();
    const names = recovery.getAllByText(/^(Ngực|Tay sau)$/).map((node) => node.props.children);
    expect(names).toEqual(['Ngực', 'Tay sau']);
    expect(screen.queryByText('Tay trước')).toBeNull();
  });

  it('FEWO-09 (c) mọi nhóm ready: "Mọi nhóm cơ đã sẵn sàng tập"', async () => {
    mockedListMuscleRecovery.mockResolvedValue(
      page([
        recoveryItem({ muscle_group_id: 17, muscle_code: 'biceps', muscle_name: 'Tay trước', recovery_status: 'ready', recovery_pct: 100, remaining_hours: 0 }),
        recoveryItem({ muscle_group_id: 6, muscle_code: 'lats', muscle_name: 'Lưng xô', recovery_status: 'ready', recovery_pct: 100, remaining_hours: 0 }),
      ]),
    );
    await renderHome();
    await waitForHomeLoaded();

    expect(section('recovery-section').getByText('Mọi nhóm cơ đã sẵn sàng tập')).toBeTruthy();
    expect(screen.queryByText('Tay trước')).toBeNull();
  });

  it('FEWO-09 (d) lỗi riêng mục phục hồi: "Mục tiêu tuần" vẫn hiện, "Thử lại" tải lại mục', async () => {
    mockedListMuscleRecovery.mockRejectedValueOnce(networkError());
    mockedListMuscleRecovery.mockResolvedValueOnce(RECOVERY_DEMO);
    await renderHome();
    await waitForHomeLoaded();

    const recovery = section('recovery-section');
    expect(recovery.getByText(NETWORK_MESSAGE)).toBeTruthy();
    expect(screen.getAllByText(NETWORK_MESSAGE)).toHaveLength(1);
    expect(screen.getByText('Mục tiêu tuần')).toBeTruthy();
    expect(screen.getByText('Đã tập 1/4 buổi theo lịch')).toBeTruthy();

    await fireEvent.press(recovery.getByRole('button', { name: 'Thử lại' }));

    expect(await section('recovery-section').findByText('Ngực', {}, WAIT)).toBeTruthy();
    expect(mockedListMuscleRecovery).toHaveBeenCalledTimes(2);
  });
});
