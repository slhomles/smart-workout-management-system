// Mục "Cấp độ tối đa" (spec fe-exercise-wiki §2.2 ý 5, §6 ý 5; ảnh mẫu 06): 3 `LevelChip`, chọn tối đa một.
// Nhãn lấy từ `LEVEL_OPTIONS` vì nhãn mặc định của `levelColors` khác `difficulty_name` server trả.
import { StyleSheet, View } from 'react-native';

import { LevelChip, SectionHeader } from '@/components/common';
import { levelColors, spacing, type LevelCode } from '@/styles/theme';

import { LEVEL_OPTIONS } from './wiki-utils';

type Props = { selectedRank: number | null; onToggle: (rank: number) => void };

function isLevelCode(code: string): code is LevelCode {
  return Object.prototype.hasOwnProperty.call(levelColors, code);
}

export function LevelSection({ selectedRank, onToggle }: Props) {
  return (
    <View>
      <SectionHeader title="Cấp độ tối đa" />
      <View style={styles.row}>
        {LEVEL_OPTIONS.map(({ code, label, rank }) =>
          isLevelCode(code) ? (
            <LevelChip
              key={code}
              level={code}
              label={label}
              selected={selectedRank === rank}
              onPress={() => onToggle(rank)}
            />
          ) : null,
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md } });
