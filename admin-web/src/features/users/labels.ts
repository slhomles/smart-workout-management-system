// Nhãn tiếng Việt cho trạng thái tài khoản và vai trò (docs/features/admin-users.md §5 ADMU-22).
import type { RoleCode, UserStatus } from './types';

export const USER_STATUS_LABELS: Readonly<Record<UserStatus, string>> = {
  pending_verification: 'Chờ xác thực email',
  active: 'Đang hoạt động',
  locked: 'Đã khoá',
  disabled: 'Đã vô hiệu',
};

export const ROLE_LABELS: Readonly<Record<RoleCode, string>> = {
  user: 'Người dùng',
  content_editor: 'Biên tập viên',
  admin: 'Quản trị viên',
};

export function getUserStatusLabel(status: string): string {
  if (Object.hasOwn(USER_STATUS_LABELS, status)) {
    return USER_STATUS_LABELS[status as UserStatus];
  }
  return status;
}

export function getRoleLabel(role: string): string {
  if (Object.hasOwn(ROLE_LABELS, role)) {
    return ROLE_LABELS[role as RoleCode];
  }
  return role;
}
