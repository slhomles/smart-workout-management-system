import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import ScheduleWorkoutScreen from '@/screens/workout/ScheduleWorkoutScreen';
import { getMe } from '@/services/auth';
import { createSchedule, listMuscleRecovery } from '@/services/workout';
import type { ScheduledWorkout } from '@/types/workout';

import {
  apiError,
  cleanupClients,
  deferred,
  DEMO_ME,
  fakeDateOnly,
  networkError,
  NOW,
  page,
  PUSH_REF,
  recoveryItem,
  renderWithClient,
  resetWorkoutState,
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
const mockedCreateSchedule = jest.mocked(createSchedule);
const mockedListRecovery = jest.mocked(listMuscleRecovery);

// Chuỗi kỳ vọng chép nguyên từ spec fe-workout §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const PUSH_NAME = 'Push – Ngực/Vai/Tay sau';
const DATE_LABEL = 'Ngày tập (dd/mm/yyyy)';
const INVALID_DATE = 'Ngày tập phải có dạng dd/mm/yyyy';
const WARNING_TITLE = 'Nhóm cơ chưa hồi phục';
const WARNING_MESSAGE = 'Ngực chưa hồi phục, dự kiến hồi phục lúc 2026-11-28T13:00:00Z';
const WAIT = { timeout: 5000 };

const SCHEDULED: ScheduledWorkout = {
  id: 'sc-new',
  scheduled_date: '2026-11-28',
  title: null,
  notes: null,
  status: 'planned',
  plan_day: PUSH_REF,
  recovery_warning_ack_at: null,
  workout_session_id: null,
  is_completed: false,
  created_at: '2026-11-26T02:00:00Z',
};

const RECOVERY_WARNING = apiError(422, 'validation_error', 'Dữ liệu gửi lên không hợp lệ', [
  { field: 'acknowledge_recovery_warning', code: 'muscle_not_recovered', message: WARNING_MESSAGE },
]);

const READY_MUSCLES = page([
  recoveryItem({
    muscle_group_id: 2,
    muscle_code: 'lats',
    muscle_name: 'Lưng xô',
    recovery_status: 'ready',
    recovery_pct: 100,
    remaining_hours: 0,
  }),
  recoveryItem({
    muscle_group_id: 14,
    muscle_code: 'quads',
    muscle_name: 'Đùi trước',
    recovery_status: 'ready',
    recovery_pct: 100,
    remaining_hours: 0,
  }),
]);

function renderSchedule() {
  return renderWithClient(<ScheduleWorkoutScreen />);
}

function dateInput() {
  return screen.getByLabelText(DATE_LABEL);
}

async function submitDate(text: string) {
  await fireEvent.changeText(dateInput(), text);
  await fireEvent.press(screen.getByRole('button', { name: 'Xếp lịch' }));
}

beforeEach(() => {
  jest.clearAllMocks();
  fakeDateOnly(NOW);
  resetWorkoutState();
  mockedGetMe.mockResolvedValue(DEMO_ME);
  mockedParams.mockReturnValue({ plan_day_id: 'day-push', day_name: PUSH_NAME });
  // `mockReset` xoá cả hàng đợi `…Once` còn thừa của test trước (`clearAllMocks` không xoá).
  mockedCreateSchedule.mockReset().mockResolvedValue(SCHEDULED);
  mockedListRecovery.mockResolvedValue(READY_MUSCLES);
});

afterEach(async () => {
  await cleanupClients();
  jest.useRealTimers();
});

describe('Xếp lịch: hiển thị và gửi (spec §2.2 "Xếp lịch")', () => {
  it('FEWO-14 hiện tiêu đề, tên buổi và ô ngày điền sẵn hôm nay "26/11/2026"', async () => {
    await renderSchedule();

    expect(screen.getByText('Xếp lịch tập')).toBeTruthy();
    expect(screen.getByText(PUSH_NAME)).toBeTruthy();
    expect(dateInput().props.value).toBe('26/11/2026');
    expect(screen.getByRole('button', { name: 'Xếp lịch' })).toBeTruthy();
    expect(mockedCreateSchedule).not.toHaveBeenCalled();
  });

  it('FEWO-14 (a) ngày "28/11/2026": gửi đúng 1 lần không có key acknowledge, invalidate lịch rồi quay lại', async () => {
    const { client } = await renderSchedule();
    const invalidate = jest.spyOn(client, 'invalidateQueries');

    await submitDate('28/11/2026');

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(1);
    const body = mockedCreateSchedule.mock.calls[0]?.[0];
    expect(body).toEqual({ scheduled_date: '2026-11-28', plan_day_id: 'day-push' });
    expect(body).not.toHaveProperty('acknowledge_recovery_warning');
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['scheduled-workouts'] });
    expect(mockedListRecovery).not.toHaveBeenCalled();
  });

  it('FEWO-14 (a) bấm "Xếp lịch" 2 lần khi còn chờ chỉ gửi 1 lần', async () => {
    const pending = deferred<ScheduledWorkout>();
    mockedCreateSchedule.mockReturnValue(pending.promise);
    await renderSchedule();

    await submitDate('28/11/2026');
    await fireEvent.press(screen.getByRole('button', { name: 'Xếp lịch' }));
    pending.resolve(SCHEDULED);

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(1);
  });

  it('FEWO-14 (b) ngày không có thật "31/11/2026" và sai dạng "abc": báo lỗi dưới ô, không gọi API', async () => {
    await renderSchedule();

    await submitDate('31/11/2026');
    expect(within(screen.getByTestId(`field-${DATE_LABEL}`)).getByText(INVALID_DATE)).toBeTruthy();

    await submitDate('abc');
    expect(within(screen.getByTestId(`field-${DATE_LABEL}`)).getByText(INVALID_DATE)).toBeTruthy();

    expect(mockedCreateSchedule).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('FEWO-14 (e) bấm "Quay lại" gọi router.back()', async () => {
    await renderSchedule();

    await fireEvent.press(screen.getByRole('button', { name: 'Quay lại' }));

    expect(router.back).toHaveBeenCalledTimes(1);
    expect(mockedCreateSchedule).not.toHaveBeenCalled();
  });
});

describe('Xếp lịch: lỗi từ server (spec §2.4)', () => {
  it('FEWO-14 (c) 422 có field scheduled_date: thông điệp nằm dưới ô ngày, không quay lại', async () => {
    mockedCreateSchedule.mockRejectedValue(
      apiError(422, 'validation_error', 'Dữ liệu gửi lên không hợp lệ', [
        { field: 'scheduled_date', message: 'Ngày tập không được trước hôm nay', code: 'value_error' },
      ]),
    );
    await renderSchedule();

    await submitDate('20/11/2026');

    const field = await screen.findByTestId(`field-${DATE_LABEL}`);
    await waitFor(() => expect(within(field).getByText('Ngày tập không được trước hôm nay')).toBeTruthy(), WAIT);
    expect(screen.queryByText('Dữ liệu gửi lên không hợp lệ')).toBeNull();
    expect(screen.queryByText(WARNING_TITLE)).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('FEWO-14 (d) 403 permission_denied: "Bạn không có quyền thực hiện thao tác này", không quay lại', async () => {
    mockedCreateSchedule.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderSchedule();

    await submitDate('28/11/2026');

    expect(await screen.findByText('Bạn không có quyền thực hiện thao tác này', {}, WAIT)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('FEWO-14 (d) lỗi mạng: "Không kết nối được máy chủ", không quay lại; bấm lại vẫn gửi được', async () => {
    mockedCreateSchedule.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(SCHEDULED);
    await renderSchedule();

    await submitDate('28/11/2026');

    expect(await screen.findByText('Không kết nối được máy chủ', {}, WAIT)).toBeTruthy();
    expect(router.back).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByRole('button', { name: 'Xếp lịch' }));
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(2);
  });
});

describe('Xếp lịch: cảnh báo nhóm cơ chưa hồi phục (spec §2.2 "Cảnh báo phục hồi")', () => {
  async function submitAndSeeWarning() {
    await renderSchedule();
    expect(mockedListRecovery).not.toHaveBeenCalled();
    await submitDate('27/11/2026');
    await screen.findByText(WARNING_TITLE, {}, WAIT);
  }

  beforeEach(() => {
    mockedCreateSchedule.mockRejectedValueOnce(RECOVERY_WARNING).mockResolvedValueOnce(SCHEDULED);
  });

  it('FEWO-15 hiện khung cảnh báo, thông điệp nhóm cơ và nhóm đang sẵn sàng; không hiện thông điệp chung', async () => {
    await submitAndSeeWarning();

    expect(screen.getByText(WARNING_MESSAGE)).toBeTruthy();
    expect(await screen.findByText('Nhóm cơ đang sẵn sàng: Lưng xô, Đùi trước', {}, WAIT)).toBeTruthy();
    expect(mockedListRecovery).toHaveBeenCalledWith({ recovery_status: 'ready', limit: 100 });
    expect(screen.queryByText('Dữ liệu gửi lên không hợp lệ')).toBeNull();
    expect(router.back).not.toHaveBeenCalled();
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(1);
    expect(mockedCreateSchedule).toHaveBeenLastCalledWith({ scheduled_date: '2026-11-27', plan_day_id: 'day-push' });
  });

  it('FEWO-15 (a) "Vẫn xếp lịch" gửi lại cùng ngày kèm acknowledge_recovery_warning rồi quay lại', async () => {
    await submitAndSeeWarning();

    await fireEvent.press(screen.getByRole('button', { name: 'Vẫn xếp lịch' }));

    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1), WAIT);
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(2);
    expect(mockedCreateSchedule.mock.calls[1]?.[0]).toEqual({
      scheduled_date: '2026-11-27',
      plan_day_id: 'day-push',
      acknowledge_recovery_warning: true,
    });
  });

  it('FEWO-15 (b) "Chọn ngày khác" ẩn khung, không gửi lại', async () => {
    await submitAndSeeWarning();

    await fireEvent.press(screen.getByRole('button', { name: 'Chọn ngày khác' }));

    expect(screen.queryByText(WARNING_TITLE)).toBeNull();
    expect(screen.queryByText(WARNING_MESSAGE)).toBeNull();
    expect(mockedCreateSchedule).toHaveBeenCalledTimes(1);
    expect(router.back).not.toHaveBeenCalled();
  });
});
