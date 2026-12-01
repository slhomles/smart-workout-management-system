/** Điều hướng trang chủ /: tới mục menu đầu tiên có quyền, hoặc hiện trạng thái trống khi features rỗng. */
import { Empty } from 'antd';
import { Navigate } from 'react-router';
import { PageHeader } from '@/components/common/PageHeader';
import { useMe } from '@/features/auth/hooks';
import { getFirstAllowedPath } from '@/layout/menu-utils';
import type { FeatureDef } from './features';

export type HomeRedirectProps = {
  featureList: readonly FeatureDef[];
};

export function HomeRedirect({ featureList }: HomeRedirectProps) {
  const { data: me } = useMe();
  const firstPath = getFirstAllowedPath(featureList, me?.permissions ?? []);

  if (firstPath) {
    return <Navigate to={firstPath} replace />;
  }

  return (
    <div>
      <PageHeader title="Bảng điều khiển quản trị" />
      <Empty description="Chưa có phân hệ nào được kích hoạt." />
    </div>
  );
}
