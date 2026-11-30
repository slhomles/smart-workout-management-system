// Xếp lịch một buổi của giáo án `/workout/schedule?plan_day_id=&day_name=` (spec fe-workout §2.1, §2.2 "Xếp lịch",
// §2.4; nút theo ảnh mẫu 08). Màn phụ: có nút "Quay lại" gọi `router.back()`.
import { useLocalSearchParams } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton, Screen, ScreenHeader, TextField } from '@/components/common';
import { useReadyMuscles } from '@/hooks/workout/useReadyMuscles';
import { spacing, useTheme } from '@/styles/theme';

import { BackBar } from './PlanStatusViews';
import { RecoveryWarningPanel } from './RecoveryWarningPanel';
import { useScheduleForm } from './useScheduleForm';

const DATE_LABEL = 'Ngày tập (dd/mm/yyyy)';

function ScheduleHeader() {
  return (
    <View>
      <BackBar />
      <ScreenHeader title="Xếp lịch tập" />
    </View>
  );
}

export default function ScheduleWorkoutScreen() {
  const theme = useTheme();
  const { plan_day_id: planDayId, day_name: dayName } = useLocalSearchParams<{ plan_day_id: string; day_name: string }>();
  const form = useScheduleForm(planDayId);
  const hasWarning = form.warnings !== null;
  const readyMuscles = useReadyMuscles(hasWarning);
  const readyNames = readyMuscles.data?.data.map((item) => item.muscle_name) ?? [];
  return (
    <Screen header={<ScheduleHeader />} keyboardAvoiding>
      <View style={styles.form}>
        <AppText variant="itemTitle">{dayName}</AppText>
        <TextField label={DATE_LABEL} value={form.dateText} onChangeText={form.setDateText} error={form.fieldError} />
        {form.formError && <AppText color={theme.flame}>{form.formError}</AppText>}
        {form.warnings && (
          <RecoveryWarningPanel
            messages={form.warnings}
            readyNames={readyNames}
            onConfirm={form.confirmWarning}
            onDismiss={form.dismissWarning}
          />
        )}
        <GradientButton label="Xếp lịch" loading={form.isPending} onPress={form.submit} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({ form: { gap: spacing.lg } });
