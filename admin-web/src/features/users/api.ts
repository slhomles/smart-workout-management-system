/** Hàm gọi API quản trị người dùng qua Axios client chung. */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import type { UserAdminOut, UserListQuery } from './types';

export async function listUsers(params: UserListQuery): Promise<Page<UserAdminOut>> {
  const res = await api.get<Page<UserAdminOut>>('/users', { params });
  return res.data;
}
