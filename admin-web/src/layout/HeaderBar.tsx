/** Thanh đầu trang quản trị: thu gọn sidebar, tên/vai trò, đổi sáng-tối và nút Đăng xuất tách khỏi nav. File core. */
import {
  LogoutOutlined,
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  MoonOutlined,
  SunOutlined,
} from '@ant-design/icons';
import { Button, Flex, Layout, Space, Typography, theme } from 'antd';
import { useThemeMode } from '@/app/ThemeModeProvider';
import { useLogout } from '@/features/auth/hooks';
import type { MeResponse } from '@/types/auth';
import { getRoleLabel } from './menu-utils';

export type HeaderBarProps = {
  me: MeResponse;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
};

export function HeaderBar({ me, isCollapsed, onToggleCollapse }: HeaderBarProps) {
  const { token } = theme.useToken();
  const { mode, toggleMode } = useThemeMode();
  const logoutMutation = useLogout();

  const isDarkMode = mode === 'dark';
  const displayName = me.display_name || me.email;
  const roleLabel = getRoleLabel(me.roles);

  return (
    <Layout.Header
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingInline: token.paddingMD,
        background: token.colorBgContainer,
        borderBottom: `1px solid ${token.colorBorderSecondary}`,
      }}
    >
      <Button
        type="text"
        icon={
          isCollapsed ? (
            <MenuUnfoldOutlined aria-hidden="true" />
          ) : (
            <MenuFoldOutlined aria-hidden="true" />
          )
        }
        aria-label={isCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
        aria-expanded={!isCollapsed}
        onClick={onToggleCollapse}
      />

      <Space size={token.marginMD} align="center">
        <Flex vertical align="end" style={{ lineHeight: 1.25 }}>
          <Typography.Text strong>{displayName}</Typography.Text>
          {roleLabel ? (
            <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM }}>
              {roleLabel}
            </Typography.Text>
          ) : null}
        </Flex>

        <Button
          type="text"
          icon={isDarkMode ? <SunOutlined aria-hidden="true" /> : <MoonOutlined aria-hidden="true" />}
          aria-label={isDarkMode ? 'Chuyển sang chế độ sáng' : 'Chuyển sang chế độ tối'}
          aria-pressed={isDarkMode}
          onClick={toggleMode}
        />

        <Button
          icon={<LogoutOutlined aria-hidden="true" />}
          loading={logoutMutation.isPending}
          disabled={logoutMutation.isPending}
          onClick={() => logoutMutation.mutate()}
        >
          Đăng xuất
        </Button>
      </Space>
    </Layout.Header>
  );
}
