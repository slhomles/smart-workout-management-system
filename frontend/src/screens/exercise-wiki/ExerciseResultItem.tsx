// Một bài trong danh sách kết quả (spec fe-exercise-wiki §2.2 ý 7; ảnh mẫu 02): ảnh vuông, tên, độ khó, mũi tên.
import { router } from 'expo-router';

import { ListItem, MediaThumb } from '@/components/common';
import { useMediaUrl } from '@/hooks/exercise-wiki/useMediaUrl';
import type { ExerciseSummary } from '@/types/exercise-wiki';

// Spec §2.2 ý 7: `MediaThumb` size 96 (frontend-standards §8.2: ảnh `ListItem` 96–120).
const RESULT_THUMB_SIZE = 96;

export function ExerciseResultItem({ exercise }: { exercise: ExerciseSummary }) {
  // `thumbnail_media_id = null` thì hook không gọi `getMedia`, `MediaThumb` hiện khối "Chưa có ảnh".
  const thumbUri = useMediaUrl(exercise.thumbnail_media_id);
  return (
    <ListItem
      title={exercise.name}
      meta={exercise.difficulty_name}
      difficultyRank={exercise.difficulty_rank}
      showArrow
      thumb={<MediaThumb size={RESULT_THUMB_SIZE} uri={thumbUri} />}
      onPress={() => router.push('/exercises/' + exercise.slug)}
    />
  );
}
