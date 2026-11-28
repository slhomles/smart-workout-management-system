import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton, TextField } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { CreateSetRequest, PlanExerciseTarget } from '@/types/workout';
import { formatNumber } from '@/utils/format';
import { kgToLb } from '@/utils/units';

import { isDurationTarget, parseSetInput, prefillFor, type SetRow } from './set-logic';

export type SetInputValues = { reps: string; weight: string; duration: string };

type PrefillInput = { row: SetRow; target: PlanExerciseTarget | null; unit: UnitSystem | null };

/** Chuỗi điền sẵn của ô nhập (spec fe-workout §2.2 "Bảng hiệp"): mức tạ đổi sang lb khi imperial, `null` → ô trống. */
export function prefillText({ row, target, unit }: PrefillInput): SetInputValues {
  const prefill = prefillFor(row, target);
  const weightKg = prefill.weight_kg;
  return {
    reps: prefill.reps == null ? '' : String(prefill.reps),
    weight: weightKg == null ? '' : formatNumber(unit === 'imperial' ? kgToLb(weightKg) : weightKg),
    duration: prefill.duration_seconds == null ? '' : String(prefill.duration_seconds),
  };
}

type Props = PrefillInput & { isSaving: boolean; onConfirm: (body: CreateSetRequest) => void };

/**
 * Ô nhập của hàng chưa ghi đầu tiên và nút "Xác nhận hiệp {n}". Giá trị điền sẵn chưa tính là đã làm
 * (`AGENT_RESOURCES.md` §3.1): chỉ gửi khi người dùng bấm xác nhận. Ô sai thì hiện lỗi, không gọi API.
 * Cha đặt `key` theo bài, hàng và giá trị điền sẵn để ô nhập tự về giá trị mới khi đổi bài hay đổi hàng.
 */
export function SetInputBlock({ row, target, unit, isSaving, onConfirm }: Props) {
  const theme = useTheme();
  const isDuration = isDurationTarget(target);
  const [values, setValues] = useState(() => prefillText({ row, target, unit }));
  const [error, setError] = useState<string | null>(null);
  const update = (field: keyof SetInputValues) => (text: string) => setValues((current) => ({ ...current, [field]: text }));
  const submit = () => {
    const parsed = parseSetInput({ ...values, isDuration, unit });
    if ('error' in parsed) {
      setError(parsed.error);
      return;
    }
    setError(null);
    onConfirm(parsed.body);
  };
  return (
    <View style={styles.block}>
      {isDuration ? (
        <TextField label="Số giây" value={values.duration} onChangeText={update('duration')} keyboardType="number-pad" />
      ) : (
        <View style={styles.inputs}>
          <View style={styles.input}>
            <TextField label="Số rep" value={values.reps} onChangeText={update('reps')} keyboardType="number-pad" />
          </View>
          <View style={styles.input}>
            <TextField
              label="Mức tạ"
              value={values.weight}
              onChangeText={update('weight')}
              keyboardType="decimal-pad"
              suffix={unit === 'imperial' ? 'lb' : 'kg'}
            />
          </View>
        </View>
      )}
      {error !== null && (
        <AppText variant="meta" color={theme.flame}>
          {error}
        </AppText>
      )}
      <GradientButton label={`Xác nhận hiệp ${row.set_no}`} loading={isSaving} onPress={submit} />
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: spacing.md, paddingTop: spacing.md },
  inputs: { flexDirection: 'row', gap: spacing.md },
  input: { flex: 1 },
});
