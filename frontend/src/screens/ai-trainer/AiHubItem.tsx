// Một dòng bài tập hỗ trợ AI trong danh sách `/ai-trainer` (spec fe-ai-trainer-hub §2.5; ảnh mẫu 02).
import { router } from 'expo-router';
import { memo, useCallback } from 'react';

import { ListItem, MediaThumb } from '@/components/common';
import { useMediaUrl } from '@/hooks/exercise-wiki/useMediaUrl';

import { formatAiMeta, formatModeBadge, type AiHubExerciseItem } from './hub-logic';

// Spec §2.5 và frontend-standards §8.2: ảnh `ListItem` vuông 96 pt (như `ExerciseResultItem`).
const THUMB_SIZE = 96;

type Props = { item: AiHubExerciseItem };

function AiHubItemInner({ item }: Props) {
  const thumbUri = useMediaUrl(item.exercise.thumbnail_media_id);
  const handlePress = useCallback(() => {
    router.push('/ai-trainer/' + item.exercise.slug);
  }, [item.exercise.slug]);

  return (
    <ListItem
      title={item.exercise.name}
      meta={formatAiMeta(item)}
      badge={formatModeBadge(item.mode)}
      difficultyRank={item.exercise.difficulty_rank}
      thumb={<MediaThumb size={THUMB_SIZE} uri={thumbUri} />}
      showArrow
      onPress={handlePress}
    />
  );
}

export const AiHubItem = memo(AiHubItemInner);
