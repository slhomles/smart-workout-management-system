/** Trang 404 Không tìm thấy trang (docs/features/admin-core.md §2.1, ADMC-12). */
import { Button, Result } from 'antd';
import { useNavigate } from 'react-router';
import { PageHeader } from '@/components/common/PageHeader';

export function NotFoundPage() {
  const navigate = useNavigate();

  return (
    <div>
      <PageHeader title="Không tìm thấy trang" />
      <Result
        status="404"
        subTitle="Trang bạn tìm không tồn tại hoặc đã bị di chuyển."
        extra={
          <Button type="primary" onClick={() => navigate('/')}>
            Về trang chủ
          </Button>
        }
      />
    </div>
  );
}
