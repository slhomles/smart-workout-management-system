/** Unit test cho các hàm thuần của feature giám sát AI (AIM-20). */
import { describe, expect, it } from 'vitest';
import {
  AUTO_REFRESH_INTERVAL_MS,
  ERROR_PREVIEW_MAX,
  ID_PREVIEW_MAX,
  JOB_STATUSES,
  PAGE_LIMIT,
  formatAttempts,
  formatJobTime,
  isJobStatus,
  parseAiJobFilters,
  toApiParams,
  truncateText,
} from '../utils';

describe('AIM-20: hằng số và isJobStatus', () => {
  it('AIM-20 khai báo đúng hằng số và nhận diện đúng 5 trạng thái JobStatus', () => {
    expect(AUTO_REFRESH_INTERVAL_MS).toBe(30_000);
    expect(ERROR_PREVIEW_MAX).toBe(60);
    expect(PAGE_LIMIT).toBe(20);
    expect(ID_PREVIEW_MAX).toBe(8);
    expect(JOB_STATUSES).toEqual(['queued', 'processing', 'completed', 'failed', 'cancelled']);

    for (const status of JOB_STATUSES) {
      expect(isJobStatus(status)).toBe(true);
    }
    expect(isJobStatus('done')).toBe(false);
    expect(isJobStatus('')).toBe(false);
    expect(isJobStatus('FAILED')).toBe(false);
    expect(isJobStatus(null)).toBe(false);
    expect(isJobStatus(undefined)).toBe(false);
  });
});

describe('AIM-20: parseAiJobFilters', () => {
  it('AIM-20 đọc tham số rỗng, chỉ from, chỉ to, from == to và status hợp lệ', () => {
    expect(parseAiJobFilters(new URLSearchParams(''))).toEqual({
      filters: {},
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('from=2026-11-01'))).toEqual({
      filters: { from: '2026-11-01' },
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('to=2026-11-30'))).toEqual({
      filters: { to: '2026-11-30' },
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('from=2026-11-15&to=2026-11-15'))).toEqual({
      filters: { from: '2026-11-15', to: '2026-11-15' },
      isDateRangeValid: true,
    });

    expect(
      parseAiJobFilters(new URLSearchParams('status=failed&from=2026-11-01&to=2026-11-10')),
    ).toEqual({
      filters: { status: 'failed', from: '2026-11-01', to: '2026-11-10' },
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('from=2024-02-29&to=2024-02-29'))).toEqual({
      filters: { from: '2024-02-29', to: '2024-02-29' },
      isDateRangeValid: true,
    });
  });

  it('AIM-20 bỏ status lạ, status rỗng và tham số không dùng như set_id', () => {
    expect(parseAiJobFilters(new URLSearchParams('status=done'))).toEqual({
      filters: {},
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('status='))).toEqual({
      filters: {},
      isDateRangeValid: true,
    });

    expect(parseAiJobFilters(new URLSearchParams('status=   &from=  &to='))).toEqual({
      filters: {},
      isDateRangeValid: true,
    });

    const withSetId = parseAiJobFilters(new URLSearchParams('status=queued&set_id=42'));
    expect(withSetId).toEqual({
      filters: { status: 'queued' },
      isDateRangeValid: true,
    });
    expect('set_id' in withSetId.filters).toBe(false);
  });

  it('AIM-20 báo khoảng ngày không hợp lệ khi ngày không có thật, sai định dạng hoặc from > to', () => {
    expect(parseAiJobFilters(new URLSearchParams('from=2026-02-30'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(parseAiJobFilters(new URLSearchParams('from=2026-13-01'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(parseAiJobFilters(new URLSearchParams('from=2026-02-29'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(parseAiJobFilters(new URLSearchParams('to=not-a-date'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(
      parseAiJobFilters(new URLSearchParams('status=failed&from=2026-11-10&to=2026-11-01')),
    ).toEqual({
      filters: { status: 'failed' },
      isDateRangeValid: false,
    });
  });
});

describe('AIM-20: toApiParams', () => {
  it('AIM-20 trả scope=all và limit=20 khi rỗng, xử lý chỉ from và chỉ to theo khoảng nửa mở UTC+07:00', () => {
    const empty = toApiParams({});
    expect(empty).toEqual({ scope: 'all', limit: 20 });
    expect(Object.keys(empty)).toEqual(['scope', 'limit']);
    expect('set_id' in empty).toBe(false);
    expect('sort' in empty).toBe(false);

    const onlyFrom = toApiParams({ from: '2026-11-01' });
    expect(onlyFrom).toEqual({
      scope: 'all',
      limit: 20,
      created_from: '2026-11-01T00:00:00+07:00',
    });
    expect('created_to' in onlyFrom).toBe(false);
    expect('set_id' in onlyFrom).toBe(false);

    const onlyTo = toApiParams({ to: '2026-11-30' });
    expect(onlyTo).toEqual({
      scope: 'all',
      limit: 20,
      created_to: '2026-12-01T00:00:00+07:00',
    });
    expect('created_from' in onlyTo).toBe(false);

    expect(toApiParams({ from: '2026-11-15', to: '2026-11-15' })).toEqual({
      scope: 'all',
      limit: 20,
      created_from: '2026-11-15T00:00:00+07:00',
      created_to: '2026-11-16T00:00:00+07:00',
    });

    expect(toApiParams({ to: '2026-12-31' })).toEqual({
      scope: 'all',
      limit: 20,
      created_to: '2027-01-01T00:00:00+07:00',
    });

    expect(toApiParams({ to: '2024-02-28' })).toEqual({
      scope: 'all',
      limit: 20,
      created_to: '2024-02-29T00:00:00+07:00',
    });
  });

  it('AIM-20 gắn status, cursor hợp lệ và bỏ cursor rỗng/null, ngày sai hoặc không bao giờ gửi set_id', () => {
    const withCursor = toApiParams(
      { status: 'failed', from: '2026-11-01', to: '2026-11-10' },
      'c2',
    );
    expect(withCursor).toEqual({
      scope: 'all',
      limit: 20,
      cursor: 'c2',
      status: 'failed',
      created_from: '2026-11-01T00:00:00+07:00',
      created_to: '2026-11-11T00:00:00+07:00',
    });
    expect('set_id' in withCursor).toBe(false);

    expect(toApiParams({ status: 'processing' }, null)).toEqual({
      scope: 'all',
      limit: 20,
      status: 'processing',
    });
    expect(toApiParams({}, '')).toEqual({ scope: 'all', limit: 20 });
    expect(toApiParams({}, '   ')).toEqual({ scope: 'all', limit: 20 });

    const withInvalidDates = toApiParams({ from: '2026-02-30', to: '2026-13-01' }, null);
    expect(withInvalidDates).toEqual({ scope: 'all', limit: 20 });
    expect('created_from' in withInvalidDates).toBe(false);
    expect('created_to' in withInvalidDates).toBe(false);
  });
});

describe('AIM-20: truncateText, formatAttempts và formatJobTime', () => {
  it('AIM-20 truncateText giữ nguyên khi dài <= max và cắt kèm dấu ba chấm khi dài hơn', () => {
    expect(truncateText('abc', 60)).toBe('abc');
    expect(truncateText('E'.repeat(60), 60)).toBe('E'.repeat(60));
    expect(truncateText('E'.repeat(61), 60)).toBe(`${'E'.repeat(60)}…`);
    expect(truncateText('', 60)).toBe('');
    expect(truncateText('8f0c2a4e-6b1d-4c3a-9e57-2d4b6f8a1c03', ID_PREVIEW_MAX)).toBe('8f0c2a4e…');
  });

  it('AIM-20 formatAttempts trả dạng a/t', () => {
    expect(formatAttempts(3, 4)).toBe('3/4');
    expect(formatAttempts(0, 3)).toBe('0/3');
  });

  it('AIM-20 formatJobTime đổi ISO UTC sang UTC+07:00, trả — khi null và giữ nguyên khi hỏng', () => {
    expect(formatJobTime('2026-11-30T17:30:00Z')).toBe('01/12/2026 00:30');
    expect(formatJobTime('2026-11-30T08:00:00Z')).toBe('30/11/2026 15:00');
    expect(formatJobTime('2026-11-30T08:00:42.123456+00:00')).toBe('30/11/2026 15:00');
    expect(formatJobTime('2026-12-31T20:15:00Z')).toBe('01/01/2027 03:15');
    expect(formatJobTime(null)).toBe('—');
    expect(formatJobTime('hong')).toBe('hong');
    expect(formatJobTime('')).toBe('');
    expect(formatJobTime('2026-02-30T10:00:00Z')).toBe('2026-02-30T10:00:00Z');
    expect(formatJobTime('2026-11-30T25:99:00Z')).toBe('2026-11-30T25:99:00Z');
  });
});
