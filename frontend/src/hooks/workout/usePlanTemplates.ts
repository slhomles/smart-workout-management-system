/** Giáo án mẫu `GET /plan-templates` (spec fe-workout §2.2 "Trang chủ" ý 5, §2.3 "Hook"). */
import { useQuery } from '@tanstack/react-query';

import { listPlanTemplates } from '@/services/workout';

export const PLAN_TEMPLATES_QUERY_KEY = ['plan-templates'] as const;

// Trang chủ chỉ hiện một băng chuyền, không phân trang (spec §2.2 ý 5: `limit: 20`).
const TEMPLATES_PAGE_SIZE = 20;

export function usePlanTemplates() {
  return useQuery({
    queryKey: PLAN_TEMPLATES_QUERY_KEY,
    queryFn: () => listPlanTemplates({ limit: TEMPLATES_PAGE_SIZE }),
  });
}
