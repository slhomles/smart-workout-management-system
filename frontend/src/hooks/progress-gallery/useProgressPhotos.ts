/**
 * Ảnh tiến độ `GET /progress-photos`, phân trang cursor bằng `useInfiniteQuery`
 * (spec fe-progress-gallery §2.3 "Hook"; Claude_api_respone.md §5; frontend-standards §3).
 * Chỉ gọi API khi `me.permissions` có PERM (spec §2.2 "Quyền", §6 ý 11).
 */
import { useInfiniteQuery } from '@tanstack/react-query';

import { useMe } from '@/hooks/auth/useMe';
import { buildPhotoListParams, hasGalleryPermission } from '@/screens/progress-gallery/gallery-utils';
import { listProgressPhotos } from '@/services/progress-gallery';
import type { Page } from '@/types/page';
import type { PhotoAngle, ProgressPhoto } from '@/types/progress-gallery';

/** Cursor là chuỗi mờ lấy nguyên từ `next_cursor`, client không tự tạo; `null` coi như hết trang. */
function nextPhotoCursor(page: Page<ProgressPhoto>): string | undefined {
  return page.pagination.has_more ? (page.pagination.next_cursor ?? undefined) : undefined;
}

export function useProgressPhotos(angle: PhotoAngle | null) {
  const { data: me } = useMe();
  return useInfiniteQuery({
    // Tiền tố `['progress-photos']`: tải ảnh lên xong invalidate tiền tố là mọi bộ lọc góc tải lại.
    queryKey: ['progress-photos', angle ?? 'all'],
    queryFn: ({ pageParam }) => listProgressPhotos(buildPhotoListParams(angle, pageParam)),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextPhotoCursor,
    enabled: hasGalleryPermission(me),
  });
}

export type ProgressPhotosQuery = ReturnType<typeof useProgressPhotos>;
