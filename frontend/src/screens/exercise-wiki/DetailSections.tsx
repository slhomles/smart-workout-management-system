// Các mục kỹ thuật của màn chi tiết bài tập (spec fe-exercise-wiki §2.2 ý 3–6, §2.4;
// nâng cấp thanh % kích hoạt cơ và thẻ viền mảnh theo spec fe-exercise-gallery-rich §2.1).
// Giữ nguyên thứ tự server trả và giữ 100% tiêu đề/text cũ để tương thích FEWIKI-12.
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, SectionHeader } from '@/components/common';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { ExerciseEquipment, ExerciseInstruction, ExerciseMistake, ExerciseMuscle, MuscleRole } from '@/types/exercise-wiki';

import { formatActivationPct } from './media-gallery';
import { MistakeItem } from './MistakeItem';
import { equipmentLine, groupMusclesByRole } from './wiki-utils';

const ROLE_ORDER: readonly MuscleRole[] = ['primary', 'secondary', 'stabilizer'];
const ROLE_LABELS: Record<MuscleRole, string> = {
  primary: 'Cơ chính',
  secondary: 'Cơ phụ',
  stabilizer: 'Cơ ổn định',
};

/** Kẹp tỉ lệ kích hoạt về [0, 1] và đổi sang phần trăm nguyên để thanh không tràn khung. */
function clampActivationPct(ratio: number): number {
  const safeRatio = Number.isFinite(ratio) ? Math.min(1, Math.max(0, ratio)) : 0;
  return Math.round(safeRatio * 100);
}

function MuscleActivationRow({ muscle }: { muscle: ExerciseMuscle }) {
  const theme = useTheme();
  const barPct = clampActivationPct(muscle.activation_ratio);
  const fillColor = muscle.role === 'primary' ? theme.primary : theme.textMuted;
  return (
    <View style={styles.activationRow}>
      <View style={styles.activationHeader}>
        <AppText variant="meta" color={theme.text}>
          {muscle.name}
        </AppText>
        <AppText variant="label" color={theme.text}>
          {formatActivationPct(muscle.activation_ratio)}
        </AppText>
      </View>
      <View
        style={[styles.barTrack, { backgroundColor: theme.surfaceMuted }]}
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={muscle.name}
        accessibilityValue={{ min: 0, max: 100, now: barPct }}
        testID={'muscle-activation-bar-' + muscle.muscle_group_id}
      >
        <View
          testID={'muscle-activation-fill-' + muscle.muscle_group_id}
          style={[styles.barFill, { width: `${barPct}%`, backgroundColor: fillColor }]}
        />
      </View>
    </View>
  );
}

export function DetailSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <SectionHeader title={title} />
      <View style={styles.body}>{children}</View>
    </View>
  );
}

export function MuscleSection({ muscles }: { muscles: ExerciseMuscle[] }) {
  const groups = groupMusclesByRole(muscles);
  // Vai trò không có cơ nào thì bỏ cả dòng (spec §2.2 ý 3).
  const roles = ROLE_ORDER.filter((role) => groups[role].length > 0);
  return (
    <DetailSection title="Nhóm cơ">
      {roles.map((role) => (
        <AppText key={role}>{`${ROLE_LABELS[role]}: ${groups[role].join(', ')}`}</AppText>
      ))}
      {muscles.length > 0 && (
        <View style={styles.activationList} testID="muscle-activation-list">
          {muscles.map((muscle) => (
            <MuscleActivationRow key={muscle.muscle_group_id} muscle={muscle} />
          ))}
        </View>
      )}
    </DetailSection>
  );
}

export function EquipmentLineSection({ equipment }: { equipment: ExerciseEquipment[] }) {
  return (
    <DetailSection title="Thiết bị">
      <AppText>{equipmentLine(equipment)}</AppText>
    </DetailSection>
  );
}

export function StepsSection({ instructions }: { instructions: ExerciseInstruction[] }) {
  const theme = useTheme();
  const cardSurface = { backgroundColor: theme.surfaceElevated, borderColor: theme.border };
  return (
    <DetailSection title="Các bước thực hiện">
      {instructions.map((step) => (
        <View key={step.step_no} testID={'step-card-' + step.step_no} style={[styles.card, cardSurface]}>
          <AppText>{`${step.step_no}. ${step.content}`}</AppText>
        </View>
      ))}
    </DetailSection>
  );
}

/** Ẩn cả mục khi bài chưa có lỗi thường gặp (spec §2.2 ý 6). */
export function MistakesSection({ mistakes }: { mistakes: ExerciseMistake[] }) {
  const theme = useTheme();
  if (mistakes.length === 0) return null;
  const cardSurface = { backgroundColor: theme.surfaceElevated, borderColor: theme.border };
  return (
    <DetailSection title="Lỗi thường gặp">
      {mistakes.map((mistake) => (
        <View key={mistake.id} testID={'mistake-card-' + mistake.id} style={[styles.card, cardSurface]}>
          <MistakeItem mistake={mistake} />
        </View>
      ))}
    </DetailSection>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.sm },
  activationList: { gap: spacing.sm, marginTop: spacing.xs },
  activationRow: { gap: spacing.xs },
  activationHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barTrack: { height: spacing.sm, borderRadius: radius.pill, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: radius.pill },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, padding: spacing.md },
});
