/** Phần đầu trang chuẩn: đúng một h1 (tabIndex=-1 để chuyển focus khi đổi route), breadcrumb và vùng extra. */
import { Breadcrumb, Flex, Space, theme, Typography } from 'antd';
import type { ReactNode } from 'react';
import { Link } from 'react-router';

export type BreadcrumbItem = {
  title: ReactNode;
  path?: string;
};

export type PageHeaderProps = {
  title: string;
  breadcrumbs?: BreadcrumbItem[];
  extra?: ReactNode;
};

export function PageHeader({ title, breadcrumbs, extra }: PageHeaderProps) {
  const { token } = theme.useToken();
  const breadcrumbItems = breadcrumbs?.map((item) => ({
    title: item.path ? <Link to={item.path}>{item.title}</Link> : item.title,
  }));

  return (
    <div style={{ marginBottom: token.marginLG }}>
      {breadcrumbItems && breadcrumbItems.length > 0 ? (
        <Breadcrumb items={breadcrumbItems} style={{ marginBottom: token.marginXS }} />
      ) : null}
      <Flex justify="space-between" align="center" wrap="wrap" gap={token.marginSM}>
        <Typography.Title level={1} tabIndex={-1} style={{ margin: 0 }}>
          {title}
        </Typography.Title>
        {extra ? <Space>{extra}</Space> : null}
      </Flex>
    </div>
  );
}
