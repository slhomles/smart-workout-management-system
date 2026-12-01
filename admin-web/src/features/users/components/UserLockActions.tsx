/** Thao tác khoá/mở khoá tài khoản trong vùng extra của PageHeader trên trang chi tiết. */
import { message, Typography } from 'antd';
import { ConfirmButton } from '@/components/common';
import { useMe } from '@/features/auth/hooks';
import { hasPermission } from '@/features/auth/permissions';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { useLockUser, useUnlockUser } from '../hooks';
import type { UserAdminOut } from '../types';

export type UserLockActionsProps = {
  user: UserAdminOut;
  onErrorChange: (errorMessage: string | null) => void;
};

type LockActionKind = 'lock' | 'unlock';
type LockActionMode = LockActionKind | 'self_notice' | 'none';

const LOCK_SUCCESS_MESSAGE = 'Đã khoá tài khoản';
const UNLOCK_SUCCESS_MESSAGE = 'Đã mở khoá tài khoản';
const SELF_LOCK_NOTICE = 'Bạn không thể tự khoá tài khoản của mình';
const LOCK_CONFLICT_MESSAGE =
  'Không thể khoá tài khoản này: chỉ khoá được tài khoản đang hoạt động, và bạn không thể tự khoá chính mình.';
const UNLOCK_CONFLICT_MESSAGE =
  'Không thể mở khoá tài khoản này: tài khoản đang bị vô hiệu hoặc chưa xác thực email.';
const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';

function buildLockConfirmDescription(email: string): string {
  return `Khoá tài khoản ${email}? Người này bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi được mở khoá.`;
}

function buildUnlockConfirmDescription(email: string): string {
  return `Mở khoá tài khoản ${email}? Người này đăng nhập lại được ngay.`;
}

const ACTION_CONFIG: Record<
  LockActionKind,
  {
    label: string;
    title: string;
    successMessage: string;
    buildDescription: (email: string) => string;
  }
> = {
  lock: {
    label: 'Khoá tài khoản',
    title: 'Xác nhận khoá tài khoản',
    successMessage: LOCK_SUCCESS_MESSAGE,
    buildDescription: buildLockConfirmDescription,
  },
  unlock: {
    label: 'Mở khoá',
    title: 'Xác nhận mở khoá tài khoản',
    successMessage: UNLOCK_SUCCESS_MESSAGE,
    buildDescription: buildUnlockConfirmDescription,
  },
};

function resolveLockActionMode(
  canLockUser: boolean,
  status: UserAdminOut['status'],
  isSelf: boolean,
): LockActionMode {
  if (!canLockUser) return 'none';
  if (status === 'active') return isSelf ? 'self_notice' : 'lock';
  if (status === 'locked') return 'unlock';
  return 'none';
}

function resolveLockActionErrorMessage(err: unknown, action: LockActionKind): string {
  const code = getErrorCode(err);
  if (code === 'conflict') {
    return action === 'lock' ? LOCK_CONFLICT_MESSAGE : UNLOCK_CONFLICT_MESSAGE;
  }
  if (code === 'permission_denied') {
    return PERMISSION_DENIED_MESSAGE;
  }
  return getErrorMessage(err);
}

export function UserLockActions({ user, onErrorChange }: UserLockActionsProps) {
  const [messageApi, messageContextHolder] = message.useMessage();
  const { data: me } = useMe();
  const lockMutation = useLockUser(user.id);
  const unlockMutation = useUnlockUser(user.id);

  const canLockUser = hasPermission(me?.permissions ?? [], 'user:lock');
  const actionMode = resolveLockActionMode(canLockUser, user.status, me?.id === user.id);

  if (actionMode === 'none') {
    return <>{messageContextHolder}</>;
  }

  if (actionMode === 'self_notice') {
    return (
      <>
        {messageContextHolder}
        <Typography.Text type="secondary">{SELF_LOCK_NOTICE}</Typography.Text>
      </>
    );
  }

  const config = ACTION_CONFIG[actionMode];
  const mutation = actionMode === 'lock' ? lockMutation : unlockMutation;

  // Bắt lỗi tại đây để ConfirmButton đóng modal sạch và không tạo unhandled rejection.
  const handleConfirm = async () => {
    onErrorChange(null);
    try {
      await mutation.mutateAsync();
      void messageApi.success(config.successMessage);
    } catch (err) {
      onErrorChange(resolveLockActionErrorMessage(err, actionMode));
    }
  };

  return (
    <>
      {messageContextHolder}
      <ConfirmButton
        key={actionMode}
        label={config.label}
        title={config.title}
        description={config.buildDescription(user.email)}
        okText="Xác nhận"
        danger
        onConfirm={handleConfirm}
      />
    </>
  );
}
