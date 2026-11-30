// Kiểu dữ liệu quản lý người dùng khớp schema backend (docs/features/admin-users.md §2.1, backend/app/schemas/user.py).

export const USER_STATUSES = [
  'pending_verification',
  'active',
  'locked',
  'disabled',
] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

// Thứ tự cố định dùng cho body PUT /users/{id}/roles (docs/features/admin-users.md §6 ý 4).
export const ROLE_CODES = ['user', 'content_editor', 'admin'] as const;
export type RoleCode = (typeof ROLE_CODES)[number];

export type UnitSystem = 'metric' | 'imperial';

export interface UserAdminOut {
  id: string;
  email: string;
  status: UserStatus;
  email_verified_at: string | null;
  locked_until: string | null;
  display_name: string | null;
  full_name: string | null;
  locale: string | null;
  timezone: string | null;
  unit_system: UnitSystem | null;
  roles: string[];
  created_at: string;
}

export interface Pagination {
  next_cursor: string | null;
  has_more: boolean;
}

export interface Page<T> {
  data: T[];
  pagination: Pagination;
}

export interface UserListQuery {
  limit: number;
  status?: UserStatus;
  cursor?: string;
}

export function isRoleCode(value: unknown): value is RoleCode {
  return typeof value === 'string' && (ROLE_CODES as readonly string[]).includes(value);
}
