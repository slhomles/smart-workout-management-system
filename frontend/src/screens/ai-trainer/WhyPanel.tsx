// Tấm modal "Vì sao?" giải thích nguồn gốc ngưỡng tư thế của một lỗi ở màn tổng kết
// (spec fe-ai-trainer-ux-v3 §2.6; theo mẫu `ConfirmDiscard.tsx`, frontend-standards §10.1–§10.4).
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import { SecondaryButton } from './SecondaryButton';
import type { WhyInfo } from './why-format';
import { WhyReferenceList } from './WhyReferenceList';

const NO_SOURCE_MESSAGE = 'Chưa có nguồn';
const DRAFT_LABEL = 'Chưa duyệt';

type Props = {
  title: string;
  info: WhyInfo | null;
  onClose: () => void;
};

function WhyDetails({ info }: { info: WhyInfo }) {
  const theme = useTheme();
  return (
    <View style={styles.sections}>
      <View style={styles.section}>
        <AppText variant="itemTitle">Góc đo và ngưỡng</AppText>
        <AppText>{info.measurementLine}</AppText>
      </View>
      <View style={styles.section}>
        <AppText variant="itemTitle">Định nghĩa góc</AppText>
        <AppText color={theme.textMuted}>{info.angleDefinition}</AppText>
      </View>
      <View style={styles.section}>
        <AppText variant="itemTitle">Bằng chứng và sai số</AppText>
        <AppText>{`Mức bằng chứng: ${info.evidenceLabel}`}</AppText>
        <AppText color={theme.textMuted}>{`Sai số đo (MAE): ${info.maeText}`}</AppText>
      </View>
      <View style={styles.section}>
        <AppText variant="itemTitle">Tài liệu tham khảo</AppText>
        <WhyReferenceList references={info.references} />
      </View>
    </View>
  );
}

export function WhyPanel({ title, info, onClose }: Props) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const paddingTop = insets.top + spacing.lg + sizes.touch;
  const paddingBottom = insets.bottom + spacing.lg;

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.backdrop, { backgroundColor: theme.scrim, paddingTop, paddingBottom }]}
      accessibilityViewIsModal
    >
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.header}>
          <AppText variant="title" accessibilityRole="header" style={styles.title}>
            {title}
          </AppText>
          {info !== null && info.isDraft && (
            <View style={[styles.draftBadge, { backgroundColor: theme.tagPeach }]}>
              <AppText variant="label" color={theme.onTag}>
                {DRAFT_LABEL}
              </AppText>
            </View>
          )}
        </View>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
          {info === null ? <AppText color={theme.textMuted}>{NO_SOURCE_MESSAGE}</AppText> : <WhyDetails info={info} />}
        </ScrollView>
        <SecondaryButton label="Đóng" onPress={onClose} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { justifyContent: 'center', paddingHorizontal: spacing.lg },
  card: { maxHeight: '88%', borderRadius: radius.hero, borderWidth: 1, padding: spacing.xl, gap: spacing.lg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  title: { flex: 1 },
  draftBadge: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  scroll: { flexGrow: 0 },
  scrollContent: { gap: spacing.md },
  sections: { gap: spacing.md },
  section: { gap: spacing.xs },
});
