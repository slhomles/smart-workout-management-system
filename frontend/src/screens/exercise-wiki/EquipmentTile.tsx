// Ô lọc thiết bị: `FilterTile` (ảnh mẫu 06) bọc trong một nút có `accessibilityLabel` = tên thiết bị
// (spec fe-exercise-wiki §2.4 "ô thiết bị: name"). Nút ngoài cùng là phần tử người dùng chạm nên mang
// vai trò, nhãn, trạng thái chọn và phản hồi khi nhấn (spec fe-ui-polish UIP-06; frontend-standards §10.1, §10.2).
import { Pressable, View } from 'react-native';

import { FilterTile } from '@/components/common';
import { opacity } from '@/styles/theme';

type Props = { label: string; isSelected: boolean; onPress: () => void };

export function EquipmentTile({ label, isSelected, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: pressed ? opacity.pressed : 1 })}
    >
      {/* Ô bên trong chỉ để hiển thị: không nhận chạm, không là phần tử truy cập riêng. */}
      <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <FilterTile label={label} icon="barbell-outline" selected={isSelected} />
      </View>
    </Pressable>
  );
}
