// Gallery ảnh động + ảnh người thật, tải lười slide đang xem (spec fe-exercise-gallery-rich §2.1–§2.3; ảnh mẫu pro-dark 03).
import { Ionicons } from '@expo/vector-icons';
import { memo, useCallback, useMemo, useState, type ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppText, Chip, MediaThumb, type IconName } from '@/components/common';
import { useMediaUrl } from '@/hooks/exercise-wiki/useMediaUrl';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { ExerciseMedia } from '@/types/exercise-wiki';

import { buildExerciseGallery, type GallerySlide } from './media-gallery';

// Spec fe-exercise-wiki §2.2 "Màn chi tiết": media tỉ lệ 4/3, phủ hết chiều ngang.
export const GALLERY_ASPECT_RATIO = 4 / 3;
// Chiều cao cố định của hàng tab + chỉ báo (chỉ hiện khi >= 2 slide) để T05 tính chiều cao khung media của DetailSheet.
export const GALLERY_TABS_HEIGHT = sizes.touch + spacing.md * 2;

type Props = {
  media: ExerciseMedia[];
  aspectRatio?: number;
};

type GalleryNavButtonProps = {
  label: string;
  icon: IconName;
  side: 'left' | 'right';
  onPress: () => void;
};

type GalleryTabProps = {
  slide: GallerySlide;
  slideIndex: number;
  isSelected: boolean;
  onSelect: (slideIndex: number) => void;
};

type GalleryTabsProps = {
  slides: GallerySlide[];
  index: number;
  onSelect: (slideIndex: number) => void;
};

function useGalleryIndex(count: number) {
  const [activeIndex, setActiveIndex] = useState(0);
  const index = activeIndex < count ? activeIndex : 0;

  const select = useCallback((nextIndex: number) => setActiveIndex(nextIndex), []);
  const next = useCallback(() => setActiveIndex((curr) => ((curr < count ? curr : 0) + 1) % count), [count]);
  const prev = useCallback(() => setActiveIndex((curr) => ((curr < count ? curr : 0) - 1 + count) % count), [count]);

  return { index, select, next, prev };
}

function GalleryNavButton({ label, icon, side, onPress }: GalleryNavButtonProps): ReactElement {
  const theme = useTheme();
  const sideStyle = side === 'left' ? styles.navLeft : styles.navRight;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={spacing.xs}
      style={({ pressed }) => [
        styles.navButton,
        sideStyle,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? opacity.pressed : 1,
        },
      ]}
    >
      <Ionicons name={icon} size={sizes.tabIcon} color={theme.text} />
    </Pressable>
  );
}

const GalleryTab = memo(function GalleryTab({ slide, slideIndex, isSelected, onSelect }: GalleryTabProps) {
  return <Chip label={slide.label} selected={isSelected} onPress={() => onSelect(slideIndex)} />;
});

function GalleryTabs({ slides, index, onSelect }: GalleryTabsProps): ReactElement {
  const theme = useTheme();
  return (
    <View style={styles.tabsRow}>
      <FlatList
        testID="gallery-tabs"
        horizontal
        style={styles.tabsList}
        data={slides}
        keyExtractor={(slide) => slide.media_id}
        renderItem={({ item, index: slideIndex }) => (
          <GalleryTab slide={item} slideIndex={slideIndex} isSelected={slideIndex === index} onSelect={onSelect} />
        )}
        extraData={index}
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.tabsContent}
      />
      <AppText variant="meta" color={theme.textMuted}>
        {`${index + 1} / ${slides.length}`}
      </AppText>
    </View>
  );
}

export function ExerciseMediaGallery({ media, aspectRatio = GALLERY_ASPECT_RATIO }: Props): ReactElement {
  const slides = useMemo(() => buildExerciseGallery(media), [media]);
  const { index, select, next, prev } = useGalleryIndex(slides.length);
  // Chỉ tải URL của đúng slide đang xem để tiết kiệm băng thông và giữ pass FEWIKI-13 (spec §2.3).
  const uri = useMediaUrl(slides[index]?.media_id ?? null);
  const hasControls = slides.length >= 2;

  return (
    <View testID="exercise-media-gallery">
      <View style={styles.stage}>
        <MediaThumb uri={uri} size="100%" aspectRatio={aspectRatio} rounded={0} />
        {hasControls && <GalleryNavButton label="Ảnh trước" icon="chevron-back" side="left" onPress={prev} />}
        {hasControls && <GalleryNavButton label="Ảnh sau" icon="chevron-forward" side="right" onPress={next} />}
      </View>
      {hasControls && <GalleryTabs slides={slides} index={index} onSelect={select} />}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    position: 'relative',
  },
  navButton: {
    position: 'absolute',
    top: '50%',
    marginTop: -sizes.touch / 2,
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navLeft: {
    left: spacing.md,
  },
  navRight: {
    right: spacing.md,
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: GALLERY_TABS_HEIGHT,
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  tabsList: {
    flex: 1,
  },
  tabsContent: {
    gap: spacing.sm,
    alignItems: 'center',
  },
});
