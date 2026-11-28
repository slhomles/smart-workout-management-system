/**
 * Cây nhóm cơ `GET /muscle-groups` cho bộ lọc tab Khám phá (spec fe-exercise-wiki §2.2 ý 3, §2.3 "Hook").
 * `isEnabled` = có `muscle_group:read`: thiếu quyền thì không gọi API (spec §2.2 "Quyền", §6 ý 3).
 * Hook không tự gọi `useMe` vì mỗi observer mới của `/auth/me` sẽ tải lại `me` khi dữ liệu đã cũ.
 */
import { useQuery } from '@tanstack/react-query';

import { listMuscleGroups } from '@/services/exercise-wiki';

export const MUSCLE_GROUPS_QUERY_KEY = ['muscle-groups'] as const;

export function useMuscleGroups(isEnabled: boolean) {
  return useQuery({ queryKey: MUSCLE_GROUPS_QUERY_KEY, queryFn: listMuscleGroups, enabled: isEnabled });
}

export type MuscleGroupsQuery = ReturnType<typeof useMuscleGroups>;
