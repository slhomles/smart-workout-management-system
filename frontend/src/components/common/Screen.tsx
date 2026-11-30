import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { spacing, useTheme } from '@/styles/theme';

type Props = {
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  header?: ReactNode;
  /** Màn có ô nhập: bọc nội dung trong `KeyboardAvoidingView` để bàn phím không che ô (frontend-standards §10.3). */
  keyboardAvoiding?: boolean;
};

/** Khung màn hình: nền `background`, lề 16, tuỳ chọn cuộn và kéo để tải lại. */
export function Screen({ children, scroll = true, refreshing = false, onRefresh, header, keyboardAvoiding = false }: Props) {
  const theme = useTheme();
  const refresh = onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined;
  const body = scroll ? (
    // "handled": chạm nút khi bàn phím đang mở thì bấm được ngay, không phải chạm hai lần.
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={refresh}
      keyboardShouldPersistTaps={keyboardAvoiding ? 'handled' : undefined}
    >
      {children}
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.fill]}>{children}</View>
  );
  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.background }]}>
      {header}
      {keyboardAvoiding ? <KeyboardFrame>{body}</KeyboardFrame> : body}
    </SafeAreaView>
  );
}

/** Android tự co cửa sổ khi mở bàn phím nên chỉ iOS cần đệm thêm (`padding`). */
function KeyboardFrame({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView
      testID="keyboard-avoiding-view"
      style={styles.fill}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  fill: { flex: 1 },
  content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.section, gap: spacing.section },
});
