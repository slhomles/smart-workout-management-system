/** Trang 403 Không có quyền truy cập (docs/features/admin-core.md §2.1, ADMC-12). */
import { Button, Result } from 'antd';
import { useNavigate } from 'react-router';
import { PageHeader } from '@/components/common/PageHeader';

export function ForbiddenPage() {
  const navigate = useNavigate();

  return (
    <div>
      <PageHeader title="Không có quyền truy cập" />
      <Result
        status="403"
        subTitle="Bạn không có quyền thực hiện thao tác này"
        extra={
          <Button type="primary" onClick={() => navigate('/')}>
            Về trang chủ
          </Button>
        }
      />
    </div>
  );
}
