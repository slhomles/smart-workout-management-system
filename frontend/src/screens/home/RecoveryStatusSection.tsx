import { StyleSheet, View } from 'react-native';

import { AppText, MuscleHeatmap, RECOVERY_LABELS, SectionHeader } from '@/components/common';
import { useMuscleRecovery } from '@/hooks/workout/useMuscleRecovery';
import { spacing, useTheme } from '@/styles/theme';
import type { MuscleRecoveryStatus } from '@/types/workout';
import { formatNumber } from '@/utils/format';

import { pendingRecovery } from './home-logic';
import { QueryStates } from './QueryStates';
import { SectionCard } from './SectionCard';

function RecoveryRow({ item }: { item: MuscleRecoveryStatus }) {
  const theme = useTheme();
  const color = item.recovery_status === 'fatigued' ? theme.flame : theme.accentOrange;
  return (
    <View style={styles.row}>
      <AppText variant="itemTitle" style={styles.name}>
        {item.muscle_name}
      </AppText>
      <AppText variant="meta" color={color}>
        {`${RECOVERY_LABELS[item.recovery_status]} • còn ${formatNumber(item.remaining_hours, 0)} giờ`}
      </AppText>
    </View>
  );
}

function RecoveryBody({ items }: { items: MuscleRecoveryStatus[] }) {
  const theme = useTheme();
  if (items.length === 0) {
    return (
      <AppText variant="meta" color={theme.textMuted}>
        Chưa có dữ liệu phục hồi
      </AppText>
    );
  }
  const pending = pendingRecovery(items);
  return (
    <>
      <MuscleHeatmap items={items} />
      {pending.length === 0 ? (
        <AppText variant="meta" color={theme.textMuted}>
          Mọi nhóm cơ đã sẵn sàng tập
        </AppText>
      ) : (
        pending.map((item) => <RecoveryRow key={item.muscle_group_id} item={item} />)
      )}
    </>
  );
}

/** "Trạng thái phục hồi": `MuscleHeatmap` và nhóm cơ chưa hồi phục (spec §2.2 ý 6; Mô tả dự án bước 1). */
export function RecoveryStatusSection() {
  const recovery = useMuscleRecovery();
  return (
    <View testID="recovery-section">
      <SectionHeader title="Trạng thái phục hồi" />
      <SectionCard>
        <QueryStates query={recovery}>{(page) => <RecoveryBody items={page.data} />}</QueryStates>
      </SectionCard>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  name: { flex: 1 },
});
