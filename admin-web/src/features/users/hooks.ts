/** Hooks TanStack Query cho quản trị người dùng. */
import { useQuery } from '@tanstack/react-query';
import type { Page } from '@/types/api';
import { listUsers } from './api';
import type { UserAdminOut, UserListQuery } from './types';

export const USERS_QUERY_KEY = ['users'] as const;
export const USER_LIST_QUERY_KEY = ['users', 'list'] as const;

export function useUserList(query: UserListQuery) {
  return useQuery<Page<UserAdminOut>>({
    queryKey: [...USER_LIST_QUERY_KEY, query],
    queryFn: () => listUsers(query),
  });
}
