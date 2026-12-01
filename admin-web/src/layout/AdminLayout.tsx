/** Bố cục quản trị chung: skip-link, sidebar lọc quyền, header và focus h1 khi đổi route. File core. */
import { Layout, theme } from 'antd';
import { useEffect, useState, type CSSProperties } from 'react';
import { Outlet, useLocation } from 'react-router';
import type { FeatureDef } from '@/app/features';
import { useMe } from '@/features/auth/hooks';
import type { MeResponse } from '@/types/auth';
import { HeaderBar } from './HeaderBar';
import { SiderMenu } from './SiderMenu';

const CONTENT_MAX_WIDTH = 1440;

export type AdminLayoutProps = {
  featureList: readonly FeatureDef[];
  me?: MeResponse;
};

function getSkipLinkStyle(
  isFocused: boolean,
  token: ReturnType<typeof theme.useToken>['token'],
): CSSProperties {
  if (isFocused) {
    return {
      position: 'fixed',
      top: token.marginXS,
      left: token.marginXS,
      zIndex: token.zIndexPopupBase,
      padding: `${token.paddingXS}px ${token.paddingSM}px`,
      backgroundColor: token.colorBgElevated,
      color: token.colorText,
      border: `2px solid ${token.colorPrimary}`,
      borderRadius: token.borderRadius,
    };
  }
  return {
    position: 'absolute',
    width: 1,
    height: 1,
    padding: 0,
    margin: -1,
    overflow: 'hidden',
    clipPath: 'inset(50%)',
    whiteSpace: 'nowrap',
    border: 0,
  };
}

export function AdminLayout({ featureList, me: meProp }: AdminLayoutProps) {
  const { token } = theme.useToken();
  const location = useLocation();
  const { data: meFromQuery } = useMe({ enabled: !meProp });
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isSkipLinkFocused, setIsSkipLinkFocused] = useState(false);

  const currentUser = meProp ?? meFromQuery;

  // Khi đổi route, chuyển focus vào h1 đầu tiên trong <main> để hỗ trợ bàn phím và trình đọc màn hình (§10.1).
  useEffect(() => {
    const heading = document.querySelector<HTMLElement>('#main-content h1');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) {
      heading.setAttribute('tabindex', '-1');
    }
    heading.focus();
  }, [location.pathname]);

  if (!currentUser) {
    return null;
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <a
        href="#main-content"
        style={getSkipLinkStyle(isSkipLinkFocused, token)}
        onFocus={() => setIsSkipLinkFocused(true)}
        onBlur={() => setIsSkipLinkFocused(false)}
      >
        Bỏ qua đến nội dung chính
      </a>

      <SiderMenu
        featureList={featureList}
        permissions={currentUser.permissions}
        isCollapsed={isCollapsed}
      />

      <Layout style={{ minWidth: 0 }}>
        <HeaderBar
          me={currentUser}
          isCollapsed={isCollapsed}
          onToggleCollapse={() => setIsCollapsed((prev) => !prev)}
        />

        <Layout.Content
          id="main-content"
          tabIndex={-1}
          style={{ padding: token.paddingLG, minWidth: 0 }}
        >
          <div style={{ maxWidth: CONTENT_MAX_WIDTH, margin: '0 auto' }}>
            <Outlet />
          </div>
        </Layout.Content>
      </Layout>
    </Layout>
  );
}
