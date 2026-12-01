/** Unit test cho các hàm thuần, API client và hooks của dashboard (ADMD-01, ADMD-02). */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import dayjs from 'dayjs';
import { HttpResponse } from 'msw';
import type { ReactNode } from 'react';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { server } from '@/test';
import { fetchSystemSummary } from '../api';
import { SYSTEM_SUMMARY_QUERY_KEY, usePrefersReducedMotion, useSystemSummary } from '../hooks';
import {
  MAX_DATE_RANGE_DAYS,
  REDUCED_MOTION_QUERY,
  buildAiUsageChartSummary,
  buildWorkoutChartSummary,
  formatLocalDateTime,
  formatUtcFullDate,
  formatUtcShortDate,
  formatVnNumber,
  formatVolumeKg,
  getPrefersReducedMotion,
  getTotalAiUsage,
  hasAiData,
  hasWorkoutData,
  isValidIsoDate,
  parseDateRangeParams,
  toAiUsageChartData,
  toWorkoutChartData,
} from '../utils';
import {
  createEmptySystemSummaryFixture,
  createSystemSummaryFixture,
  createSystemSummaryHandler,
} from './handlers';

function createQueryWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return createElement(QueryClientProvider, { client: queryClient }, children);
  };
}

describe('ADMD-01: parseDateRangeParams & kiểm tra khoảng ngày', () => {
  it('ADMD-01 chấp nhận khi cả from và to đều rỗng để dùng mặc định backend', () => {
    expect(parseDateRangeParams(null, null)).toEqual({
      isValid: true,
      params: {},
      dayCount: null,
      error: null,
    });
    expect(parseDateRangeParams('', '   ')).toEqual({
      isValid: true,
      params: {},
      dayCount: null,
      error: null,
    });
    expect(parseDateRangeParams(undefined, undefined)).toEqual({
      isValid: true,
      params: {},
      dayCount: null,
      error: null,
    });
  });

  it('ADMD-01 chấp nhận khoảng 1 ngày (from === to) và đúng biên 90 ngày tính cả hai đầu', () => {
    const oneDay = parseDateRangeParams('2026-03-01', '2026-03-01');
    expect(oneDay).toEqual({
      isValid: true,
      params: { from: '2026-03-01', to: '2026-03-01' },
      dayCount: 1,
      error: null,
    });

    const ninetyDays = parseDateRangeParams('2026-01-01', '2026-03-31');
    expect(ninetyDays).toEqual({
      isValid: true,
      params: { from: '2026-01-01', to: '2026-03-31' },
      dayCount: MAX_DATE_RANGE_DAYS,
      error: null,
    });
  });

  it('ADMD-01 từ chối khoảng 91 ngày và trả lỗi chứa "90 ngày"', () => {
    const result = parseDateRangeParams('2026-01-01', '2026-04-01');
    expect(result.isValid).toBe(false);
    expect(result.dayCount).toBeNull();
    expect(result.error).toContain('90 ngày');
  });

  it('ADMD-01 từ chối khi from > to và báo rõ lỗi thứ tự ngày', () => {
    const result = parseDateRangeParams('2026-03-10', '2026-03-01');
    expect(result.isValid).toBe(false);
    expect(result.dayCount).toBeNull();
    expect(result.error).toMatch(/nhỏ hơn hoặc bằng/i);
  });

  it('ADMD-01 từ chối ngày sai định dạng hoặc không tồn tại trên lịch', () => {
    const invalidMonth = parseDateRangeParams('2026-13-01', '2026-13-10');
    expect(invalidMonth.isValid).toBe(false);
    expect(invalidMonth.error).toMatch(/định dạng|không hợp lệ/i);

    const invalidCalendarDay = parseDateRangeParams('2026-02-01', '2026-02-30');
    expect(invalidCalendarDay.isValid).toBe(false);
    expect(invalidCalendarDay.error).toMatch(/định dạng|không hợp lệ/i);

    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
  });

  it('ADMD-01 xử lý tất định khi chỉ truyền một đầu hợp lệ hoặc sai định dạng', () => {
    expect(parseDateRangeParams('2026-03-01', null)).toEqual({
      isValid: true,
      params: { from: '2026-03-01' },
      dayCount: null,
      error: null,
    });
    expect(parseDateRangeParams('', '2026-03-15')).toEqual({
      isValid: true,
      params: { to: '2026-03-15' },
      dayCount: null,
      error: null,
    });

    const badSingleFrom = parseDateRangeParams('2026-13-01', '');
    expect(badSingleFrom.isValid).toBe(false);
    expect(badSingleFrom.error).toMatch(/định dạng|không hợp lệ/i);

    const badSingleTo = parseDateRangeParams(null, 'not-a-date');
    expect(badSingleTo.isValid).toBe(false);
    expect(badSingleTo.error).toMatch(/định dạng|không hợp lệ/i);
  });
});

describe('ADMD-02: định dạng số/ngày, biến đổi biểu đồ và tóm tắt', () => {
  it('ADMD-02 định dạng số, khối lượng kg, ngày UTC và thời điểm ISO theo chuẩn Việt Nam', () => {
    expect(formatVnNumber(1234)).toBe('1.234');
    expect(formatVnNumber(1400.5)).toBe('1.400,5');
    expect(formatVnNumber(1400.0)).toBe('1.400');
    expect(formatVolumeKg(1400.5)).toBe('1.400,5 kg');

    expect(formatUtcShortDate('2026-03-05')).toBe('05/03');
    expect(formatUtcFullDate('2026-03-05')).toBe('05/03/2026');

    const isoUtc = '2026-11-30T08:00:00Z';
    const expectedLocal = dayjs(isoUtc).format('DD/MM/YYYY HH:mm');
    expect(formatLocalDateTime(isoUtc)).toBe(expectedLocal);
    expect(formatLocalDateTime(isoUtc)).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  });

  it('ADMD-02 tính tổng lượt dùng AI và chuyển đổi mảng daily giữ đủ ngày và đúng trường số', () => {
    const fixture = createSystemSummaryFixture();

    expect(getTotalAiUsage(fixture.ai_usage)).toBe(18);

    const workoutPoints = toWorkoutChartData(fixture.daily);
    expect(workoutPoints).toHaveLength(3);
    expect(workoutPoints[0]).toEqual({
      date: '2026-03-01',
      dateLabel: '01/03',
      fullDateLabel: '01/03/2026',
      completed_sessions: 10,
      total_volume_kg: 3200.5,
    });

    const aiPoints = toAiUsageChartData(fixture.daily);
    expect(aiPoints).toHaveLength(3);
    expect(aiPoints[1]).toEqual({
      date: '2026-03-02',
      dateLabel: '02/03',
      fullDateLabel: '02/03/2026',
      pose_analyses: 2,
      equipment_scans: 3,
      video_jobs: 2,
    });
  });

  it('ADMD-02 kiểm tra hasWorkoutData và hasAiData đúng với cả dữ liệu thật, toàn 0 và mảng rỗng', () => {
    const filled = createSystemSummaryFixture();
    const empty = createEmptySystemSummaryFixture();

    expect(hasWorkoutData(filled.daily)).toBe(true);
    expect(hasAiData(filled.daily)).toBe(true);

    expect(hasWorkoutData(empty.daily)).toBe(false);
    expect(hasAiData(empty.daily)).toBe(false);

    expect(hasWorkoutData([])).toBe(false);
    expect(hasAiData([])).toBe(false);
  });

  it('ADMD-02 sinh chuỗi tóm tắt biểu đồ buổi tập và lượt dùng AI cho trình đọc màn hình', () => {
    const fixture = createSystemSummaryFixture();

    const workoutSummary = buildWorkoutChartSummary(fixture);
    expect(workoutSummary).toContain('01/03/2026');
    expect(workoutSummary).toContain('03/03/2026');
    expect(workoutSummary).toContain('42');
    expect(workoutSummary).toContain('12.500,5 kg');
    expect(workoutSummary).toContain('14');

    const aiSummary = buildAiUsageChartSummary(fixture);
    expect(aiSummary).toContain('01/03/2026');
    expect(aiSummary).toContain('03/03/2026');
    expect(aiSummary).toContain('18');
    expect(aiSummary).toContain('8');
    expect(aiSummary).toContain('6');
    expect(aiSummary).toContain('4');
  });
});

describe('API client, hooks & reduced-motion helper của dashboard', () => {
  it('fetchSystemSummary không gửi from/to khi params rỗng và truyền đúng khi có giá trị', async () => {
    const seenUrls: string[] = [];
    server.use(
      createSystemSummaryHandler(({ request }) => {
        seenUrls.push(request.url);
        return HttpResponse.json(createSystemSummaryFixture());
      }),
    );

    const defaultRes = await fetchSystemSummary();
    expect(defaultRes.users.total).toBe(15);
    expect(new URL(seenUrls[0]).search).toBe('');

    await fetchSystemSummary({ from: '2026-10-01', to: '2026-10-15' });
    const filteredParams = new URL(seenUrls[1]).searchParams;
    expect(filteredParams.get('from')).toBe('2026-10-01');
    expect(filteredParams.get('to')).toBe('2026-10-15');
  });

  it('useSystemSummary tải dữ liệu qua React Query và tôn trọng cờ enabled', async () => {
    const spy = vi.fn();
    server.use(
      createSystemSummaryHandler(() => {
        spy();
        return HttpResponse.json(createSystemSummaryFixture());
      }),
    );

    expect(SYSTEM_SUMMARY_QUERY_KEY).toEqual(['dashboard', 'system-summary']);

    const disabledHook = renderHook(
      () => useSystemSummary({ from: '2026-03-01', to: '2026-03-03' }, { enabled: false }),
      { wrapper: createQueryWrapper() },
    );
    expect(disabledHook.result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();

    const enabledHook = renderHook(() => useSystemSummary({}), {
      wrapper: createQueryWrapper(),
    });
    await waitFor(() => {
      expect(enabledHook.result.current.isSuccess).toBe(true);
    });
    expect(enabledHook.result.current.data?.workouts.completed_sessions_total).toBe(42);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('getPrefersReducedMotion và usePrefersReducedMotion phản ánh đúng matchMedia', () => {
    const originalMatchMedia = window.matchMedia;
    try {
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query === REDUCED_MOTION_QUERY,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));

      expect(getPrefersReducedMotion()).toBe(true);
      const { result } = renderHook(() => usePrefersReducedMotion());
      expect(result.current).toBe(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
