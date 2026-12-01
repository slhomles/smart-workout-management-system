/** Trang chi tiết người dùng (/users/:userId): hồ sơ, vai trò, khoá/mở khoá và xử lý 404/403/lỗi. */
import { Alert, Card, Flex, Result, Skeleton, theme } from 'antd';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { ErrorState, PageHeader } from '@/components/common';
import { ForbiddenPage } from '@/features/auth/pages/ForbiddenPage';
import { getErrorCode } from '@/services/api/errors';
import { UserLockActions } from '../components/UserLockActions';
import { UserProfileCard } from '../components/UserProfileCard';
import { UserRolesCard } from '../components/UserRolesCard';
import { useUser } from '../hooks';

function UserNotFoundState() {
  return (
    <div>
      <PageHeader
        title="Không tìm thấy người dùng"
        breadcrumbs={[
          { title: 'Người dùng', path: '/users' },
          { title: 'Không tìm thấy' },
        ]}
      />
      <Result
        status="404"
        subTitle="Tài khoản không tồn tại hoặc đã bị xoá."
        extra={<Link to="/users">Quay lại danh sách</Link>}
      />
    </div>
  );
}

function UserDetailErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  return (
    <div>
      <PageHeader
        title="Chi tiết người dùng"
        breadcrumbs={[
          { title: 'Người dùng', path: '/users' },
          { title: 'Chi tiết' },
        ]}
      />
      <ErrorState error={error} onRetry={onRetry} />
    </div>
  );
}

export function UserDetailPage() {
  const { token } = theme.useToken();
  const { userId } = useParams<{ userId: string }>();
  const { data, error, isError, isPending, refetch } = useUser(userId);
  const [trackedUserId, setTrackedUserId] = useState(userId);
  const [lockErrorMessage, setLockErrorMessage] = useState<string | null>(null);

  if (trackedUserId !== userId) {
    setTrackedUserId(userId);
    setLockErrorMessage(null);
  }

  if (!userId) {
    return <UserNotFoundState />;
  }

  if (isPending) {
    return (
      <div aria-busy="true">
        <Card>
          <Skeleton active paragraph={{ rows: 6 }} />
        </Card>
      </div>
    );
  }

  if (isError) {
    const errorCode = getErrorCode(error);
    if (errorCode === 'user_not_found') {
      return <UserNotFoundState />;
    }
    if (errorCode === 'permission_denied') {
      return <ForbiddenPage />;
    }
    return (
      <UserDetailErrorState
        error={error}
        onRetry={() => {
          void refetch();
        }}
      />
    );
  }

  if (!data) {
    return <UserNotFoundState />;
  }

  return (
    <div>
      <PageHeader
        title={data.email}
        breadcrumbs={[
          { title: 'Người dùng', path: '/users' },
          { title: data.email },
        ]}
        extra={<UserLockActions user={data} onErrorChange={setLockErrorMessage} />}
      />
      <Flex vertical gap={token.marginLG}>
        {lockErrorMessage ? (
          <Alert type="error" role="alert" showIcon title={lockErrorMessage} />
        ) : null}
        <UserProfileCard user={data} />
        <UserRolesCard user={data} />
      </Flex>
    </div>
  );
}
