// Khung xương phủ lên camera (spec fe-ai-trainer §2.2 "Giai đoạn tracking", "Giai đoạn aligning", §4: viewBox theo
// khung hình và `preserveAspectRatio="xMidYMid slice"` để khớp preview kiểu cover; đoạn bình thường `primary`, đoạn
// sai `flame`). Màu không là tín hiệu duy nhất: lỗi luôn có chữ trên `ViolationBanner` (frontend-standards §10.1).
// Nhận thẳng landmark pixel để dùng chung cho tracking (có lỗi) và căn khung (chưa chấm lỗi, `violations = []`).
import { StyleSheet, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { spacing, useTheme } from '@/styles/theme';
import type { PoseViolation } from '@/types/pose';
import { POSE_RULES, type Landmark } from '@/utils/pose';

import { skeletonSegments } from './skeleton';

const NO_VIOLATIONS: readonly PoseViolation[] = [];

type Props = {
  px: readonly Landmark[];
  width: number;
  height: number;
  isMirrored: boolean;
  violations?: readonly PoseViolation[];
};

export function SkeletonOverlay({ px, width, height, isMirrored, violations = NO_VIOLATIONS }: Props) {
  const theme = useTheme();
  const segments = skeletonSegments(px, violations, { minVisibility: POSE_RULES.min_visibility, width, isMirrored });
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      testID="pose-skeleton"
    >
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
