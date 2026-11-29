// Camera phủ toàn màn và lớp phủ theo giai đoạn (spec fe-ai-trainer §2.2 "aligning", "tracking", "summary";
// §4: nút tròn mờ "Quay lại", "Đổi camera" ở trên, trong vùng an toàn).
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PoseCamera } from '@/screens/ai-trainer/camera';
import { spacing, useTheme } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { AiSummary } from './AiSummary';
import { AligningOverlay } from './AligningOverlay';
import { RoundIconButton } from './RoundIconButton';
import { TrackingOverlay } from './TrackingOverlay';
import type { TrainerFlow } from './useTrainerFlow';

type Props = {
  flow: TrainerFlow;
  mistakes: readonly ExerciseMistake[];
  onCameraError: (message: string) => void;
  onBack: () => void;
};

function PhaseOverlay({ flow, mistakes }: Pick<Props, 'flow' | 'mistakes'>) {
  if (flow.phase === 'summary' && flow.result !== null) return <AiSummary result={flow.result} />;
  if (flow.phase === 'tracking' && flow.tracking !== null) {
    return (
      <TrackingOverlay
        snapshot={flow.tracking}
        mistakes={mistakes}
        isMirrored={flow.facing === 'front'}
        onStop={flow.stop}
      />
    );
  }
  return <AligningOverlay alignment={flow.alignment} />;
}

function TopBar({ flow, onBack }: Pick<Props, 'flow' | 'onBack'>) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.topBar, { top: insets.top + spacing.lg }]} pointerEvents="box-none">
      <RoundIconButton icon="chevron-back" label="Quay lại" isOnCamera onPress={onBack} />
      {flow.isActive && (
        <RoundIconButton icon="camera-reverse-outline" label="Đổi camera" isOnCamera onPress={flow.toggleFacing} />
      )}
    </View>
  );
}

export function LiveView({ flow, mistakes, onCameraError, onBack }: Props) {
  const theme = useTheme();
  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <PoseCamera facing={flow.facing} isActive={flow.isActive} onPose={flow.handleFrame} onError={onCameraError} />
      <PhaseOverlay flow={flow} mistakes={mistakes} />
      <TopBar flow={flow} onBack={onBack} />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  topBar: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
});
