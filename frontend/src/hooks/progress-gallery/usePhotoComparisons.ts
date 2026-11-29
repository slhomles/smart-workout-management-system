/**
 * Cặp so sánh đã lưu `GET /photo-comparisons`, phân trang cursor bằng `useInfiniteQuery`
 * (spec fe-progress-gallery §2.3 "Hook"; Claude_api_respone.md §5; frontend-standards §3).
 * Chỉ gọi API khi `me.permissions` có PERM (spec §2.2 "Quyền", §6 ý 11).
 */
import { useInfiniteQuery } from '@tanstack/react-query';

import { useMe } from '@/hooks/auth/useMe';
import { buildComparisonListParams, hasGalleryPermission } from '@/screens/progress-gallery/gallery-utils';
import { listPhotoComparisons } from '@/services/progress-gallery';
import type { Page } from '@/types/page';
import type { PhotoComparison } from '@/types/progress-gallery';

/** Cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo; `null` coi như hết trang. */
function nextComparisonCursor(page: Page<PhotoComparison>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

export function usePhotoComparisons() {
  const { data: me } = useMe();
  return useInfiniteQuery({
    // Lưu cặp mới xong, màn So sánh invalidate đúng key này (spec §2.2 "So sánh").
    queryKey: ['photo-comparisons'],
    queryFn: ({ pageParam }) => listPhotoComparisons(buildComparisonListParams(pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextComparisonCursor,
    enabled: hasGalleryPermission(me),
  });
}

export type PhotoComparisonsQuery = ReturnType<typeof usePhotoComparisons>;
