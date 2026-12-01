/** Khối Vai trò trên trang chi tiết: 3 Checkbox, quyền role:assign, xác nhận và xử lý lỗi 409/422. */
import { Alert, Card, Checkbox, Flex, message, theme, Typography } from 'antd';
import { useState } from 'react';
import { ConfirmButton } from '@/components/common';
import { useMe } from '@/features/auth/hooks';
import { hasPermission } from '@/features/auth/permissions';
import { getErrorCode, getErrorDetails, getErrorMessage } from '@/services/api/errors';
import { useUpdateUserRoles } from '../hooks';
import { ROLE_LABELS } from '../labels';
import { ROLE_CODES, type RoleCode, type UserAdminOut } from '../types';

export type UserRolesCardProps = {
  user: UserAdminOut;
};

const ROLES_UPDATED_SUCCESS_MESSAGE = 'Đã cập nhật vai trò';
const LAST_ADMIN_CONFLICT_MESSAGE =
  'Không thể gỡ vai trò Quản trị viên: bạn là quản trị viên cuối cùng của hệ thống.';
const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';

function normalizeSelectedRoles(roles: readonly string[]): RoleCode[] {
  return ROLE_CODES.filter((code) => code === 'user' || roles.includes(code));
}

function toggleRoleSelection(
  current: readonly RoleCode[],
  role: RoleCode,
  isChecked: boolean,
): RoleCode[] {
  if (role === 'user') {
    return normalizeSelectedRoles(current);
  }
  const nextSet = new Set<RoleCode>(current);
  if (isChecked) {
    nextSet.add(role);
  } else {
    nextSet.delete(role);
  }
  return ROLE_CODES.filter((code) => code === 'user' || nextSet.has(code));
}

function buildConfirmDescription(email: string, roles: readonly RoleCode[]): string {
  const roleLabels = roles.map((role) => ROLE_LABELS[role]).join(', ');
  return `Cập nhật vai trò của ${email} thành: ${roleLabels}? Quyền của người này thay đổi ngay.`;
}

function resolveRoleUpdateErrorMessage(err: unknown): string {
  const code = getErrorCode(err);
  if (code === 'conflict') {
    return LAST_ADMIN_CONFLICT_MESSAGE;
  }
  if (code === 'permission_denied') {
    return PERMISSION_DENIED_MESSAGE;
  }
  if (code === 'validation_error') {
    const detailMessages = getErrorDetails(err)
      .map((detail) => detail.message.trim())
      .filter((msg) => msg.length > 0);
    if (detailMessages.length > 0) {
      return detailMessages.join('; ');
    }
  }
  return getErrorMessage(err);
}

export function UserRolesCard({ user }: UserRolesCardProps) {
  const { token } = theme.useToken();
  const [messageApi, messageContextHolder] = message.useMessage();
  const { data: me } = useMe();
  const updateRolesMutation = useUpdateUserRoles(user.id);

  const canAssignRoles = hasPermission(me?.permissions ?? [], 'role:assign');
  const serverRoles = normalizeSelectedRoles(user.roles);
  const serverRolesKey = `${user.id}:${serverRoles.join(',')}`;

  const [trackedKey, setTrackedKey] = useState(serverRolesKey);
  const [selectedRoles, setSelectedRoles] = useState<RoleCode[]>(serverRoles);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (trackedKey !== serverRolesKey) {
    setTrackedKey(serverRolesKey);
    setSelectedRoles(serverRoles);
    setErrorMessage(null);
  }

  const handleToggleRole = (role: RoleCode, isChecked: boolean) => {
    if (!canAssignRoles || role === 'user') return;
    setSelectedRoles((prev) => toggleRoleSelection(prev, role, isChecked));
  };

  // Bắt lỗi tại đây để ConfirmButton đóng modal thay vì để promise reject chưa xử lý.
  const handleConfirmRoles = async () => {
    setErrorMessage(null);
    try {
      const updatedUser = await updateRolesMutation.mutateAsync(selectedRoles);
      setSelectedRoles(normalizeSelectedRoles(updatedUser.roles));
      void messageApi.success(ROLES_UPDATED_SUCCESS_MESSAGE);
    } catch (err) {
      setSelectedRoles(serverRoles);
      setErrorMessage(resolveRoleUpdateErrorMessage(err));
    }
  };

  return (
    <Card>
      {messageContextHolder}
      <Typography.Title level={2} style={{ marginTop: 0, marginBottom: token.marginMD }}>
        Vai trò
      </Typography.Title>

      {errorMessage ? (
        <Alert
          type="error"
          role="alert"
          showIcon
          title={errorMessage}
          style={{ marginBottom: token.marginMD }}
        />
      ) : null}

      <Flex vertical gap={token.marginSM}>
        {ROLE_CODES.map((role) => {
          const isAlwaysChecked = role === 'user';
          const isChecked = isAlwaysChecked || selectedRoles.includes(role);
          const isDisabled = !canAssignRoles || isAlwaysChecked || updateRolesMutation.isPending;

          return (
            <Checkbox
              key={role}
              checked={isChecked}
              disabled={isDisabled}
              onChange={(event) => handleToggleRole(role, event.target.checked)}
            >
              {ROLE_LABELS[role]}
            </Checkbox>
          );
        })}

        {canAssignRoles ? (
          <div style={{ marginTop: token.marginSM }}>
            <ConfirmButton
              label="Lưu vai trò"
              title="Xác nhận cập nhật vai trò"
              description={buildConfirmDescription(user.email, selectedRoles)}
              okText="Xác nhận"
              danger={false}
              buttonProps={{ type: 'primary' }}
              onConfirm={handleConfirmRoles}
            />
          </div>
        ) : null}
      </Flex>
    </Card>
  );
}
