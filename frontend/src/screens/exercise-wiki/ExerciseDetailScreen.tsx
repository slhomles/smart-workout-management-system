// Chi tiết bài tập `/exercises/{slug}` (spec fe-exercise-wiki §2.1, §2.2 "Màn chi tiết"; frontend-standards §8.3;
// ảnh mẫu 08, 04). Dữ liệu chính là `GET /exercises/{slug}`; màn có đủ 4 trạng thái (frontend-standards §4).
import { useLocalSearchParams } from 'expo-router';

import { useExerciseDetail } from '@/hooks/exercise-wiki/useExerciseDetail';

import { DetailContent } from './DetailContent';
import { DetailStatus } from './DetailStatus';

export default function ExerciseDetailScreen() {
  // `slug` truyền thẳng làm `id_or_slug`: backend nhận cả id lẫn slug (spec §2.1).
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const query = useExerciseDetail(slug);
  // Đã có dữ liệu thì luôn hiện nội dung, kể cả khi lần tải lại sau đó lỗi.
  if (query.data) return <DetailContent detail={query.data} />;
  return <DetailStatus query={query} />;
}
