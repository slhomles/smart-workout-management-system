import { memo } from 'react';
import { FlatList, StyleSheet } from 'react-native';

import { Chip } from '@/components/common';
import { spacing } from '@/styles/theme';
import type { PhotoAngle } from '@/types/progress-gallery';

import { angleLabel } from './gallery-utils';

type Props = { angle: PhotoAngle | null; onChange: (angle: PhotoAngle | null) => void };
type AngleChipProps = { option: PhotoAngle | null; isSelected: boolean; onChange: (angle: PhotoAngle | null) => void };

const ALL_ANGLES_LABEL = 'Tất cả';
const ALL_ANGLES_KEY = 'all';
// `null` là chip "Tất cả" (không lọc góc), đứng đầu hàng.
const ANGLE_OPTIONS: (PhotoAngle | null)[] = [null, 'front', 'side', 'back'];

const AngleChip = memo(function AngleChip({ option, isSelected, onChange }: AngleChipProps) {
  const label = option === null ? ALL_ANGLES_LABEL : angleLabel(option);
  return <Chip label={label} solid selected={isSelected} onPress={() => onChange(option)} />;
});

/**
 * Hàng chip lọc góc chụp (spec §2.2 "Lưới ảnh" ý 3); chip đang chọn dùng biến thể `solid` như ảnh mẫu 07.
 * Dùng `FlatList` ngang thay cho `ScrollView` + `.map()` theo frontend-standards §10.6.
 */
export function AngleFilter({ angle, onChange }: Props) {
  return (
    <FlatList
      testID="angle-filter"
      horizontal
      data={ANGLE_OPTIONS}
      keyExtractor={(option) => option ?? ALL_ANGLES_KEY}
      renderItem={({ item }) => <AngleChip option={item} isSelected={angle === item} onChange={onChange} />}
      extraData={angle}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    />
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
});
