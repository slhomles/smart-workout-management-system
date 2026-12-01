/** Các hàm thuần và hằng số xử lý bộ lọc URL, query API và định dạng hiển thị cho giám sát AI. */
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import type {
  AdminVideoJobListParams,
  AiJobFilters,
  JobStatus,
  ParsedAiJobFilters,
} from './types';

dayjs.extend(utc);

export const AUTO_REFRESH_INTERVAL_MS = 30_000;
export const ERROR_PREVIEW_MAX = 60;
export const PAGE_LIMIT = 20;
export const ID_PREVIEW_MAX = 8;

export const JOB_STATUSES: readonly JobStatus[] = [
  'queued',
  'processing',
  'completed',
  'failed',
  'cancelled',
] as const;

const JOB_STATUS_SET: ReadonlySet<string> = new Set(JOB_STATUSES);
const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_REGEX =
  /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const VN_UTC_OFFSET_MINUTES = 7 * 60;
const VN_OFFSET_SUFFIX = '+07:00';
const EMPTY_TIME_TEXT = '—';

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

  // Đối chiếu lại theo UTC để loại các ngày không tồn tại trên lịch như 2026-02-30 hay 2026-13-01.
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

function isValidTimeParts(hours: number, minutes: number, seconds: number): boolean {
  return hours <= 23 && minutes <= 59 && seconds <= 59;
}

function applyDateParams(params: AdminVideoJobListParams, filters: AiJobFilters): void {
  const fromDate = normalizeNonEmpty(filters.from);
  if (fromDate && parseStrictUtcDateMs(fromDate) !== null) {
    params.created_from = `${fromDate}T00:00:00${VN_OFFSET_SUFFIX}`;
  }
  // Backend lọc theo khoảng nửa mở [created_from, created_to) nên ngày `to` cần cộng thêm 1 ngày lịch.
  const toDate = normalizeNonEmpty(filters.to);
  const nextToDate = toDate ? getNextCalendarDate(toDate) : null;
  if (nextToDate) {
    params.created_to = `${nextToDate}T00:00:00${VN_OFFSET_SUFFIX}`;
  }
}

export function isJobStatus(value: unknown): value is JobStatus {
  return typeof value === 'string' && JOB_STATUS_SET.has(value);
}

export function isValidIsoDate(value: string): boolean {
  return parseStrictUtcDateMs(value) !== null;
}

export const AI_JOB_FILTER_KEYS = ['status', 'from', 'to'] as const;

export function buildFilterSearchParams(
  current: URLSearchParams,
  patch: AiJobFilters,
): URLSearchParams {
  const next = new URLSearchParams(current);
  for (const key of AI_JOB_FILTER_KEYS) {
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
  for (const key of AI_JOB_FILTER_KEYS) {
    next.delete(key);
  }
  return next;
}

export function parseAiJobFilters(searchParams: URLSearchParams): ParsedAiJobFilters {
  const filters: AiJobFilters = {};
  const rawStatus = normalizeNonEmpty(searchParams.get('status'));
  if (isJobStatus(rawStatus)) {
    filters.status = rawStatus;
  }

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
  filters: AiJobFilters,
  cursor: string | null = null,
): AdminVideoJobListParams {
  const params: AdminVideoJobListParams = {
    scope: 'all',
    limit: PAGE_LIMIT,
  };
  const normalizedCursor = normalizeNonEmpty(cursor);
  if (normalizedCursor) params.cursor = normalizedCursor;
  if (isJobStatus(filters.status)) params.status = filters.status;
  applyDateParams(params, filters);

  return params;
}

export function truncateText(text: string, max: number): string {
  if (text.length <= max) return text;
  return `${text.slice(0, max)}…`;
}

export function formatAttempts(attempt_count: number, max_attempts: number): string {
  return `${attempt_count}/${max_attempts}`;
}

export function formatJobTime(iso: string | null): string {
  if (iso === null) return EMPTY_TIME_TEXT;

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
