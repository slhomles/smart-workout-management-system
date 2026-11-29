import { ScrollView, StyleSheet } from 'react-native';

import { Chip } from '@/components/common';
import { spacing } from '@/styles/theme';
import type { PhotoAngle } from '@/types/progress-gallery';

import { angleLabel } from './gallery-utils';

type Props = { angle: PhotoAngle | null; onChange: (angle: PhotoAngle | null) => void };

const ALL_ANGLES_LABEL = 'Tất cả';
const ANGLES: PhotoAngle[] = ['front', 'side', 'back'];

/** Hàng chip lọc góc chụp (spec §2.2 "Lưới ảnh" ý 3); chip đang chọn dùng biến thể `solid` như ảnh mẫu 07. */
export function AngleFilter({ angle, onChange }: Props) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      <Chip label={ALL_ANGLES_LABEL} solid selected={angle === null} onPress={() => onChange(null)} />
      {ANGLES.map((item) => (
        <Chip key={item} label={angleLabel(item)} solid selected={angle === item} onPress={() => onChange(item)} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
});
