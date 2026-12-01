/** Thanh điều hướng bên trái (sidebar) lọc theo quyền me.permissions (admin-web-standards.md §4.1, §10.4). File core. */
import { AppstoreOutlined } from '@ant-design/icons';
import { Layout, Menu, Typography, theme } from 'antd';
import { useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { FeatureDef } from '@/app/features';
import { useThemeMode } from '@/app/ThemeModeProvider';
import {
  buildSidebarMenuItems,
  findSelectedMenuKey,
  getAllowedMenuItems,
  getMenuGroupKeys,
} from './menu-utils';

const SIDER_WIDTH = 240;

export type SiderMenuProps = {
  featureList: readonly FeatureDef[];
  permissions: readonly string[];
  isCollapsed: boolean;
};

export function SiderMenu({ featureList, permissions, isCollapsed }: SiderMenuProps) {
  const { token } = theme.useToken();
  const { mode } = useThemeMode();
  const location = useLocation();
  const navigate = useNavigate();

  const allowedItems = useMemo(
    () => getAllowedMenuItems(featureList, permissions),
    [featureList, permissions],
  );
  const menuItems = useMemo(
    () => buildSidebarMenuItems(allowedItems, <AppstoreOutlined aria-hidden="true" />),
    [allowedItems],
  );
  const selectedKey = useMemo(
    () => findSelectedMenuKey(allowedItems, location.pathname),
    [allowedItems, location.pathname],
  );
  const [openKeys, setOpenKeys] = useState<string[]>(() => getMenuGroupKeys(allowedItems));

  return (
    <Layout.Sider
      collapsible
      collapsed={isCollapsed}
      trigger={null}
      width={SIDER_WIDTH}
      theme={mode}
      style={{
        borderInlineEnd: `1px solid ${token.colorBorderSecondary}`,
        background: token.colorBgContainer,
      }}
    >
      <div
        style={{
          height: token.controlHeightLG * 1.6,
          display: 'flex',
          alignItems: 'center',
          justifyContent: isCollapsed ? 'center' : 'flex-start',
          paddingInline: token.paddingMD,
          borderBottom: `1px solid ${token.colorBorderSecondary}`,
        }}
      >
        <Typography.Text strong ellipsis>
          {isCollapsed ? 'SW' : 'Smart Workout'}
        </Typography.Text>
      </div>
      <nav aria-label="Điều hướng chính">
        <Menu
          mode="inline"
          theme={mode}
          selectedKeys={selectedKey ? [selectedKey] : []}
          openKeys={isCollapsed ? undefined : openKeys}
          onOpenChange={setOpenKeys}
          items={menuItems}
          style={{ borderInlineEnd: 0 }}
          onClick={({ key }) => {
            if (key.startsWith('/')) {
              navigate(key);
            }
          }}
        />
      </nav>
    </Layout.Sider>
  );
}
