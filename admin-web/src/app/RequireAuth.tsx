/** Guard bảo vệ route cần đăng nhập (hydration qua client.ts) và guard chuyển hướng khi đã đăng nhập mở /login. */
import { useQueryClient } from '@tanstack/react-query';
import { Flex, Spin, Typography, theme } from 'antd';
import { useEffect, type ReactNode } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { ErrorState } from '@/components/common/ErrorState';
import { ME_QUERY_KEY, hasActiveSession, useMe } from '@/features/auth/hooks';
import { hasAnyAdminPermission } from '@/features/auth/permissions';
import { getErrorCode } from '@/services/api/errors';
import { clearSession } from '@/services/api/session';
import type { MeResponse } from '@/types/auth';

const AUTH_REDIRECT_ERROR_CODES: ReadonlySet<string> = new Set([
  'token_expired',
  'token_invalid',
  'token_reused',
  'account_disabled',
  'unauthorized',
]);

type AuthGuardStatus = 'redirect' | 'invalidate' | 'loading' | 'error' | 'allow';

type AuthQuerySnapshot = {
  isSessionActive: boolean;
  me: MeResponse | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
};

function FullPageSessionLoading() {
  const { token } = theme.useToken();
  return (
    <Flex
      vertical
      align="center"
      justify="center"
      gap={token.marginSM}
      style={{ minHeight: '100vh', background: token.colorBgLayout }}
    >
      <Spin size="large" />
      <Typography.Text type="secondary">Đang xác thực phiên đăng nhập...</Typography.Text>
    </Flex>
  );
}

function isAuthFailure(error: unknown, isSessionActive: boolean): boolean {
  if (!isSessionActive) return true;
  const code = getErrorCode(error);
  return code !== null && AUTH_REDIRECT_ERROR_CODES.has(code);
}

function resolveAuthGuardStatus(snapshot: AuthQuerySnapshot): AuthGuardStatus {
  if (!snapshot.isSessionActive) return 'redirect';
  if (snapshot.isError) {
    return isAuthFailure(snapshot.error, snapshot.isSessionActive) ? 'invalidate' : 'error';
  }
  if (snapshot.isLoading || !snapshot.me) return 'loading';
  if (!hasAnyAdminPermission(snapshot.me.permissions)) return 'invalidate';
  return 'allow';
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const isSessionActive = hasActiveSession();
  const { data: me, isLoading, isError, error, refetch } = useMe({ enabled: isSessionActive });

  const status = resolveAuthGuardStatus({ isSessionActive, me, isLoading, isError, error });

  useEffect(() => {
    if (status !== 'invalidate') return;
    clearSession();
    queryClient.removeQueries({ queryKey: ME_QUERY_KEY });
    void navigate('/login', { replace: true });
  }, [status, queryClient, navigate]);

  if (status === 'redirect') return <Navigate to="/login" replace />;
  if (status === 'invalidate') return null;
  if (status === 'loading') return <FullPageSessionLoading />;
  if (status === 'error') {
    return (
      <Flex align="center" justify="center" style={{ minHeight: '100vh' }}>
        <ErrorState error={error} onRetry={() => void refetch()} />
      </Flex>
    );
  }
  return <>{children}</>;
}

export function GuestOnlyRoute({ children }: { children: ReactNode }) {
  const isSessionActive = hasActiveSession();
  const { data: me, isLoading } = useMe({ enabled: isSessionActive });

  if (isSessionActive && isLoading) {
    return <FullPageSessionLoading />;
  }
  if (isSessionActive && me && hasAnyAdminPermission(me.permissions)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}
