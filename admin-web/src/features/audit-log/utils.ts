/** Các hàm thuần xử lý bộ lọc URL, query API, thời gian UTC+07:00 và diff changes cho nhật ký. */
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type {
  AuditChangeRow,
  AuditLogFilters,
  AuditLogListParams,
  ParsedAuditFilters,
} from './types';

dayjs.extend(utc);

export const AUDIT_LOG_PAGE_LIMIT = 20;

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VN_UTC_OFFSET_MINUTES = 7 * 60;
const VN_OFFSET_SUFFIX = '+07:00';
const EMPTY_CHANGE_VALUE = '—';

type ParsedDateRange = {
  from?: string;
  to?: string;
  isValid: boolean;
};

function normalizeNonEmpty(value: string | null | undefined): string | undefined {
  if (value == null) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function parseStrictUtcDateMs(value: string): number | null {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcMs = Date.UTC(year, month - 1, day);
  const date = new Date(utcMs);

  // Kiểm tra lại theo UTC để loại ngày không tồn tại trên lịch như 2026-02-30 hay 2026-13-01.
  const isSameCalendarDay =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;

  return isSameCalendarDay ? utcMs : null;
}

function formatUtcIsoDate(utcMs: number): string {
  const date = new Date(utcMs);
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getNextCalendarDate(isoDate: string): string | null {
  const utcMs = parseStrictUtcDateMs(isoDate);
  if (utcMs === null) return null;
  return formatUtcIsoDate(utcMs + MS_PER_DAY);
}

function parseSingleDateMs(raw: string | undefined): number | null | undefined {
  if (raw === undefined) return undefined;
  return parseStrictUtcDateMs(raw);
}

function parseDateRange(
  rawFrom: string | undefined,
  rawTo: string | undefined,
): ParsedDateRange {
  const fromMs = parseSingleDateMs(rawFrom);
  const toMs = parseSingleDateMs(rawTo);
  if (fromMs === null || toMs === null) {
    return { isValid: false };
  }
  if (fromMs !== undefined && toMs !== undefined && fromMs > toMs) {
    return { isValid: false };
  }
  return { from: rawFrom, to: rawTo, isValid: true };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidTimeParts(hours: number, minutes: number, seconds: number): boolean {
  return hours <= 23 && minutes <= 59 && seconds <= 59;
}

function readOwnValue(obj: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

function applyDateParams(params: AuditLogListParams, filters: AuditLogFilters): void {
  const fromDate = normalizeNonEmpty(filters.from);
  if (fromDate && isValidIsoDate(fromDate)) {
    params.from = `${fromDate}T00:00:00${VN_OFFSET_SUFFIX}`;
  }
  // Backend dùng khoảng nửa mở [from, to) nên ngày `to` trên URL phải cộng thêm 1 ngày lịch.
  const toDate = normalizeNonEmpty(filters.to);
  const nextToDate = toDate ? getNextCalendarDate(toDate) : null;
  if (nextToDate) {
    params.to = `${nextToDate}T00:00:00${VN_OFFSET_SUFFIX}`;
  }
}

export function isValidIsoDate(value: string): boolean {
  return parseStrictUtcDateMs(value) !== null;
}

export function parseAuditFilters(searchParams: URLSearchParams): ParsedAuditFilters {
  const filters: AuditLogFilters = {};
  const actorUserId = normalizeNonEmpty(searchParams.get('actor_user_id'));
  const action = normalizeNonEmpty(searchParams.get('action'));
  const resourceType = normalizeNonEmpty(searchParams.get('resource_type'));

  if (actorUserId) filters.actor_user_id = actorUserId;
  if (action) filters.action = action;
  if (resourceType) filters.resource_type = resourceType;

  const range = parseDateRange(
    normalizeNonEmpty(searchParams.get('from')),
    normalizeNonEmpty(searchParams.get('to')),
  );
  if (!range.isValid) {
    return { filters, isDateRangeValid: false };
  }
  if (range.from) filters.from = range.from;
  if (range.to) filters.to = range.to;

  return { filters, isDateRangeValid: true };
}

export function toApiParams(
  filters: AuditLogFilters,
  cursor: string | null = null,
): AuditLogListParams {
  const params: AuditLogListParams = { limit: AUDIT_LOG_PAGE_LIMIT };
  const normalizedCursor = normalizeNonEmpty(cursor);
  const actorUserId = normalizeNonEmpty(filters.actor_user_id);
  const action = normalizeNonEmpty(filters.action);
  const resourceType = normalizeNonEmpty(filters.resource_type);

  if (normalizedCursor) params.cursor = normalizedCursor;
  if (actorUserId) params.actor_user_id = actorUserId;
  if (action) params.action = action;
  if (resourceType) params.resource_type = resourceType;
  applyDateParams(params, filters);

  return params;
}

export function formatAuditTime(iso: string): string {
  const trimmed = iso.trim();
  const match = ISO_DATETIME_REGEX.exec(trimmed);
  if (!match) return iso;

  const datePart = `${match[1]}-${match[2]}-${match[3]}`;
  const isValidParts =
    parseStrictUtcDateMs(datePart) !== null &&
    isValidTimeParts(Number(match[4]), Number(match[5]), Number(match[6] ?? '0'));
  if (!isValidParts) return iso;

  const parsed = dayjs.utc(trimmed);
  if (!parsed.isValid()) return iso;
  return parsed.utcOffset(VN_UTC_OFFSET_MINUTES).format('DD/MM/YYYY HH:mm');
}

export function toChangeRows(changes: Record<string, unknown>): AuditChangeRow[] {
  const beforeObj = isPlainObject(changes.before) ? changes.before : null;
  const afterObj = isPlainObject(changes.after) ? changes.after : null;
  if (beforeObj === null && afterObj === null) {
    return Object.entries(changes).map(([field, value]) => ({
      field,
      before: undefined,
      after: value,
    }));
  }

  const beforeMap = beforeObj ?? {};
  const afterMap = afterObj ?? {};
  const keys = new Set([...Object.keys(beforeMap), ...Object.keys(afterMap)]);
  return Array.from(keys, (field) => ({
    field,
    before: readOwnValue(beforeMap, field),
    after: readOwnValue(afterMap, field),
  }));
}

export function formatChangeValue(value: unknown): string {
  if (value === undefined) return EMPTY_CHANGE_VALUE;
  if (typeof value === 'string') return value;
  return JSON.stringify(value, null, 2) ?? EMPTY_CHANGE_VALUE;
}

export const AUDIT_FILTER_KEYS = [
  'actor_user_id',
  'action',
  'resource_type',
  'from',
  'to',
] as const;

export type AuditFilterPatch = Partial<Record<keyof AuditLogFilters, string | undefined>>;

export function buildFilterSearchParams(
  current: URLSearchParams,
  patch: AuditFilterPatch,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of AUDIT_FILTER_KEYS) {
    if (!Object.hasOwn(patch, key)) continue;
    const normalized = normalizeNonEmpty(patch[key]);
    if (normalized) {
      next.set(key, normalized);
    } else {
      next.delete(key);
    }
  }
  return next;
}

export function clearFilterSearchParams(current: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of AUDIT_FILTER_KEYS) {
    next.delete(key);
  }
  return next;
}
