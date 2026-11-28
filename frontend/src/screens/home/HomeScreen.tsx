// Trang chủ tab "Tập luyện" (spec fe-workout §2.1, §2.2 "Trang chủ"; frontend-standards §8.3; ảnh mẫu 01, 03, 04, 07).
// Mỗi mục tự tải và có trạng thái tải/lỗi riêng; lỗi một mục không ẩn các mục khác.
import { useQuery } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';

import { AppText, ErrorState, LoadingState, Screen, ScreenHeader } from '@/components/common';
import { MeStates } from '@/screens/profile/MeStates';
import { getErrorMessage } from '@/services/api/errors';
import { getHealth } from '@/services/health';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';

/**
 * Nạp các mục khi render (inline require của Metro), không import ở đầu file: các mục điều hướng bằng
 * `expo-router`, và `__tests__/home-screen.test.tsx` (fe-core, chỉ dùng `HealthCard`, không mock `expo-router`)
 * không nạp được `expo-router` trong jest. `import()` động không dùng được vì jest chạy CommonJS.
 */
function LazyHomeSections({ me }: { me: Me }) {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- inline require có chủ đích, xem comment trên.
  const { default: HomeSections } = require('./HomeSections') as typeof import('./HomeSections');
  return <HomeSections me={me} />;
}

// Thẻ kiểm tra kết nối máy chủ của fe-core: không hiện trên trang chủ nữa, giữ export cho `home-screen.test.tsx`.
export function HealthCard() {
  const theme = useTheme();
  const health = useQuery({ queryKey: ['health'], queryFn: getHealth });
  if (health.isPending) return <LoadingState label="Đang kiểm tra máy chủ" />;
  if (health.isError) return <ErrorState message={getErrorMessage(health.error)} onRetry={() => health.refetch()} />;
  const rows = [
    ['Cơ sở dữ liệu', health.data.database],
    ['Redis', health.data.redis],
    ['Dịch vụ AI', health.data.ai_service],
  ];
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <AppText>{label}</AppText>
          <AppText variant="itemTitle" color={value === 'up' ? theme.primary : theme.accentOrange}>
            {value}
          </AppText>
        </View>
      ))}
    </View>
  );
}

export default function HomeScreen() {
  // Không truyền `streakDays`: backend chưa trả chuỗi ngày tập (spec §2.2 "Trang chủ", Q10).
  return (
    <Screen header={<ScreenHeader title="Tập luyện" />}>
      <MeStates>{(me) => <LazyHomeSections me={me} />}</MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.xl, gap: spacing.md },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
});
