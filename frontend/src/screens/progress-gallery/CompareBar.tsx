import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import { spacing, useTheme } from '@/styles/theme';
import type { ProgressPhoto } from '@/types/progress-gallery';

import { orderPair } from './gallery-utils';

type Props = { photos: ProgressPhoto[]; selectedIds: string[] };

const PAIR_SIZE = 2;
const SAME_TIME_MESSAGE = 'Hai ảnh phải chụp ở hai thời điểm khác nhau';

function selectionHint(count: number): string {
  return count === 0 ? 'Chọn 2 ảnh để so sánh' : `Đã chọn ${count}/${PAIR_SIZE}`;
}

/**
 * Thanh so sánh dưới lưới ảnh (spec §2.2 "Lưới ảnh" ý 6). Before/After do `orderPair` sắp theo `taken_at`
 * (spec §6 ý 5); cặp chưa lưu nên `comparisonId`, `title` là `null`. Cặp được chuyển qua store, không qua
 * route params (spec §6 ý 7).
 */
export function CompareBar({ photos, selectedIds }: Props) {
  const theme = useTheme();
  // Lưu lựa chọn đã bị từ chối thay vì một cờ lỗi: đổi lựa chọn là thông điệp tự ẩn, không cần effect.
  const [rejectedKey, setRejectedKey] = useState<string | null>(null);
  const selectionKey = selectedIds.join('|');
  const compare = () => {
    const selected = photos.filter((photo) => selectedIds.includes(photo.id));
    const [first, second] = selected;
    if (!first || !second) return;
    const pair = orderPair(first, second);
    if (!pair) {
      setRejectedKey(selectionKey);
      return;
    }
    useComparePair.getState().setPair({ ...pair, comparisonId: null, title: null });
    router.push('/progress/compare');
  };
  return (
    <View style={styles.bar}>
      <AppText variant="meta" color={theme.textMuted} align="center">
        {selectionHint(selectedIds.length)}
      </AppText>
      {rejectedKey === selectionKey && (
        <AppText variant="meta" color={theme.flame} align="center" accessibilityRole="alert">
          {SAME_TIME_MESSAGE}
        </AppText>
      )}
      <GradientButton label="So sánh" onPress={compare} disabled={selectedIds.length !== PAIR_SIZE} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.sm, paddingTop: spacing.md },
});
