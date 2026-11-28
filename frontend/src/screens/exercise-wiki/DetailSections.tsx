// Các mục kỹ thuật của màn chi tiết bài tập (spec fe-exercise-wiki §2.2 "Màn chi tiết" ý 3–6, §2.4):
// "Nhóm cơ", "Thiết bị", "Các bước thực hiện", "Lỗi thường gặp". Giữ nguyên thứ tự server trả (spec §6 ý 10).
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, SectionHeader } from '@/components/common';
import { spacing } from '@/styles/theme';
import type { ExerciseEquipment, ExerciseInstruction, ExerciseMistake, ExerciseMuscle, MuscleRole } from '@/types/exercise-wiki';

import { MistakeItem } from './MistakeItem';
import { equipmentLine, groupMusclesByRole } from './wiki-utils';

const ROLE_ORDER: readonly MuscleRole[] = ['primary', 'secondary', 'stabilizer'];
const ROLE_LABELS: Record<MuscleRole, string> = {
  primary: 'Cơ chính',
  secondary: 'Cơ phụ',
  stabilizer: 'Cơ ổn định',
};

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
  return (
    <DetailSection title="Các bước thực hiện">
      {instructions.map((step) => (
        <AppText key={step.step_no}>{`${step.step_no}. ${step.content}`}</AppText>
      ))}
    </DetailSection>
  );
}

/** Ẩn cả mục khi bài chưa có lỗi thường gặp (spec §2.2 ý 6). */
export function MistakesSection({ mistakes }: { mistakes: ExerciseMistake[] }) {
  if (mistakes.length === 0) return null;
  return (
    <DetailSection title="Lỗi thường gặp">
      {mistakes.map((mistake) => (
        <MistakeItem key={mistake.id} mistake={mistake} />
      ))}
    </DetailSection>
  );
}

const styles = StyleSheet.create({ body: { gap: spacing.sm } });
