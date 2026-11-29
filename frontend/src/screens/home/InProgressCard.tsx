import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { useInProgressSession } from '@/hooks/workout/useInProgressSession';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { WorkoutSessionSummary } from '@/types/workout';

import { QueryStates } from './QueryStates';

function InProgressBody({ session }: { session: WorkoutSessionSummary | undefined }) {
  const theme = useTheme();
  // Không có buổi dở thì mục này không hiện gì (spec §2.2 "Trang chủ" ý 1).
  if (!session) return null;
  return (
    <View testID="in-progress-card" style={[styles.card, { backgroundColor: theme.primarySoft }]}>
      <AppText variant="title" accessibilityRole="header">
        Buổi tập đang dở
      </AppText>
      {session.name && <AppText variant="itemTitle">{session.name}</AppText>}
      <GradientButton label="Tiếp tục" onPress={() => router.push('/workout/session/' + session.id)} />
    </View>
  );
}

/** Thẻ "Buổi tập đang dở" nền `primarySoft` ở đầu trang chủ (spec §2.2 ý 1, §4 "Giao diện"). */
export function InProgressCard() {
  const sessions = useInProgressSession();
  return <QueryStates query={sessions}>{(page) => <InProgressBody session={page.data[0]} />}</QueryStates>;
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.xl, gap: spacing.md },
});
