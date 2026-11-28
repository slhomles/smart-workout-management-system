// Dòng "Thiết bị đang bận:" của mục bài thay thế (spec fe-exercise-wiki §2.2 "Màn chi tiết" ý 7; §6 ý 9):
// chỉ liệt kê thiết bị bắt buộc vì backend không tính thiết bị tuỳ chọn khi loại bài thay thế.
import { StyleSheet, View } from 'react-native';

import { AppText, Chip } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';
import type { ExerciseEquipment } from '@/types/exercise-wiki';

type Props = { equipment: ExerciseEquipment[]; busyIds: number[]; onToggle: (equipmentId: number) => void };

export function BusyEquipmentChips({ equipment, busyIds, onToggle }: Props) {
  const theme = useTheme();
  const required = equipment.filter((item) => !item.is_optional);
  if (required.length === 0) return null;
  return (
    <View style={styles.wrap}>
      <AppText variant="meta" color={theme.textMuted}>
        Thiết bị đang bận:
      </AppText>
      <View style={styles.chips}>
        {required.map((item) => (
          <Chip
            key={item.equipment_id}
            label={item.name}
            selected={busyIds.includes(item.equipment_id)}
            onPress={() => onToggle(item.equipment_id)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
