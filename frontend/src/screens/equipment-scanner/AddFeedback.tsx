// Phản hồi của "Thêm vào buổi tập", đặt trên danh sách gợi ý (spec fe-equipment-scanner §2.2 "Thêm vào buổi tập";
// §2.4). Icon kèm chữ để màu không là tín hiệu duy nhất (frontend-standards §10.1); thành công có phản hồi rõ (§10.5).
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import type { useAddToWorkout } from '@/hooks/equipment-scanner/useAddToWorkout';
import { sizes, spacing, useTheme } from '@/styles/theme';

import { addErrorMessage } from './scan-utils';

/** Chỉ phần trạng thái của mutation mà dòng phản hồi cần đọc. */
export type AddState = Pick<ReturnType<typeof useAddToWorkout>, 'isSuccess' | 'isError' | 'data' | 'error' | 'variables'>;

type NoticeProps = { icon: 'checkmark-circle' | 'alert-circle'; color: string; message: string };

function Notice({ icon, color, message }: NoticeProps) {
  return (
    <View style={styles.notice}>
      <Ionicons name={icon} size={sizes.tabIcon} color={color} accessible={false} importantForAccessibility="no" />
      <AppText variant="meta" color={color} accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.text}>
        {message}
      </AppText>
    </View>
  );
}

/**
 * Tên bài lấy từ bài người dùng vừa bấm (`variables`), không từ bài server trả về, để dòng phản hồi luôn khớp
 * nút đã bấm. Lỗi thì không có "Mở buổi tập"; nút thêm bấm lại được vì mutation không còn pending.
 */
export function AddFeedback({ state }: { state: AddState }) {
  const theme = useTheme();
  const { isSuccess, isError, data, error, variables } = state;
  if (isSuccess && data !== undefined && variables !== undefined) {
    const sessionId = data.sessionId;
    return (
      <View style={styles.wrap}>
        <Notice icon="checkmark-circle" color={theme.primary} message={'Đã thêm ' + variables.exercise_name + ' vào buổi tập'} />
        <GradientButton label="Mở buổi tập" onPress={() => router.push('/workout/session/' + sessionId)} />
      </View>
    );
  }
  if (isError) return <Notice icon="alert-circle" color={theme.flame} message={addErrorMessage(error)} />;
  return null;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  notice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  text: { flex: 1 },
});
