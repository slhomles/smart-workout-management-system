import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';

import { buildWeek, startOfWeek, WeekStrip } from '@/components/common';
import HomeScreen from '@/screens/home/HomeScreen';
import { MyPlansSection } from '@/screens/home/MyPlansSection';
import { PlanCardPro } from '@/screens/home/PlanCardPro';
import { PlanTemplatesSection } from '@/screens/home/PlanTemplatesSection';
import { SectionCard } from '@/screens/home/SectionCard';
import { TodayScheduleSection } from '@/screens/home/TodayScheduleSection';
import { getMe } from '@/services/auth';
import {
  createWorkoutPlan,
  listMuscleRecovery,
  listPlanTemplates,
  listSchedules,
  listSessions,
  listWorkoutPlans,
} from '@/services/workout';
import { useThemeMode } from '@/store/theme-mode';
import { palettes, radius, sizes, spacing } from '@/styles/theme';
import type { Me } from '@/types/auth';
import type { WorkoutPlan } from '@/types/workout';

import {
  apiError,
  cleanupClients,
  deferred,
  DEMO_ME,
  fakeDateOnly,
  flushPromises,
  meWithout,
  networkError,
  NOW,
  page,
  PLAN_DRAFT,
  PLAN_OLD,
  PLAN_PPL,
  RECOVERY_DEMO,
  renderWithClient,
  resetWorkoutState,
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
// Thư viện vẽ SVG không cần khi test (như fe-workout-home.test.tsx và fe-ui-polish-layout.test.tsx).
jest.mock('react-native-body-highlighter', () => ({ __esModule: true, default: jest.fn(() => null) }));

jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedListSessions = jest.mocked(listSessions);
const mockedListSchedules = jest.mocked(listSchedules);
const mockedListWorkoutPlans = jest.mocked(listWorkoutPlans);
const mockedListPlanTemplates = jest.mocked(listPlanTemplates);
const mockedListMuscleRecovery = jest.mocked(listMuscleRecovery);
const mockedCreateWorkoutPlan = jest.mocked(createWorkoutPlan);

const WAIT = { timeout: 5000 };
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const MAIN_SECTIONS = ['Mục tiêu tuần', 'Hôm nay', 'Giáo án của tôi', 'Giáo án mẫu', 'Trạng thái phục hồi'];

/** Gom mọi chuỗi chữ theo thứ tự duyệt cây (giống fe-ui-polish-layout.test.tsx §UIP-11). */
function collectTexts(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((child) => collectTexts(child, out));
  else if (node !== null && typeof node === 'object' && 'children' in node) collectTexts(node.children, out);
  return out;
}

function headerTitles(): string[] {
  return screen.getAllByRole('header').map((node) => collectTexts(node).join(''));
}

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

async function renderHomeLoaded(options: { me?: Me; hasInProgress?: boolean } = {}) {
  const { me = DEMO_ME, hasInProgress = true } = options;
  fakeDateOnly(NOW);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(me);
  mockedListSessions.mockResolvedValue(hasInProgress ? page([toSummary(WS_CUR)]) : page([]));
  mockedListSchedules.mockResolvedValue(WEEK_SCHEDULES);
  mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL, PLAN_DRAFT]));
  mockedListPlanTemplates.mockResolvedValue(page([T1, T2]));
  mockedListMuscleRecovery.mockResolvedValue(RECOVERY_DEMO);

  await renderWithClient(<HomeScreen />);
  await screen.findByText('Mục tiêu tuần', {}, WAIT);
  if (hasInProgress) {
    await screen.findByText('Buổi tập đang dở', {}, WAIT);
  }
  await within(screen.getByTestId('my-plans-section')).findByText('PPL của An', {}, WAIT);
  if (me.permissions.includes('plan_template:read')) {
    await within(screen.getByTestId('plan-templates-section')).findByText(T1.name, {}, WAIT);
  }
  await within(screen.getByTestId('recovery-section')).findByText('Ngực', {}, WAIT);
  await waitFor(() => expect(screen.queryAllByLabelText('Đang tải...')).toHaveLength(0), WAIT);
}

beforeEach(() => {
  jest.clearAllMocks();
  useThemeMode.setState({ mode: 'dark' });
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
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

describe('MyPlansSection (pro-dark)', () => {
  it('FWCP-04 render 2 thẻ PlanCardPro cho active và draft, ẩn archived, hiện Nháp và điều hướng đúng', async () => {
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL, PLAN_OLD, PLAN_DRAFT]));
    await renderWithClient(<MyPlansSection />);

    const section = within(screen.getByTestId('my-plans-section'));
    const activeCard = await section.findByTestId('my-plan-card-plan-ppl', {}, WAIT);
    const draftCard = section.getByTestId('my-plan-card-plan-draft');

    expect(section.queryByTestId('my-plan-card-plan-old')).toBeNull();
    expect(section.queryByText('PPL (giai đoạn trước)')).toBeNull();
    expect(section.getAllByRole('button', { name: 'Mở' })).toHaveLength(2);
    expect(section.getByText('PPL của An')).toBeTruthy();
    expect(section.getByText('3 buổi • 12 tuần')).toBeTruthy();
    expect(section.getByText('Giáo án cho khách mới (nháp)')).toBeTruthy();
    expect(section.getByText('1 buổi')).toBeTruthy();
    expect(within(draftCard).getByText('Nháp')).toBeTruthy();
    expect(within(activeCard).queryByText('Nháp')).toBeNull();

    await fireEvent.press(activeCard);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-ppl');

    await fireEvent.press(draftCard);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-draft');
    expect(router.push).toHaveBeenCalledTimes(2);
  });

  it('FWCP-05 hiển thị đúng thông báo rỗng khi danh sách giáo án của tôi trống', async () => {
    mockedListWorkoutPlans.mockResolvedValue(page([]));
    await renderWithClient(<MyPlansSection />);

    const section = within(screen.getByTestId('my-plans-section'));
    expect(await section.findByText('Bạn chưa có giáo án', {}, WAIT)).toBeTruthy();
    expect(section.getByText('Chọn một giáo án mẫu bên dưới để bắt đầu')).toBeTruthy();
  });
});

describe('PlanTemplatesSection (pro-dark)', () => {
  it('FWCP-06 render thẻ gọn có DifficultyBolts, tag viết hoa, pill, mô tả, khoá nút khi nhân bản và xử lý lỗi', async () => {
    const pending = deferred<WorkoutPlan>();
    mockedListPlanTemplates.mockResolvedValue(page([T1, T2]));
    mockedCreateWorkoutPlan.mockReturnValueOnce(pending.promise);
    await renderWithClient(<PlanTemplatesSection />);

    const section = within(screen.getByTestId('plan-templates-section'));
    expect(await section.findByTestId('plan-template-list', {}, WAIT)).toBeTruthy();
    expect(section.getByTestId(`plan-template-card-${T1.id}`)).toBeTruthy();
    expect(section.getByTestId(`plan-template-card-${T2.id}`)).toBeTruthy();

    expect(section.getByLabelText('Độ khó 1/3')).toBeTruthy();
    expect(section.getByLabelText('Độ khó 2/3')).toBeTruthy();
    for (const text of [
      T1.name,
      T1.description!,
      'CƠ BẢN',
      '8 tuần',
      '2 buổi',
      T2.name,
      T2.description!,
      'TRUNG CẤP',
      '12 tuần',
      '3 buổi',
    ]) {
      expect(section.getByText(text)).toBeTruthy();
    }

    const useButtons = section.getAllByRole('button', { name: 'Dùng giáo án' });
    expect(useButtons).toHaveLength(2);

    await fireEvent.press(useButtons[0]!);
    await flushPromises();

    expect(mockedCreateWorkoutPlan).toHaveBeenCalledTimes(1);
    expect(mockedCreateWorkoutPlan).toHaveBeenCalledWith({ source_plan_id: T1.id });
    const lockedButtons = section.getAllByRole('button', { name: 'Dùng giáo án' });
    expect(lockedButtons[0]!.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(lockedButtons[1]!.props.accessibilityState).toMatchObject({ disabled: true, busy: false });

    await fireEvent.press(lockedButtons[0]!);
    expect(mockedCreateWorkoutPlan).toHaveBeenCalledTimes(1);

    pending.resolve({ ...PLAN_PPL, id: 'plan-cloned' });
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-cloned'), WAIT);

    // Kiểm tra khi API trả lỗi: hiện thông báo trong mục "Giáo án mẫu" và không điều hướng.
    await cleanupClients();
    jest.mocked(router.push).mockClear();
    mockedCreateWorkoutPlan.mockRejectedValueOnce(apiError(422, 'validation_error', 'Giáo án mẫu không dùng được'));
    await renderWithClient(<PlanTemplatesSection />);

    const retrySection = within(screen.getByTestId('plan-templates-section'));
    const retryButtons = await retrySection.findAllByRole('button', { name: 'Dùng giáo án' }, WAIT);
    await fireEvent.press(retryButtons[0]!);

    expect(await retrySection.findByText('Giáo án mẫu không dùng được', {}, WAIT)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('TodayScheduleSection (pro-dark)', () => {
  it('FWCP-07 hiện tiêu đề buổi tập gọn, trạng thái, đúng 1 nút Xem buổi tập chuẩn chạm, điều hướng đúng và trạng thái rỗng', async () => {
    fakeDateOnly(NOW);
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
    mockedListSchedules.mockResolvedValue(WEEK_SCHEDULES);
    await renderWithClient(<TodayScheduleSection />);

    const section = within(screen.getByTestId('today-section'));
    expect(await section.findByText('Tập bù Push', {}, WAIT)).toBeTruthy();
    expect(section.getByText('PPL của An')).toBeTruthy();
    expect(section.getByText('Đã xác nhận tập dù nhóm cơ chưa hồi phục')).toBeTruthy();
    expect(section.getByText('Chạy bộ công viên')).toBeTruthy();
    expect(section.getByText('Buổi tự do')).toBeTruthy();

    const buttons = section.getAllByRole('button', { name: 'Xem buổi tập' });
    expect(buttons).toHaveLength(1);
    const actionStyle = StyleSheet.flatten(buttons[0]!.props.style);
    expect(actionStyle.minHeight).toBeGreaterThanOrEqual(sizes.touch);
    expect(actionStyle).toMatchObject({
      backgroundColor: palettes.dark.primary,
      borderRadius: radius.icon,
    });

    await fireEvent.press(buttons[0]!);
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-ppl?day=day-push');

    // Kiểm tra pill trạng thái đã hoàn thành.
    await cleanupClients();
    mockedListSchedules.mockResolvedValue(
      page([schedule({ id: 'sc-done', scheduled_date: '2026-11-26', title: 'Buổi hoàn thành', is_completed: true })]),
    );
    await renderWithClient(<TodayScheduleSection />);
    const doneSection = within(screen.getByTestId('today-section'));
    expect(await doneSection.findByText('Đã hoàn thành', {}, WAIT)).toBeTruthy();

    // Kiểm tra trạng thái rỗng.
    await cleanupClients();
    mockedListSchedules.mockResolvedValue(page([]));
    await renderWithClient(<TodayScheduleSection />);
    const emptySection = within(screen.getByTestId('today-section'));
    expect(await emptySection.findByText('Hôm nay chưa có lịch tập', {}, WAIT)).toBeTruthy();
  });
});

describe('WeekStrip (pro-dark)', () => {
  it('FWCP-08 render đủ 7 ngày (T2–CN) ô tròn 32×32, tô màu ngày đã tập, viền nhấn hôm nay và đúng nhãn trợ năng', async () => {
    const days = buildWeek(new Date(2026, 10, 26), ['2026-11-23', '2026-11-25']);
    const { unmount } = await render(<WeekStrip days={days} />);

    for (const label of ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN']) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    expect(screen.getByLabelText('T2 ngày 23, đã tập')).toBeTruthy();
    expect(screen.getByLabelText('T4 ngày 25, đã tập')).toBeTruthy();
    expect(screen.getByLabelText('T5 ngày 26, hôm nay')).toBeTruthy();

    const mondayStyle = StyleSheet.flatten(screen.getByTestId('week-strip-day-0').props.style);
    expect(mondayStyle).toMatchObject({ width: 32, height: 32, backgroundColor: palettes.dark.primary });

    const tuesdayStyle = StyleSheet.flatten(screen.getByTestId('week-strip-day-1').props.style);
    expect(tuesdayStyle).toMatchObject({
      width: 32,
      height: 32,
      backgroundColor: palettes.dark.surfaceMuted,
      borderColor: palettes.dark.border,
      borderWidth: 1,
    });

    const thursdayStyle = StyleSheet.flatten(screen.getByTestId('week-strip-day-3').props.style);
    expect(thursdayStyle).toMatchObject({
      width: 32,
      height: 32,
      backgroundColor: palettes.dark.primarySoft,
      borderColor: palettes.dark.primary,
      borderWidth: 2,
    });

    await unmount();

    // Kiểm tra ngày hôm nay đồng thời đã tập: giữ cả hai hậu tố và có viền phân biệt hôm nay.
    const todayDoneDays = buildWeek(new Date(2026, 10, 26), ['2026-11-26']);
    await render(<WeekStrip days={todayDoneDays} />);
    expect(screen.getByLabelText('T5 ngày 26, đã tập, hôm nay')).toBeTruthy();
    const todayDoneStyle = StyleSheet.flatten(screen.getByTestId('week-strip-day-3').props.style);
    expect(todayDoneStyle).toMatchObject({
      width: 32,
      height: 32,
      backgroundColor: palettes.dark.primary,
      borderColor: palettes.dark.text,
      borderWidth: 2,
    });
  });
});

describe('HomeScreen tổng thể (FWCP-09)', () => {
  it('FWCP-09 render đủ 5 mục chính đúng thứ tự với user đầy đủ quyền, buổi đang dở đứng trước và không có nhãn ngoài phạm vi', async () => {
    await renderHomeLoaded({ me: DEMO_ME, hasInProgress: true });

    expect(headerTitles()).toEqual(['Tập luyện', 'Buổi tập đang dở', ...MAIN_SECTIONS]);
    expectIncreasing(positionsOf(collectTexts(screen.toJSON()), ['Tập luyện', 'Buổi tập đang dở', ...MAIN_SECTIONS]));

    expect(screen.queryByText('Tạo bằng AI')).toBeNull();
    expect(screen.queryByText('Dùng thử miễn phí')).toBeNull();
  });

  it('FWCP-09 ẩn Giáo án mẫu và không gọi listPlanTemplates khi thiếu quyền plan_template:read, 4 mục còn lại đúng thứ tự', async () => {
    await renderHomeLoaded({ me: meWithout('plan_template:read'), hasInProgress: false });

    expect(screen.queryByText('Buổi tập đang dở')).toBeNull();
    expect(screen.queryByText('Giáo án mẫu')).toBeNull();
    expect(screen.queryByTestId('plan-templates-section')).toBeNull();
    expect(mockedListPlanTemplates).not.toHaveBeenCalled();

    const expectedSections = ['Mục tiêu tuần', 'Hôm nay', 'Giáo án của tôi', 'Trạng thái phục hồi'];
    expect(headerTitles()).toEqual(['Tập luyện', ...expectedSections]);
    expectIncreasing(positionsOf(collectTexts(screen.toJSON()), ['Tập luyện', ...expectedSections]));
  });
});

describe('Tương thích ngược với 5 suite test cũ (FWCP-10)', () => {
  it('FWCP-10 giữ export và hành vi WeekStrip (startOfWeek, buildWeek tuần 23–29/11 và nhãn trợ năng)', async () => {
    const sunday = new Date(2026, 10, 29);
    expect(startOfWeek(sunday).getDate()).toBe(23);

    const days = buildWeek(new Date(2026, 10, 26), ['2026-11-23']);
    expect(days.map((day) => day.date.getDate())).toEqual([23, 24, 25, 26, 27, 28, 29]);
    expect(days.find((day) => day.isToday)?.date.getDate()).toBe(26);
    expect(days.filter((day) => day.isDone).map((day) => day.date.getDate())).toEqual([23]);

    await render(<WeekStrip days={days} />);
    expect(screen.getByLabelText('T2 ngày 23, đã tập')).toBeTruthy();
    expect(screen.getByLabelText('T5 ngày 26, hôm nay')).toBeTruthy();
  });

  it('FWCP-10 giữ tương thích ngược TodayScheduleSection (lỗi mạng có Thử lại tải lại thành công và đúng 1 nút Xem buổi tập)', async () => {
    fakeDateOnly(NOW);
    mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
    mockedListSchedules.mockRejectedValueOnce(networkError());
    mockedListSchedules.mockResolvedValueOnce(WEEK_SCHEDULES);
    await renderWithClient(<TodayScheduleSection />);

    const section = within(screen.getByTestId('today-section'));
    expect(await section.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(section.getByRole('button', { name: 'Thử lại' }));

    expect(await section.findByText('Tập bù Push', {}, WAIT)).toBeTruthy();
    expect(mockedListSchedules).toHaveBeenCalledTimes(2);
    expect(section.getAllByRole('button', { name: 'Xem buổi tập' })).toHaveLength(1);
  });

  it('FWCP-10 giữ tương thích ngược MyPlansSection (lỗi mạng có Thử lại, bấm tên giáo án mở chi tiết)', async () => {
    mockedListWorkoutPlans.mockRejectedValueOnce(networkError());
    mockedListWorkoutPlans.mockResolvedValueOnce(page([PLAN_PPL]));
    await renderWithClient(<MyPlansSection />);

    const section = within(screen.getByTestId('my-plans-section'));
    expect(await section.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(section.getByRole('button', { name: 'Thử lại' }));

    const planTitle = await section.findByText('PPL của An', {}, WAIT);
    expect(mockedListWorkoutPlans).toHaveBeenCalledTimes(2);
    await fireEvent.press(planTitle);
    expect(router.push).toHaveBeenCalledWith('/workout/plans/plan-ppl');
  });

  it('FWCP-10 giữ tương thích ngược PlanTemplatesSection (Thử lại khi tải lỗi, nhãn cấp độ, 2 nút Dùng giáo án, lỗi 403 và mạng)', async () => {
    mockedListPlanTemplates.mockRejectedValueOnce(networkError());
    mockedListPlanTemplates.mockResolvedValueOnce(page([T1, T2]));
    mockedCreateWorkoutPlan.mockRejectedValueOnce(apiError(403, 'permission_denied'));
    mockedCreateWorkoutPlan.mockRejectedValueOnce(networkError());
    await renderWithClient(<PlanTemplatesSection />);

    const section = within(screen.getByTestId('plan-templates-section'));
    expect(await section.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(section.getByRole('button', { name: 'Thử lại' }));

    expect(await section.findByText('CƠ BẢN', {}, WAIT)).toBeTruthy();
    expect(section.getByText('TRUNG CẤP')).toBeTruthy();
    expect(section.getAllByRole('button', { name: 'Dùng giáo án' })).toHaveLength(2);

    await fireEvent.press(section.getAllByRole('button', { name: 'Dùng giáo án' })[0]!);
    expect(await section.findByText('Bạn không có quyền thực hiện thao tác này', {}, WAIT)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();

    await fireEvent.press(section.getAllByRole('button', { name: 'Dùng giáo án' })[0]!);
    expect(await section.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
  });
});
