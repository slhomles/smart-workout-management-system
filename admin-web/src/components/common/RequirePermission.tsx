/** Component kiểm quyền dựa trên me.permissions của GET /auth/me (admin-web-standards.md §4). */
import type { ReactNode } from 'react';
import { useMe } from '@/features/auth/hooks';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { hasPermission } from '@/features/auth/permissions';

export type RequirePermissionProps = {
  permission?: string;
  anyOf?: string[];
  fallback?: ReactNode;
  children: ReactNode;
};

export function hasRequiredPermission(
  permissions: readonly string[],
  permission?: string,
  anyOf?: readonly string[],
): boolean {
  if (permission && !hasPermission(permissions, permission)) {
    return false;
  }
  if (anyOf && anyOf.length > 0) {
    return anyOf.some((required) => hasPermission(permissions, required));
  }
  return true;
}

export function RequirePermission({
  permission,
  anyOf,
  fallback,
  children,
}: RequirePermissionProps) {
  const { data: me, isLoading } = useMe();

  if (!me && isLoading) {
    return null;
  }

  const permissions = me?.permissions ?? [];
  if (hasRequiredPermission(permissions, permission, anyOf)) {
    return <>{children}</>;
  }

  if (fallback !== undefined) {
    return <>{fallback}</>;
  }

  return <ForbiddenPage />;
}
