/**
 * Danh sách thiết bị `GET /equipment` cho bộ lọc tab Khám phá (spec fe-exercise-wiki §2.2 ý 4, §2.3 "Hook").
 * `isEnabled` = có `equipment:read`: thiếu quyền thì không gọi API (spec §2.2 "Quyền", §6 ý 3).
 */
import { useQuery } from '@tanstack/react-query';

import { listEquipment } from '@/services/exercise-wiki';

export const EQUIPMENT_QUERY_KEY = ['equipment'] as const;

// Lấy một trang tối đa (`limit` 1–100, Claude_api_respone.md §5) để hiện đủ ô lọc thiết bị.
const EQUIPMENT_FILTER_LIMIT = 100;

export function useEquipmentList(isEnabled: boolean) {
  return useQuery({
    queryKey: EQUIPMENT_QUERY_KEY,
    queryFn: () => listEquipment({ limit: EQUIPMENT_FILTER_LIMIT }),
    enabled: isEnabled,
  });
}

export type EquipmentListQuery = ReturnType<typeof useEquipmentList>;
