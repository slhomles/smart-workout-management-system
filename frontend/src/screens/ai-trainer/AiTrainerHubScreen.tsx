// Màn hình chọn bài tập hỗ trợ AI `/ai-trainer` (spec fe-ai-trainer-hub §2.5; ảnh mẫu 02, 06).
// Cổng quyền qua `MeStates` theo `me.permissions` (doc 04 §7 ý 7): thiếu quyền thì không gọi `searchExercises`.
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, EmptyState, Screen } from '@/components/common';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { MeStates } from '@/screens/profile/MeStates';
import { spacing } from '@/styles/theme';
import type { Me } from '@/types/auth';

import { AiHubContent } from './AiHubContent';
import { RoundIconButton } from './RoundIconButton';
import { AI_USE_PERMISSION } from './trainer-access';

const EXERCISE_READ_PERMISSION = 'exercise:read';

function AiHubHeader() {
  return (
    <View style={styles.header}>
      <RoundIconButton icon="chevron-back" label="Quay lại" onPress={() => router.back()} />
      <AppText variant="title" accessibilityRole="header" style={styles.title}>
        AI Chỉnh tư thế
      </AppText>
    </View>
  );
}

function AiHubGate({ me }: { me: Me }) {
  if (!hasPermission(me, AI_USE_PERMISSION)) {
    return <EmptyState title="Bạn không có quyền dùng AI chỉnh tư thế" icon="lock-closed-outline" />;
  }
  if (!hasPermission(me, EXERCISE_READ_PERMISSION)) {
    return <EmptyState title="Bạn không có quyền xem thư viện bài tập" icon="lock-closed-outline" />;
  }
  return <AiHubContent />;
}

export default function AiTrainerHubScreen() {
  return (
    <Screen scroll={false} header={<AiHubHeader />}>
      <MeStates>{(me) => <AiHubGate me={me} />}</MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  title: { flex: 1 },
});
