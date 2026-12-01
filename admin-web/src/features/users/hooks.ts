/** Hooks TanStack Query cho quản trị người dùng. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getErrorCode } from '@/services/api/errors';
import type { Page } from '@/types/api';
import { getUser, listUsers, lockUser, unlockUser, updateUserRoles } from './api';
import type { RoleCode, UserAdminOut, UserListQuery } from './types';

export const USERS_QUERY_KEY = ['users'] as const;
export const USER_LIST_QUERY_KEY = ['users', 'list'] as const;
export const USER_DETAIL_QUERY_KEY = (userId: string) => ['users', 'detail', userId] as const;

export function useUserList(query: UserListQuery) {
  return useQuery<Page<UserAdminOut>>({
    queryKey: [...USER_LIST_QUERY_KEY, query],
    queryFn: () => listUsers(query),
  });
}

export function useUser(userId: string | undefined) {
  const normalizedId = userId ?? '';
  return useQuery<UserAdminOut>({
    queryKey: USER_DETAIL_QUERY_KEY(normalizedId),
    queryFn: () => getUser(normalizedId),
    enabled: normalizedId.length > 0,
  });
}

export function useUpdateUserRoles(userId: string) {
  const queryClient = useQueryClient();

  return useMutation<UserAdminOut, unknown, RoleCode[]>({
    mutationFn: (roles) => updateUserRoles(userId, roles),
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(USER_DETAIL_QUERY_KEY(userId), updatedUser);
      void queryClient.invalidateQueries({ queryKey: USER_LIST_QUERY_KEY });
    },
  });
}

export function useLockUser(userId: string) {
  const queryClient = useQueryClient();

  return useMutation<UserAdminOut, unknown, void>({
    mutationFn: () => lockUser(userId),
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(USER_DETAIL_QUERY_KEY(userId), updatedUser);
      void queryClient.invalidateQueries({ queryKey: USER_LIST_QUERY_KEY });
    },
    onError: (err) => {
      if (getErrorCode(err) === 'conflict') {
        void queryClient.invalidateQueries({ queryKey: USER_DETAIL_QUERY_KEY(userId) });
      }
    },
  });
}

export function useUnlockUser(userId: string) {
  const queryClient = useQueryClient();

  return useMutation<UserAdminOut, unknown, void>({
    mutationFn: () => unlockUser(userId),
    onSuccess: (updatedUser) => {
      queryClient.setQueryData(USER_DETAIL_QUERY_KEY(userId), updatedUser);
      void queryClient.invalidateQueries({ queryKey: USER_LIST_QUERY_KEY });
    },
    onError: (err) => {
      if (getErrorCode(err) === 'conflict') {
        void queryClient.invalidateQueries({ queryKey: USER_DETAIL_QUERY_KEY(userId) });
      }
    },
  });
}
