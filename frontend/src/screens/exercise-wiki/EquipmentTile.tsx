// Ô lọc thiết bị: `FilterTile` (ảnh mẫu 06) bọc trong một nút có `accessibilityLabel` = tên thiết bị.
// Vì sao bọc: `FilterTile` không đặt `accessibilityLabel`, nên tên truy cập của nó gồm cả ký tự icon, trái
// spec fe-exercise-wiki §2.4 ("ô thiết bị: name"); component chung không được sửa ngoài `LevelChip` (spec §2.5).
import { Pressable, View } from 'react-native';

import { FilterTile } from '@/components/common';

type Props = { label: string; isSelected: boolean; onPress: () => void };

export function EquipmentTile({ label, isSelected, onPress }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected }}
    >
      {/* Ô bên trong chỉ để hiển thị: không nhận chạm, không là phần tử truy cập riêng. */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <FilterTile label={label} icon="barbell-outline" selected={isSelected} />
      </View>
    </Pressable>
  );
}
