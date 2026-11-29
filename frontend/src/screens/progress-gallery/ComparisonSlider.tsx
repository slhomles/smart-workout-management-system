/**
 * Thanh trượt so sánh Before/After (spec fe-progress-gallery §2.2 "ComparisonSlider", §4 "Giao diện").
 * Tự dựng bằng View + responder của React Native, không dùng `react-native-image-slider-v2` (spec §6 ý 1).
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  StyleSheet,
  View,
  type AccessibilityActionEvent,
  type AccessibilityActionInfo,
  type DimensionValue,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { AppText, MediaThumb } from '@/components/common';
import { radius, sizes, spacing, useTheme } from '@/styles/theme';

import { DEFAULT_SLIDER_POSITION, positionFromTouch } from './gallery-utils';

type Props = { beforeUri: string | null; afterUri: string | null; initialPosition?: number };

const PERCENT_MAX = 100;
// Ảnh tiến độ chụp dọc 3:4, cùng tỉ lệ ô ảnh ở lưới (spec §4 "Giao diện").
const PHOTO_ASPECT_RATIO = 3 / 4;
const ACTION_STEPS: Record<string, number> = { increment: 10, decrement: -10 };
const SLIDER_ACTIONS: AccessibilityActionInfo[] = [{ name: 'increment' }, { name: 'decrement' }];

/** Trình đọc màn hình chỉnh theo bước 10%, kẹp trong 0–100 (tính trên phần trăm nguyên để không sai số thực). */
function stepPosition(position: number, actionName: string): number {
  const percent = Math.round(position * PERCENT_MAX) + (ACTION_STEPS[actionName] ?? 0);
  return Math.min(PERCENT_MAX, Math.max(0, percent)) / PERCENT_MAX;
}

function useSliderPosition(initialPosition: number) {
  const [position, setPosition] = useState(initialPosition);
  const [width, setWidth] = useState(0);
  const moveTo = (event: GestureResponderEvent) => setPosition(positionFromTouch(event.nativeEvent.locationX, width));
  const frameHandlers = {
    onLayout: (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width),
    onStartShouldSetResponder: () => true,
    onMoveShouldSetResponder: () => true,
    onResponderGrant: moveTo,
    onResponderMove: moveTo,
    onAccessibilityAction: (event: AccessibilityActionEvent) =>
      setPosition((current) => stepPosition(current, event.nativeEvent.actionName)),
  };
  return { position, width, frameHandlers };
}

function SliderPhoto({ uri }: { uri: string | null }) {
  return <MediaThumb uri={uri} size="100%" aspectRatio={PHOTO_ASPECT_RATIO} rounded={radius.hero} fallbackIcon="image-outline" />;
}

function SliderLabel({ text, isLeft }: { text: string; isLeft: boolean }) {
  const theme = useTheme();
  return (
    <View pointerEvents="none" style={[styles.label, isLeft ? styles.labelLeft : styles.labelRight, { backgroundColor: theme.glass }]}>
      <AppText variant="label" color={theme.onPrimary}>
        {text}
      </AppText>
    </View>
  );
}

function SliderHandle({ left }: { left: DimensionValue }) {
  const theme = useTheme();
  return (
    <View pointerEvents="none" style={[styles.handle, { left }]}>
      <View style={[styles.handleLine, { backgroundColor: theme.onPrimary }]} />
      <View style={[styles.handleKnob, { backgroundColor: theme.onPrimary }]}>
        <Ionicons name="swap-horizontal" size={sizes.tabIcon} color={theme.primary} />
      </View>
    </View>
  );
}

export function ComparisonSlider({ beforeUri, afterUri, initialPosition = DEFAULT_SLIDER_POSITION }: Props) {
  const theme = useTheme();
  const { position, width, frameHandlers } = useSliderPosition(initialPosition);
  const cut: DimensionValue = `${position * PERCENT_MAX}%`;
  return (
    <View
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel="Thanh trượt so sánh"
      accessibilityValue={{ min: 0, max: PERCENT_MAX, now: Math.round(position * PERCENT_MAX) }}
      accessibilityActions={SLIDER_ACTIONS}
      style={[styles.frame, { backgroundColor: theme.surfaceMuted }]}
      {...frameHandlers}
    >
      <View pointerEvents="none">
        <SliderPhoto uri={afterUri} />
      </View>
      {/* Ảnh "Trước" giữ nguyên bề rộng khung, chỉ phần bọc ngoài bị cắt, để ảnh không co lại khi kéo. */}
      <View pointerEvents="none" style={[styles.beforeClip, { width: cut }]}>
        <View style={{ width }}>
          <SliderPhoto uri={beforeUri} />
        </View>
      </View>
      <SliderHandle left={cut} />
      <SliderLabel text="Trước" isLeft />
      <SliderLabel text="Sau" isLeft={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: PHOTO_ASPECT_RATIO, borderRadius: radius.hero, overflow: 'hidden' },
  beforeClip: { position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' },
  // Vùng tay kéo rộng bằng vùng chạm tối thiểu, căn giữa vào vị trí cắt.
  handle: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: sizes.touch,
    marginLeft: -sizes.touch / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Vạch dọc dùng bước khoảng cách nhỏ nhất của theme làm bề rộng, không thêm số pixel rời.
  handleLine: { position: 'absolute', top: 0, bottom: 0, width: spacing.xs },
  handleKnob: {
    width: sizes.touch,
    height: sizes.touch,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    position: 'absolute',
    top: spacing.md,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  labelLeft: { left: spacing.md },
  labelRight: { right: spacing.md },
});
