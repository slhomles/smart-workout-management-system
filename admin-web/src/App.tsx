// Khung tối thiểu. Module `admin-core` thay bằng provider (QueryClient, ConfigProvider, router), layout và đăng nhập
// theo admin-web-standards.md §2, §4, §5. File core.
import { ConfigProvider, Typography } from 'antd';
import viVN from 'antd/locale/vi_VN';

export default function App() {
  return (
    <ConfigProvider locale={viVN}>
      <main>
        <Typography.Title level={1}>Smart Workout · Quản trị</Typography.Title>
      </main>
    </ConfigProvider>
  );
}
