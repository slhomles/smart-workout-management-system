// Màn quét thiết bị `/equipment-scanner` (spec fe-equipment-scanner §2.1, §2.2 "Quyền", "Màn quét",
// "4 trạng thái"; §4 "Giao diện"; ảnh mẫu 08). Quyền chỉ theo `me.permissions` (doc 04 §7 ý 7). Một `FlatList`
// duy nhất, khung quét và vùng trạng thái nằm trong `ListHeaderComponent` để không lồng danh sách trong `ScrollView`.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { EmptyState, Screen, ScreenHeader } from '@/components/common';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { MeStates } from '@/screens/profile/MeStates';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';
import type { SuggestedExercise } from '@/types/equipment-scanner';

import { ScanActions } from './ScanActions';
import { ScanFrame } from './ScanFrame';
import { ScanStatus } from './ScanStatus';
import { type ScanFlow, useScanFlow } from './useScanFlow';

type ScanAccess = { canManageWorkout: boolean };

// Danh sách bài gợi ý (`suggested_exercises` khi `is_confident`) được cắm vào ở bước sau của module;
// hiện màn chỉ dựng khung `FlatList` nên dữ liệu luôn rỗng.
const NO_SUGGESTIONS: SuggestedExercise[] = [];
const renderSuggestion = () => null;

/** Nút "Quay lại" chỉ có icon nằm ngoài danh sách để luôn bấm được, kể cả khi đang tải `me` hay thiếu quyền. */
function ScanHeader() {
  const theme = useTheme();
  return (
    <View style={styles.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Quay lại"
        onPress={() => router.back()}
        style={({ pressed }) => [styles.back, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Ionicons name="arrow-back" size={sizes.tabIcon} color={theme.text} accessible={false} importantForAccessibility="no" />
      </Pressable>
      <View style={styles.title}>
        <ScreenHeader title="Quét thiết bị" />
      </View>
    </View>
  );
}

function ScanPanel({ flow }: { flow: ScanFlow }) {
  return (
    <View style={styles.panel}>
      <ScanFrame uri={flow.asset?.uri ?? null} />
      <ScanActions isDisabled={flow.scan.isPending} pickError={flow.pickError} onPick={flow.pick} />
      <ScanStatus scan={flow.scan} onRetry={flow.retry} />
    </View>
  );
}

function ScanContent({ access }: { access: ScanAccess }) {
  const flow = useScanFlow();
  return (
    <FlatList
      testID="scan-screen-list"
      data={NO_SUGGESTIONS}
      keyExtractor={(exercise) => String(exercise.exercise_id)}
      renderItem={renderSuggestion}
      // Dòng gợi ý đọc quyền thêm vào buổi tập nên danh sách phải vẽ lại khi quyền đổi.
      extraData={access}
      ListHeaderComponent={<ScanPanel flow={flow} />}
      contentContainerStyle={styles.list}
    />
  );
}

/** Thiếu `ai:use` thì không có nút chụp/chọn, không mở picker và không gọi `/ai/equipment-scans` (spec §2.2 "Quyền"). */
function ScanGate({ me }: { me: Me }) {
  if (!hasPermission(me, 'ai:use')) {
    return <EmptyState title="Bạn không có quyền dùng tính năng nhận diện thiết bị" icon="lock-closed-outline" />;
  }
  const access: ScanAccess = { canManageWorkout: hasPermission(me, 'workout:manage_own') };
  return <ScanContent access={access} />;
}

export default function ScanScreen() {
  return (
    <Screen scroll={false} header={<ScanHeader />}>
      <MeStates>{(me) => <ScanGate me={me} />}</MeStates>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: spacing.sm },
  back: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  panel: { gap: spacing.xl },
  list: { paddingBottom: spacing.section },
});
