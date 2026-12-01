/** Unit test cho các hàm thuần parseAuditFilters, toApiParams, formatAuditTime, toChangeRows (ADAL-19). */
import { describe, expect, it } from 'vitest';
import {
  AUDIT_LOG_PAGE_LIMIT,
  formatAuditTime,
  formatChangeValue,
  isValidIsoDate,
  parseAuditFilters,
  toApiParams,
  toChangeRows,
} from '../utils';

describe('ADAL-19: parseAuditFilters và kiểm tra ngày hợp lệ', () => {
  it('ADAL-19 đọc đầy đủ bộ lọc hợp lệ từ URL và bỏ qua các tham số rỗng', () => {
    const params = new URLSearchParams(
      'actor_user_id=5eed0000-0000-4000-8000-000000000001&action=&resource_type=user&from=2026-11-01&to=2026-11-10',
    );

    expect(parseAuditFilters(params)).toEqual({
      filters: {
        actor_user_id: '5eed0000-0000-4000-8000-000000000001',
        resource_type: 'user',
        from: '2026-11-01',
        to: '2026-11-10',
      },
      isDateRangeValid: true,
    });
  });

  it('ADAL-19 chấp nhận chỉ có from, chỉ có to, rỗng hoàn toàn hoặc from === to', () => {
    expect(parseAuditFilters(new URLSearchParams('from=2026-11-01'))).toEqual({
      filters: { from: '2026-11-01' },
      isDateRangeValid: true,
    });

    expect(parseAuditFilters(new URLSearchParams('to=2026-11-30'))).toEqual({
      filters: { to: '2026-11-30' },
      isDateRangeValid: true,
    });

    expect(parseAuditFilters(new URLSearchParams('action=&from=   &to='))).toEqual({
      filters: {},
      isDateRangeValid: true,
    });

    expect(parseAuditFilters(new URLSearchParams('from=2026-11-15&to=2026-11-15'))).toEqual({
      filters: { from: '2026-11-15', to: '2026-11-15' },
      isDateRangeValid: true,
    });
  });

  it('ADAL-19 báo khoảng ngày không hợp lệ khi ngày không có thật, sai định dạng hoặc from > to', () => {
    expect(parseAuditFilters(new URLSearchParams('from=2026-02-30'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(parseAuditFilters(new URLSearchParams('from=2026-13-01'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(parseAuditFilters(new URLSearchParams('to=not-a-date'))).toEqual({
      filters: {},
      isDateRangeValid: false,
    });

    expect(
      parseAuditFilters(new URLSearchParams('action=user.lock&from=2026-11-10&to=2026-11-01')),
    ).toEqual({
      filters: { action: 'user.lock' },
      isDateRangeValid: false,
    });

    expect(isValidIsoDate('2024-02-29')).toBe(true);
    expect(isValidIsoDate('2026-02-29')).toBe(false);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
  });
});

describe('ADAL-19: toApiParams dựng query API theo UTC+07:00 nửa mở [from, to)', () => {
  it('ADAL-19 xử lý chỉ from, chỉ to cuối tháng, cuối năm, năm nhuận và không gửi sort', () => {
    const onlyFrom = toApiParams({ from: '2026-11-01' }, null);
    expect(onlyFrom).toEqual({
      limit: AUDIT_LOG_PAGE_LIMIT,
      from: '2026-11-01T00:00:00+07:00',
    });
    expect('to' in onlyFrom).toBe(false);
    expect('cursor' in onlyFrom).toBe(false);
    expect('sort' in onlyFrom).toBe(false);

    const onlyTo = toApiParams({ to: '2026-11-30' }, null);
    expect(onlyTo).toEqual({
      limit: AUDIT_LOG_PAGE_LIMIT,
      to: '2026-12-01T00:00:00+07:00',
    });
    expect('from' in onlyTo).toBe(false);

    expect(toApiParams({ to: '2026-12-31' }, null)).toEqual({
      limit: AUDIT_LOG_PAGE_LIMIT,
      to: '2027-01-01T00:00:00+07:00',
    });

    expect(toApiParams({ to: '2024-02-28' }, null)).toEqual({
      limit: AUDIT_LOG_PAGE_LIMIT,
      to: '2024-02-29T00:00:00+07:00',
    });

    expect(toApiParams({ to: '2026-02-28' }, null)).toEqual({
      limit: AUDIT_LOG_PAGE_LIMIT,
      to: '2026-03-01T00:00:00+07:00',
    });
  });

  it('ADAL-19 ghép đủ bộ lọc, cursor và bỏ key rỗng/không hợp lệ', () => {
    expect(
      toApiParams(
        {
          actor_user_id: '5eed0000-0000-4000-8000-000000000001',
          action: 'user.lock',
          resource_type: 'user',
          from: '2026-11-01',
          to: '2026-11-10',
        },
        'cursor_page_2',
      ),
    ).toEqual({
      limit: 20,
      cursor: 'cursor_page_2',
      actor_user_id: '5eed0000-0000-4000-8000-000000000001',
      action: 'user.lock',
      resource_type: 'user',
      from: '2026-11-01T00:00:00+07:00',
      to: '2026-11-11T00:00:00+07:00',
    });

    expect(
      toApiParams(
        {
          actor_user_id: '   ',
          action: '',
          resource_type: undefined,
          from: '2026-02-30',
          to: '',
        },
        null,
      ),
    ).toEqual({
      limit: 20,
    });
  });
});

describe('ADAL-19: formatAuditTime định dạng thời gian cố định UTC+07:00', () => {
  it('ADAL-19 đổi ISO UTC sang DD/MM/YYYY HH:mm theo UTC+07:00, kể cả qua ngày mới', () => {
    expect(formatAuditTime('2026-11-30T17:30:00Z')).toBe('01/12/2026 00:30');
    expect(formatAuditTime('2026-11-30T08:30:00Z')).toBe('30/11/2026 15:30');
    expect(formatAuditTime('2026-11-30T08:30:00.123456+00:00')).toBe('30/11/2026 15:30');
    expect(formatAuditTime('2026-12-31T20:15:00Z')).toBe('01/01/2027 03:15');
  });

  it('ADAL-19 trả nguyên chuỗi đầu vào khi chuỗi thời gian hỏng hoặc ngày không có thật', () => {
    expect(formatAuditTime('not-a-date')).toBe('not-a-date');
    expect(formatAuditTime('')).toBe('');
    expect(formatAuditTime('2026-02-30T10:00:00Z')).toBe('2026-02-30T10:00:00Z');
    expect(formatAuditTime('2026-11-30T25:99:00Z')).toBe('2026-11-30T25:99:00Z');
  });
});

describe('ADAL-19: toChangeRows và formatChangeValue', () => {
  it('ADAL-19 tách before/after thành dòng theo thứ tự before trước rồi khoá mới của after', () => {
    expect(
      toChangeRows({
        before: { a: 1 },
        after: { a: 2, b: true },
      }),
    ).toEqual([
      { field: 'a', before: 1, after: 2 },
      { field: 'b', before: undefined, after: true },
    ]);

    expect(
      toChangeRows({
        before: { z: 'old', a: 1 },
        after: { a: 2, m: 'new' },
      }),
    ).toEqual([
      { field: 'z', before: 'old', after: undefined },
      { field: 'a', before: 1, after: 2 },
      { field: 'm', before: undefined, after: 'new' },
    ]);
  });

  it('ADAL-19 xử lý changes rỗng, chỉ có before/after, hoặc không có cấu trúc before/after', () => {
    expect(toChangeRows({})).toEqual([]);
    expect(toChangeRows({ before: {}, after: {} })).toEqual([]);

    expect(toChangeRows({ foo: 1 })).toEqual([{ field: 'foo', before: undefined, after: 1 }]);

    expect(toChangeRows({ after: { title: 'Squat' } })).toEqual([
      { field: 'title', before: undefined, after: 'Squat' },
    ]);

    expect(toChangeRows({ before: null, after: { status: 'published' } })).toEqual([
      { field: 'status', before: undefined, after: 'published' },
    ]);

    expect(toChangeRows({ before: ['not-an-object'], after: 'plain' })).toEqual([
      { field: 'before', before: undefined, after: ['not-an-object'] },
      { field: 'after', before: undefined, after: 'plain' },
    ]);
  });

  it('ADAL-19 formatChangeValue giữ nguyên chuỗi, hiện "—" khi thiếu và JSON cho kiểu khác', () => {
    expect(formatChangeValue(undefined)).toBe('—');
    expect(formatChangeValue('active')).toBe('active');
    expect(formatChangeValue('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(formatChangeValue(1)).toBe('1');
    expect(formatChangeValue(true)).toBe('true');
    expect(formatChangeValue(null)).toBe('null');
    expect(formatChangeValue(['user', 'content_editor'])).toBe(
      JSON.stringify(['user', 'content_editor'], null, 2),
    );
    expect(formatChangeValue({ nested: 1 })).toBe(JSON.stringify({ nested: 1 }, null, 2));
  });
});
