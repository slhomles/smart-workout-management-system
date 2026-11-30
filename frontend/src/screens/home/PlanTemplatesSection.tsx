import { memo } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText, EmptyState, HeroCard, SectionHeader } from '@/components/common';
import { useClonePlanTemplate } from '@/hooks/workout/useClonePlanTemplate';
import { usePlanTemplates } from '@/hooks/workout/usePlanTemplates';
import { spacing, useTheme } from '@/styles/theme';
import type { PlanTemplate } from '@/types/workout';

import { templateStats } from './home-logic';
import { QueryStates } from './QueryStates';

// Thẻ chiếm phần lớn bề ngang để lộ mép thẻ kế tiếp, báo hiệu vuốt ngang được (ảnh mẫu 01).
const CARD_WIDTH_RATIO = 0.82;

type CarouselProps = { templates: PlanTemplate[]; onUse: (templateId: string) => void };
type CardProps = { template: PlanTemplate; isOrange: boolean; width: number; onUse: (templateId: string) => void };

const TemplateCard = memo(function TemplateCard({ template, isOrange, width, onUse }: CardProps) {
  return (
    <View style={{ width }}>
      <HeroCard
        tag={template.difficulty?.name}
        title={template.name}
        stats={templateStats(template)}
        ctaLabel="Dùng giáo án"
        onPress={() => onUse(template.id)}
        tone={isOrange ? 'orange' : 'blue'}
      />
    </View>
  );
});

/** Danh sách từ API nên dùng `FlatList` ngang, item `React.memo` (frontend-standards §10.6). */
function TemplateCarousel({ templates, onUse }: CarouselProps) {
  const { width } = useWindowDimensions();
  if (templates.length === 0) return <EmptyState title="Chưa có giáo án mẫu" icon="albums-outline" />;
  return (
    <FlatList
      testID="plan-template-list"
      horizontal
      data={templates}
      keyExtractor={(template) => template.id}
      renderItem={({ item, index }) => (
        <TemplateCard template={item} isOrange={index % 2 === 1} width={width * CARD_WIDTH_RATIO} onUse={onUse} />
      )}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.carousel}
    />
  );
}

/** "Giáo án mẫu": băng chuyền `HeroCard`, nút "Dùng giáo án" nhân bản giáo án (ảnh mẫu 01, 07; spec §2.2 ý 5). */
export function PlanTemplatesSection() {
  const theme = useTheme();
  const templates = usePlanTemplates();
  const cloning = useClonePlanTemplate();
  return (
    <View testID="plan-templates-section" style={styles.section}>
      <SectionHeader title="Giáo án mẫu" />
      <QueryStates query={templates}>
        {(page) => <TemplateCarousel templates={page.data} onUse={cloning.clone} />}
      </QueryStates>
      {cloning.error && (
        <AppText variant="meta" color={theme.flame} accessibilityRole="alert">
          {cloning.error}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  carousel: { gap: spacing.md },
});
