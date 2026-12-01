// Kiểm tra và dựng query string cho danh sách người dùng (docs/features/admin-users.md §5 ADMU-22, §6 ý 8).
import { USER_STATUSES, type UserListQuery, type UserStatus } from './types';

export const USER_LIST_LIMIT = 20;

export interface UserListQueryInput {
  status?: string | null;
  cursor?: string | null;
}

export function isUserStatus(value: unknown): value is UserStatus {
  return typeof value === 'string' && (USER_STATUSES as readonly string[]).includes(value);
}

export function parseStatusParam(value: string | null | undefined): UserStatus | undefined {
  if (!value) {
    return undefined;
  }
  return isUserStatus(value) ? value : undefined;
}

export function buildUserListQuery(input: UserListQueryInput): UserListQuery {
  const query: UserListQuery = { limit: USER_LIST_LIMIT };
  const status = parseStatusParam(input.status);
  if (status !== undefined) {
    query.status = status;
  }
  if (typeof input.cursor === 'string' && input.cursor.length > 0) {
    query.cursor = input.cursor;
  }
  return query;
}
