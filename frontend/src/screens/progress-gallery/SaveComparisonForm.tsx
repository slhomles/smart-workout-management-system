import { StyleSheet, View } from 'react-native';

import { GradientButton, TextField } from '@/components/common';
import { FormAlert } from '@/screens/profile/FormAlert';
import { spacing } from '@/styles/theme';

import type { SaveComparisonForm as SaveForm } from './useSaveComparison';

/**
 * Lưu cặp chưa lưu (spec fe-progress-gallery §2.2 "So sánh"): ô "Tiêu đề" không bắt buộc, lỗi field `title` hiện dưới ô,
 * lỗi khác hiện chung; nút ở trạng thái `loading` khi đang chờ API.
 */
export function SaveComparisonForm({ form }: { form: SaveForm }) {
  return (
    <View style={styles.form}>
      <TextField label="Tiêu đề" value={form.title} onChangeText={form.setTitle} error={form.errors.fields.title} />
      <FormAlert message={form.errors.form} />
      <GradientButton label="Lưu cặp so sánh" onPress={() => void form.save()} loading={form.isSaving} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing.lg },
});
