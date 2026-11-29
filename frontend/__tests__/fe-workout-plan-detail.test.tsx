import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import PlanDetailScreen from '@/screens/workout/PlanDetailScreen';
import { getMe } from '@/services/auth';
import { listExerciseAlternatives, listWorkoutPlans } from '@/services/workout';

import {
  cleanupClients,
  DEMO_ME,
  DUMBBELL_PRESS,
  fakeDateOnly,
  MACHINE_PRESS,
  meWithout,
  networkError,
  neverResolves,
  NOW,
  page,
  PLAN_PPL,
  renderWithClient,
  resetWorkoutState,
  withSafeArea,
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

// Lần render đầu của suite nạp lười module React Native; chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedParams = jest.mocked(useLocalSearchParams);
const mockedListWorkoutPlans = jest.mocked(listWorkoutPlans);
const mockedListAlternatives = jest.mocked(listExerciseAlternatives);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const LOADING = 'Đang tải...';
const PUSH_NAME = 'Push – Ngực/Vai/Tay sau';
const SWAP_BENCH = 'Đổi bài Đẩy ngực với tạ đòn';
const WAIT = { timeout: 5000 };

function renderDetail() {
  return renderWithClient(withSafeArea(<PlanDetailScreen />));
}

async function waitForPlan() {
  await screen.findByText('PPL của An', {}, WAIT);
}

function chip(label: string) {
  return screen.getByRole('button', { name: label });
}

function panel() {
  return within(screen.getByTestId('alternatives-panel'));
}

async function openBenchAlternatives() {
  await fireEvent.press(screen.getByRole('button', { name: SWAP_BENCH }));
  await screen.findByTestId('alternatives-panel', {}, WAIT);
}

beforeEach(() => {
  jest.clearAllMocks();
  fakeDateOnly(NOW);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedParams.mockReturnValue({ id: 'plan-ppl' });
  mockedListWorkoutPlans.mockResolvedValue(page([PLAN_PPL]));
  mockedListAlternatives.mockResolvedValue(page([MACHINE_PRESS, DUMBBELL_PRESS]));
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Chi tiết giáo án: hiển thị và chọn buổi (spec §2.2 "Chi tiết giáo án")', () => {
  it('FEWO-10 (a) hiện giáo án, chip "Buổi 1" được chọn, bài của buổi Push, đúng 1 nhãn "AI", nút "Bắt đầu"', async () => {
    await renderDetail();
    await waitForPlan();

    expect(mockedListWorkoutPlans).toHaveBeenCalledWith({ limit: 100 });
    expect(screen.getByText(PLAN_PPL.description!)).toBeTruthy();
    expect(screen.getByText('3 buổi • 12 tuần')).toBeTruthy();
    expect(chip('Buổi 1')).toBeSelected();
    expect(chip('Buổi 1').props.accessibilityState).toEqual(expect.objectContaining({ selected: true }));
    expect(chip('Buổi 2')).not.toBeSelected();
    expect(chip('Buổi 3')).not.toBeSelected();
    expect(screen.getByText(PUSH_NAME)).toBeTruthy();
    expect(screen.getByText('Đẩy ngực với tạ đòn')).toBeTruthy();
    expect(screen.getByText('4 hiệp × 6–8 rep • nghỉ 02:30')).toBeTruthy();
    expect(screen.getByText('Đẩy ngực dốc lên tạ đơn')).toBeTruthy();
    expect(screen.getByText('3 hiệp × 8–10 rep • nghỉ 02:00')).toBeTruthy();
    expect(screen.getAllByText('AI')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Bắt đầu' })).toBeTruthy();
    expect(mockedListAlternatives).not.toHaveBeenCalled();
  });

  it('FEWO-10 (b) bấm Chip "Buổi 3": hiện buổi Legs và bài Squat', async () => {
    await renderDetail();
    await waitForPlan();

    await fireEvent.press(chip('Buổi 3'));

    expect(chip('Buổi 3')).toBeSelected();
    expect(chip('Buổi 1')).not.toBeSelected();
    expect(screen.getByText('Legs – Chân/Mông')).toBeTruthy();
    expect(screen.getByText('Squat với tạ đòn')).toBeTruthy();
    expect(screen.getByText('4 hiệp × 6–8 rep • nghỉ 03:00')).toBeTruthy();
    expect(screen.queryByText(PUSH_NAME)).toBeNull();
    expect(screen.queryByText('Đẩy ngực với tạ đòn')).toBeNull();
  });

  it('FEWO-10 (c) params day "day-legs": Chip "Buổi 3" được chọn ngay từ đầu', async () => {
    mockedParams.mockReturnValue({ id: 'plan-ppl', day: 'day-legs' });
    await renderDetail();
    await waitForPlan();

    expect(chip('Buổi 3')).toBeSelected();
    expect(chip('Buổi 1')).not.toBeSelected();
    expect(screen.getByText('Legs – Chân/Mông')).toBeTruthy();
  });

  it('FEWO-10 (d) id không có trong danh sách: "Không tìm thấy giáo án", "Quay lại" gọi router.back', async () => {
    mockedParams.mockReturnValue({ id: 'khong-co' });
    await renderDetail();

    expect(await screen.findByText('Không tìm thấy giáo án', {}, WAIT)).toBeTruthy();
    expect(screen.queryByText('PPL của An')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }));

    expect(router.back).toHaveBeenCalledTimes(1);
  });

  it('FEWO-10 (e) danh sách giáo án đang tải: hiện LoadingState', async () => {
    mockedListWorkoutPlans.mockReturnValue(neverResolves());
    await renderDetail();

    expect(screen.getByLabelText(LOADING)).toBeTruthy();
    expect(screen.queryByText('PPL của An')).toBeNull();
  });

  it('FEWO-10 (e) lỗi mạng rồi bấm "Thử lại": hiện thông điệp, sau đó hiện giáo án', async () => {
    mockedListWorkoutPlans.mockRejectedValueOnce(networkError());
    mockedListWorkoutPlans.mockResolvedValueOnce(page([PLAN_PPL]));
    await renderDetail();

    expect(await screen.findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('PPL của An', {}, WAIT)).toBeTruthy();
    expect(mockedListWorkoutPlans).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEWO-10 (f) bấm "Xếp lịch": mở màn xếp lịch với plan_day_id và day_name của buổi đang chọn', async () => {
    await renderDetail();
    await waitForPlan();

    await fireEvent.press(screen.getByRole('button', { name: 'Xếp lịch' }));

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/workout/schedule',
      params: { plan_day_id: 'day-push', day_name: PUSH_NAME },
    });
  });
});

describe('Chi tiết giáo án: đổi bài thay thế (spec §2.2 "Chi tiết giáo án", §2.3 useAlternatives)', () => {
  it('FEWO-11 (a) mở khung, chọn "Đẩy ngực máy": đổi tên, meta "Thay cho …", đóng khung, mất nhãn "AI"', async () => {
    await renderDetail();
    await waitForPlan();

    await openBenchAlternatives();
    expect(mockedListAlternatives).toHaveBeenCalledTimes(1);
    expect(mockedListAlternatives).toHaveBeenCalledWith(26, { limit: 5 });
    expect(await panel().findByText('Đẩy ngực tạ đơn', {}, WAIT)).toBeTruthy();

    await fireEvent.press(panel().getByRole('button', { name: 'Đẩy ngực máy' }));

    expect(screen.queryByTestId('alternatives-panel')).toBeNull();
    expect(screen.queryByText('Đẩy ngực tạ đơn')).toBeNull();
    expect(screen.getByText('Đẩy ngực máy')).toBeTruthy();
    expect(screen.getByText('Thay cho Đẩy ngực với tạ đòn • 4 hiệp × 6–8 rep • nghỉ 02:30')).toBeTruthy();
    expect(screen.queryByText('Đẩy ngực với tạ đòn')).toBeNull();
    expect(screen.queryByText('AI')).toBeNull();
    // Bài khác của buổi giữ nguyên; nút đổi bài vẫn mang tên bài gốc.
    expect(screen.getByText('3 hiệp × 8–10 rep • nghỉ 02:00')).toBeTruthy();
    expect(screen.getByRole('button', { name: SWAP_BENCH })).toBeTruthy();
  });

  it('FEWO-11 (a) nút "Đóng" ẩn khung mà không đổi bài', async () => {
    await renderDetail();
    await waitForPlan();
    await openBenchAlternatives();
    await panel().findByText('Đẩy ngực máy', {}, WAIT);

    await fireEvent.press(panel().getByRole('button', { name: 'Đóng' }));

    expect(screen.queryByTestId('alternatives-panel')).toBeNull();
    expect(screen.getByText('Đẩy ngực với tạ đòn')).toBeTruthy();
    expect(screen.getAllByText('AI')).toHaveLength(1);
  });

  it('FEWO-11 (b) không có gợi ý: hiện "Không có bài thay thế"', async () => {
    mockedListAlternatives.mockResolvedValue(page([]));
    await renderDetail();
    await waitForPlan();

    await openBenchAlternatives();

    expect(await panel().findByText('Không có bài thay thế', {}, WAIT)).toBeTruthy();
  });

  it('FEWO-11 (c) lỗi mạng: thông điệp trong khung kèm "Thử lại", bấm thì tải lại gợi ý', async () => {
    mockedListAlternatives.mockRejectedValueOnce(networkError());
    await renderDetail();
    await waitForPlan();

    await openBenchAlternatives();

    expect(await panel().findByText(NETWORK_MESSAGE, {}, WAIT)).toBeTruthy();
    await fireEvent.press(panel().getByRole('button', { name: 'Thử lại' }));

    expect(await panel().findByText('Đẩy ngực máy', {}, WAIT)).toBeTruthy();
    expect(mockedListAlternatives).toHaveBeenCalledTimes(2);
    expect(panel().queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEWO-11 (d) thiếu exercise:read: không có nút "Đổi bài …", không gọi listExerciseAlternatives', async () => {
    mockedGetMe.mockResolvedValue(meWithout('exercise:read'));
    await renderDetail();
    await waitForPlan();

    expect(screen.queryByLabelText(/^Đổi bài/)).toBeNull();
    expect(screen.getByText('Đẩy ngực với tạ đòn')).toBeTruthy();
    await waitFor(() => expect(mockedListAlternatives).not.toHaveBeenCalled());
  });
});
