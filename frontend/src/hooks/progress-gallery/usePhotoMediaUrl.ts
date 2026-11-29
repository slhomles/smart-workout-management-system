/**
 * URL hiển thị của một ảnh `GET /media/{media_id}` (spec fe-progress-gallery §2.3 "Hook", §6 ý 6).
 * Đang tải, lỗi (bất kỳ mã nào) hoặc `mediaId = null` đều trả `null` để `MediaThumb` hiện khối dự phòng;
 * không rẽ nhánh theo mã lỗi media (spec §6 ý 3). Viết riêng, không import hook của `exercise-wiki` (Q6),
 * nhưng cùng query key `['media', id]` nên dùng chung cache `MediaFile`.
 */
import { skipToken, useQuery } from '@tanstack/react-query';

import { resolveMediaUrl } from '@/screens/progress-gallery/gallery-utils';
import { getMedia } from '@/services/progress-gallery';

// 10 phút, ngắn hơn TTL 900 giây của presigned URL: URL được lấy lại trước khi hết hạn (spec §6 ý 6).
export const MEDIA_STALE_MS = 600_000;

export function usePhotoMediaUrl(mediaId: string | null): string | null {
  const query = useQuery({
    queryKey: ['media', mediaId],
    // `skipToken` để kiểu của `mediaId` trong queryFn là `string`, không cần ép kiểu.
    queryFn: mediaId === null ? skipToken : () => getMedia(mediaId),
    enabled: mediaId !== null,
    retry: false,
    staleTime: MEDIA_STALE_MS,
  });
  return query.data ? resolveMediaUrl(query.data.url) : null;
}
