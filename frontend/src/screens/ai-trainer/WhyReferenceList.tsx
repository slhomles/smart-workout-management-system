// Danh sách tài liệu tham khảo của tấm "Vì sao?" (spec fe-ai-trainer-ux-v3 §2.6).
// Tách file riêng khỏi `WhyPanel` (chứa `ScrollView`) vì số mục nhỏ (≤ 5) và để tuân thủ frontend-standards §10.6.
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { spacing, useTheme } from '@/styles/theme';

import type { WhyReference } from './why-format';

type Props = { references: readonly WhyReference[] };

export function WhyReferenceList({ references }: Props) {
  const theme = useTheme();
  return (
    <View style={styles.list}>
      {references.map((ref, index) => (
        <View
          key={`${ref.refId}-${index}`}
          style={[styles.item, index > 0 && { borderTopColor: theme.divider, borderTopWidth: 1, paddingTop: spacing.sm }]}
        >
          <AppText variant="body">{ref.year !== null ? `${ref.title} (${ref.year})` : ref.title}</AppText>
          <AppText variant="meta" color={theme.textMuted}>
            {ref.claim}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  item: { gap: spacing.xs },
});
