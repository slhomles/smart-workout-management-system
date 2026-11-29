// Khung xương phủ lên camera (spec fe-ai-trainer §2.2 "Giai đoạn tracking", §4: viewBox theo khung hình và
// `preserveAspectRatio="xMidYMid slice"` để khớp preview kiểu cover; đoạn bình thường `primary`, đoạn sai `flame`).
// Màu không là tín hiệu duy nhất: lỗi luôn có chữ trên `ViolationBanner` (frontend-standards §10.1).
import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { spacing, useTheme } from '@/styles/theme';
import { POSE_RULES } from '@/utils/pose';

import { skeletonSegments } from './skeleton';
import type { TrackingSnapshot } from './trainer-engine';

type Props = { snapshot: TrackingSnapshot; isMirrored: boolean };

export function SkeletonOverlay({ snapshot, isMirrored }: Props) {
  const theme = useTheme();
  const { px, frame, width, height } = snapshot;
  const segments = skeletonSegments(px, frame.violations, { minVisibility: POSE_RULES.min_visibility, width, isMirrored });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice">
        {segments.map((segment) => (
          <Line
            key={segment.key}
            x1={segment.x1}
            y1={segment.y1}
            x2={segment.x2}
            y2={segment.y2}
            stroke={segment.is_violation ? theme.flame : theme.primary}
            strokeWidth={spacing.sm}
            strokeLinecap="round"
          />
        ))}
      </Svg>
    </View>
  );
}
