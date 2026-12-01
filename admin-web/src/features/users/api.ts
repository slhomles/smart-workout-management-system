/** Hàm gọi API quản trị người dùng qua Axios client chung. */
import { api } from '@/services/api/client';
import type { Page } from '@/types/api';
import type { RoleCode, UserAdminOut, UserListQuery } from './types';

export async function listUsers(params: UserListQuery): Promise<Page<UserAdminOut>> {
  const res = await api.get<Page<UserAdminOut>>('/users', { params });
  return res.data;
}

export async function getUser(userId: string): Promise<UserAdminOut> {
  const res = await api.get<UserAdminOut>(`/users/${userId}`);
  return res.data;
}

export async function updateUserRoles(
  userId: string,
  roles: RoleCode[],
): Promise<UserAdminOut> {
  const res = await api.put<UserAdminOut>(`/users/${userId}/roles`, { roles });
  return res.data;
}

export async function lockUser(userId: string): Promise<UserAdminOut> {
  const res = await api.post<UserAdminOut>(`/users/${userId}/lock`);
  return res.data;
}

export async function unlockUser(userId: string): Promise<UserAdminOut> {
  const res = await api.post<UserAdminOut>(`/users/${userId}/unlock`);
  return res.data;
}
