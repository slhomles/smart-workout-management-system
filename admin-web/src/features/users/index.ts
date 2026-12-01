/** Định nghĩa feature Người dùng (users) cho registry admin-web (admin-web-standards.md §2, §4.1). */
import { TeamOutlined } from '@ant-design/icons';
import { createElement } from 'react';
import type { FeatureDef } from '@/app/features';
import { UserDetailPage } from './pages/UserDetailPage';
import { UserListPage } from './pages/UserListPage';

const USER_READ_PERMISSION = 'user:read';

export const usersFeature: FeatureDef = {
  key: 'users',
  permission: USER_READ_PERMISSION,
  menu: {
    key: 'users',
    label: 'Người dùng',
    path: '/users',
    icon: createElement(TeamOutlined, { 'aria-hidden': true }),
    permission: USER_READ_PERMISSION,
  },
  routes: [
    {
      path: '/users',
      element: createElement(UserListPage),
      permission: USER_READ_PERMISSION,
    },
    {
      path: '/users/:userId',
      element: createElement(UserDetailPage),
      permission: USER_READ_PERMISSION,
    },
  ],
};
