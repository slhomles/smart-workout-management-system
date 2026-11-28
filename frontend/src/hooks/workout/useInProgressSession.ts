/** Buổi tập đang dở `GET /workout-sessions?status=in_progress` (spec fe-workout §2.2 "Trang chủ" ý 1, §2.3). */
import { useQuery } from '@tanstack/react-query';

import { listSessions } from '@/services/workout';

/** Nằm dưới tiền tố `['workout-sessions']`: bắt đầu hay kết thúc buổi invalidate tiền tố đó là thẻ tự cập nhật. */
export const IN_PROGRESS_SESSION_QUERY_KEY = ['workout-sessions', 'in-progress'] as const;

export function useInProgressSession() {
  return useQuery({
    queryKey: IN_PROGRESS_SESSION_QUERY_KEY,
    // Server chỉ cho một buổi `in_progress` mỗi người (409 `session_already_in_progress`), nên lấy 1 là đủ.
    queryFn: () => listSessions({ status: 'in_progress', limit: 1 }),
  });
}
