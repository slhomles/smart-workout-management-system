// Bảng hiệp của bài đang chọn (spec fe-workout §2.2 "Bảng hiệp", §4 "Giao diện"; `AGENT_RESOURCES.md` §3.1):
// 4 cột hiệp / mục tiêu / lần trước / hôm nay; hàng đã ghi có dấu tick `primary` và nút xoá; chỉ hàng chưa ghi
// đầu tiên có ô nhập.
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { UnitSystem } from '@/types/auth';
import type { CreateSetRequest, ExerciseSet } from '@/types/workout';

import type { SetRow } from './set-logic';
import { AnalyzeVideoButton } from './video/AnalyzeVideoButton';
import { prefillText, SetInputBlock } from './SetInputBlock';
import type { ExerciseView } from './useSessionView';
import { formatSetValue, formatTargetSet } from './workout-format';

const HEADERS = ['Hiệp', 'Mục tiêu', 'Lần trước', 'Hôm nay'] as const;
// Cột "Hiệp" chỉ có số và dấu tick nên hẹp hơn ba cột giá trị.
const NUMBER_COLUMN_FLEX = 0.6;

export type SetTableProps = {
  exercise: ExerciseView;
  unit: UnitSystem | null;
  isSaving: boolean;
  /** Thông điệp lỗi của lần ghi/xoá gần nhất, đã quy theo `error.code`. */
  actionError: string | null;
  onConfirm: (body: CreateSetRequest) => void;
  onDelete: (set: ExerciseSet) => void;
  /** Có thì hàng đã ghi của bài `supports_ai_tracking` có nút phân tích video (spec fe-video-analysis §2.2). */
  onAnalyzeVideo?: (set: ExerciseSet) => void;
};

type RowProps = Omit<SetTableProps, 'actionError'> & { row: SetRow; isActive: boolean };

function Cell({ text, color, flex = 1 }: { text: string; color?: string; flex?: number }) {
  return (
    <AppText variant="meta" color={color} style={{ flex }}>
      {text}
    </AppText>
  );
}

function HeaderRow() {
  const theme = useTheme();
  return (
    <View style={styles.line}>
      {HEADERS.map((title, index) => (
        <Cell key={title} text={title} color={theme.textMuted} flex={index === 0 ? NUMBER_COLUMN_FLEX : 1} />
      ))}
    </View>
  );
}

function SetNumber({ row }: { row: SetRow }) {
  const theme = useTheme();
  return (
    <View style={[styles.line, { flex: NUMBER_COLUMN_FLEX }]}>
      <AppText variant="itemTitle">{String(row.set_no)}</AppText>
      {row.logged !== null && <Ionicons name="checkmark-circle" size={sizes.tabIcon} color={theme.primary} />}
    </View>
  );
}

type TodayCellProps = Pick<RowProps, 'row' | 'unit' | 'onDelete' | 'onAnalyzeVideo'>;

function TodayCell({ row, unit, onDelete, onAnalyzeVideo }: TodayCellProps) {
  const theme = useTheme();
  const { logged } = row;
  const label = `Xoá hiệp ${row.set_no}`;
  return (
    <View style={[styles.line, styles.today]}>
      <AppText variant="meta">{formatSetValue(logged, unit)}</AppText>
      {logged !== null && (
        <View style={styles.actions}>
          {onAnalyzeVideo && <AnalyzeVideoButton set={logged} setNo={row.set_no} onPress={onAnalyzeVideo} />}
          <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => onDelete(logged)} style={styles.icon}>
            <Ionicons name="trash-outline" size={sizes.tabIcon} color={theme.textMuted} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

function SetRowView({ row, isActive, exercise, unit, isSaving, onConfirm, onDelete, onAnalyzeVideo }: RowProps) {
  const theme = useTheme();
  const { item, target } = exercise;
  // Nút phân tích video chỉ có nghĩa với bài AI theo dõi được (spec fe-video-analysis §2.2).
  const analyze = item.exercise.supports_ai_tracking === true ? onAnalyzeVideo : undefined;
  // Đổi bài, đổi hàng hay giá trị điền sẵn đổi (lần trước tải xong) thì ô nhập mount lại với giá trị mới.
  const inputKey = `${item.id}:${row.set_no}:${JSON.stringify(prefillText({ row, target, unit }))}`;
  return (
    <View accessibilityLabel={`Hiệp ${row.set_no}`} style={[styles.row, isActive && { backgroundColor: theme.primarySoft }]}>
      <View style={styles.line}>
        <SetNumber row={row} />
        <Cell text={formatTargetSet(target, unit)} />
        <Cell text={formatSetValue(row.previous, unit)} color={theme.textMuted} />
        <TodayCell row={row} unit={unit} onDelete={onDelete} onAnalyzeVideo={analyze} />
      </View>
      {isActive && (
        <SetInputBlock key={inputKey} row={row} target={target} unit={unit} isSaving={isSaving} onConfirm={onConfirm} />
      )}
    </View>
  );
}

export function SetTable({ actionError, ...rowProps }: SetTableProps) {
  const theme = useTheme();
  const { rows } = rowProps.exercise;
  const activeSetNo = rows.find((row) => row.logged === null)?.set_no;
  const loggedCount = rows.filter((row) => row.logged !== null).length;
  return (
    <View style={[styles.card, { backgroundColor: theme.surface }]}>
      <HeaderRow />
      {rows.map((row) => (
        <SetRowView key={row.set_no} row={row} isActive={row.set_no === activeSetNo} {...rowProps} />
      ))}
      <AppText variant="meta" color={theme.textMuted}>
        {`Đã ghi ${loggedCount}/${rows.length} hiệp`}
      </AppText>
      {actionError !== null && <AppText color={theme.flame}>{actionError}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.sm },
  row: { borderRadius: radius.icon, padding: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  today: { flex: 1, justifyContent: 'space-between' },
  // Hai nút icon cùng hàng cách nhau ≥ 8 (frontend-standards §10.2).
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  icon: { minWidth: sizes.touch, minHeight: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});
