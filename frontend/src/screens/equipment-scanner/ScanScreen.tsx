// Màn quét thiết bị `/equipment-scanner` (spec fe-equipment-scanner §2.1, §2.2 "Quyền", "Màn quét",
// "4 trạng thái"; §4 "Giao diện"; ảnh mẫu 08). Quyền chỉ theo `me.permissions` (doc 04 §7 ý 7). Một `FlatList`
// duy nhất, khung quét và vùng trạng thái nằm trong `ListHeaderComponent` để không lồng danh sách trong `ScrollView`.
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { FlatList, type ListRenderItemInfo, Pressable, StyleSheet, View } from 'react-native';

import { EmptyState, Screen, ScreenHeader, SectionHeader } from '@/components/common';
import { useAddToWorkout } from '@/hooks/equipment-scanner/useAddToWorkout';
import { hasPermission } from '@/screens/exercise-wiki/wiki-utils';
import { MeStates } from '@/screens/profile/MeStates';
import { sizes, spacing, useTheme } from '@/styles/theme';
import type { Me } from '@/types/auth';
import type { SuggestedExercise } from '@/types/equipment-scanner';

import { AddFeedback, type AddState } from './AddFeedback';
import { ScanActions } from './ScanActions';
import { ScanFrame } from './ScanFrame';
import { ScanStatus } from './ScanStatus';
import { SuggestionRow } from './SuggestionRow';
import { type ScanFlow, useScanFlow } from './useScanFlow';

type ScanAccess = { canManageWorkout: boolean };

const NO_SUGGESTIONS: SuggestedExercise[] = [];

/**
 * Bài gợi ý chỉ có khi đã nhận ra thiết bị và server báo `is_confident` (spec §2.2 "4 trạng thái", §6 ý 9);
 * client không tự tính ngưỡng và giữ nguyên thứ tự server trả (§6 ý 12). `null` nghĩa là không hiện mục gợi ý.
 */
function suggestionsOf(scan: ScanFlow['scan']): SuggestedExercise[] | null {
  const result = scan.data;
  if (scan.isPending || scan.isError || !result) return null;
  if (result.predicted_equipment_id === null || !result.is_confident) return null;
  return result.suggested_exercises;
}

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

type ScanPanelProps = { flow: ScanFlow; hasSuggestions: boolean; addState: AddState };

/** Phản hồi "Thêm vào buổi tập" nằm ngay dưới tiêu đề mục, trên danh sách gợi ý (spec §2.2 "Thêm vào buổi tập"). */
function ScanPanel({ flow, hasSuggestions, addState }: ScanPanelProps) {
  return (
    <View style={styles.panel}>
      <ScanFrame uri={flow.asset?.uri ?? null} />
      <ScanActions isDisabled={flow.scan.isPending} pickError={flow.pickError} onPick={flow.pick} />
      <ScanStatus scan={flow.scan} onRetry={flow.retry} />
      {hasSuggestions && <SectionHeader title="Bài tập gợi ý" />}
      {hasSuggestions && <AddFeedback state={addState} />}
    </View>
  );
}

function ScanContent({ access }: { access: ScanAccess }) {
  // Mutation "Thêm vào buổi tập" sống ở đây để phần phản hồi ("Đã thêm …", lỗi, "Mở buổi tập") đọc cùng trạng thái;
  // ảnh mới hợp lệ thì `reset` để xoá phản hồi của lần trước (spec §2.2 "Chụp ảnh / chọn ảnh").
  const addToWorkout = useAddToWorkout();
  const flow = useScanFlow({ onNewImage: addToWorkout.reset });
  const { isPending: isAdding, mutate: addExercise } = addToWorkout;
  const suggestions = suggestionsOf(flow.scan);
  const exercises = suggestions ?? NO_SUGGESTIONS;
  const { canManageWorkout } = access;
  // Dòng gợi ý đọc quyền và trạng thái đang thêm, nên danh sách phải vẽ lại khi một trong hai đổi.
  const rowState = useMemo(() => ({ canManageWorkout, isAdding }), [canManageWorkout, isAdding]);
  const renderSuggestion = ({ item, index }: ListRenderItemInfo<SuggestedExercise>) => (
    <SuggestionRow
      exercise={item}
      canManageWorkout={canManageWorkout}
      isAdding={isAdding}
      onAdd={addExercise}
      isFirst={index === 0}
      isLast={index === exercises.length - 1}
    />
  );
  return (
    <FlatList
      testID="scan-screen-list"
      data={exercises}
      keyExtractor={(exercise) => String(exercise.exercise_id)}
      renderItem={renderSuggestion}
      extraData={rowState}
      ListHeaderComponent={<ScanPanel flow={flow} hasSuggestions={suggestions !== null} addState={addToWorkout} />}
      ListEmptyComponent={suggestions === null ? undefined : <EmptyState title="Chưa có bài tập cho thiết bị này" icon="barbell-outline" />}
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
