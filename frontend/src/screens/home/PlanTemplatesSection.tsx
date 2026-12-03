import { memo, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppText, EmptyState, SectionHeader } from '@/components/common';
import { useClonePlanTemplate } from '@/hooks/workout/useClonePlanTemplate';
import { usePlanTemplates } from '@/hooks/workout/usePlanTemplates';
import { spacing, useTheme } from '@/styles/theme';
import type { PlanTemplate } from '@/types/workout';

import { templateStats } from './home-logic';
import { PlanCardPro } from './PlanCardPro';
import { QueryStates } from './QueryStates';

// Thẻ chiếm phần lớn bề ngang để lộ mép thẻ kế tiếp, báo hiệu vuốt ngang được (ảnh mẫu 02-fitai-workouts).
const CARD_WIDTH_RATIO = 0.82;

type CarouselProps = {
  templates: PlanTemplate[];
  pendingId: string | null;
  onUse: (templateId: string) => void;
};

type CardProps = {
  template: PlanTemplate;
  width: number;
  pendingId: string | null;
  onUse: (templateId: string) => void;
};

const TemplateCard = memo(function TemplateCard({ template, width, pendingId, onUse }: CardProps) {
  const isPending = pendingId !== null;
  const pills = templateStats(template).map((stat) => stat.value);
  return (
    <View style={{ width }}>
      <PlanCardPro
        testID={`plan-template-card-${template.id}`}
        title={template.name}
        subtitle={template.description ?? undefined}
        difficultyRank={template.difficulty?.rank}
        tag={template.difficulty?.name.toUpperCase()}
        pills={pills}
        actionLabel="Dùng giáo án"
        actionIcon="add-circle-outline"
        loading={isPending && pendingId === template.id}
        disabled={isPending}
        onPress={() => onUse(template.id)}
      />
    </View>
  );
});

/** Danh sách từ API nên dùng `FlatList` ngang, item `React.memo` (frontend-standards §10.6). */
function TemplateCarousel({ templates, pendingId, onUse }: CarouselProps) {
  const { width } = useWindowDimensions();
  if (templates.length === 0) return <EmptyState title="Chưa có giáo án mẫu" icon="albums-outline" />;
  const cardWidth = width * CARD_WIDTH_RATIO;
  return (
    <FlatList
      testID="plan-template-list"
      horizontal
      data={templates}
      extraData={pendingId}
      keyExtractor={(template) => template.id}
      renderItem={({ item }) => (
        <TemplateCard template={item} width={cardWidth} pendingId={pendingId} onUse={onUse} />
      )}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.carousel}
    />
  );
}

/** "Giáo án mẫu": băng chuyền `PlanCardPro`, nút "Dùng giáo án" nhân bản giáo án (ảnh mẫu 02-fitai-workouts). */
export function PlanTemplatesSection() {
  const theme = useTheme();
  const templates = usePlanTemplates();
  const cloning = useClonePlanTemplate();
  const [pendingId, setPendingId] = useState<string | null>(null);

  const handleUse = (templateId: string) => {
    if (cloning.isPending) return;
    setPendingId(templateId);
    cloning.clone(templateId);
  };

  return (
    <View testID="plan-templates-section" style={styles.section}>
      <SectionHeader title="Giáo án mẫu" />
      <QueryStates query={templates}>
        {(page) => (
          <TemplateCarousel
            templates={page.data}
            pendingId={cloning.isPending ? pendingId : null}
            onUse={handleUse}
          />
        )}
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
