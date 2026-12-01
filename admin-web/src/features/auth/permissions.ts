/** Danh sách quyền quản trị và hàm kiểm quyền theo admin-web-standards.md §4.1. */

export const ADMIN_PERMISSIONS = [
  'system_report:read',
  'user:read',
  'exercise:update',
  'equipment:manage',
  'muscle_group:manage',
  'plan_template:manage',
  'ai_job:read',
  'audit_log:read',
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];

const ADMIN_PERMISSION_SET: ReadonlySet<string> = new Set(ADMIN_PERMISSIONS);

export function hasPermission(permissions: readonly string[], permission: string): boolean {
  return permissions.includes(permission);
}

export function hasAnyAdminPermission(permissions: readonly string[]): boolean {
  return permissions.some((permission) => ADMIN_PERMISSION_SET.has(permission));
}
