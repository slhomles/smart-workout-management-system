// Camera phủ toàn màn và lớp phủ theo giai đoạn (spec fe-ai-trainer §2.2 "aligning", "tracking", "summary",
// "Bỏ kết quả"; §4: nút tròn mờ "Quay lại", "Đổi camera" ở trên, trong vùng an toàn).
import { useCallback } from 'react';
import { Platform, Share, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PoseCamera } from '@/screens/ai-trainer/camera';
import { spacing, useTheme } from '@/styles/theme';
import type { PoseFrame } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { AiSummary } from './AiSummary';
import { AligningOverlay } from './AligningOverlay';
import type { PoseDelegateKind } from './camera/pose-camera-config';
import type { PoseDelegateControl } from './camera/usePoseDelegate';
import { ConfirmDiscard } from './ConfirmDiscard';
import type { EngineProfileConfig } from './engine-profile';
import { PerfHud } from './perf/PerfHud';
import { usePerfProbe, type PerfProbe } from './perf/usePerfProbe';
import { RoundIconButton } from './RoundIconButton';
import { TrackingOverlay } from './TrackingOverlay';
import type { SessionTarget } from './trainer-access';
import { needsDiscardConfirm, type TrainerFlow } from './useTrainerFlow';

type Props = {
  flow: TrainerFlow;
  mistakes: readonly ExerciseMistake[];
  /** Hiệp sẽ ghi (chế độ hiệp); `null` ở chế độ tự do. */
  session: SessionTarget | null;
  delegate: PoseDelegateControl;
  engine: Readonly<EngineProfileConfig>;
  isPerf: boolean;
  onCameraError: (message: string) => void;
  onBack: () => void;
};

type LeaveActions = { requestBack: () => void; requestRetry: () => void; discard: () => void };

/** "Quay lại"/"Tập lại" qua khung xác nhận khi còn kết quả chưa lưu (spec §2.2 "Bỏ kết quả"). */
function leaveActions(flow: TrainerFlow, onBack: () => void): LeaveActions {
  return {
    requestBack: () => (needsDiscardConfirm(flow) ? flow.askDiscard('back') : onBack()),
    requestRetry: () => flow.askDiscard('retry'),
    discard: () => {
      if (flow.confirm === 'retry') {
        flow.restartAligning();
        return;
      }
      flow.cancelDiscard();
      onBack();
    },
  };
}

type OverlayProps = Pick<Props, 'flow' | 'mistakes' | 'session'> & {
  leave: LeaveActions;
  onSharePerf?: () => void;
};

function sharePerfReport(
  buildReport: PerfProbe['buildReport'],
  engine: Readonly<EngineProfileConfig>,
  delegate: PoseDelegateKind,
): void {
  const report = buildReport({
    createdAt: new Date().toISOString(),
    platform: Platform.OS,
    profile: engine.profile,
    delegate,
    modelVariant: engine.modelVariant,
  });
  void Share.share({ message: JSON.stringify(report, null, 2) }).catch(() => undefined);
}

function PhaseOverlay({ flow, mistakes, session, leave, onSharePerf }: OverlayProps) {
  if (flow.phase === 'summary' && flow.result !== null) {
    return (
      <AiSummary
        result={flow.result}
        holdMs={flow.holdMs}
        mistakes={mistakes}
        slug={flow.slug}
        rule={flow.rule}
        session={session}
        onRetry={leave.requestRetry}
        onBack={leave.requestBack}
        onSetSaved={flow.markSaved}
        onSharePerf={onSharePerf}
      />
    );
  }
  if (flow.phase === 'tracking' && flow.tracking !== null) {
    return (
      <TrackingOverlay
        snapshot={flow.tracking}
        holdMs={flow.holdMs}
        bannerCode={flow.bannerCode}
        mistakes={mistakes}
        isMirrored={flow.facing === 'front'}
        isMissingViVoice={flow.isMissingViVoice}
        onStop={flow.stop}
      />
    );
  }
  return (
    <AligningOverlay
      alignment={flow.alignment}
      view={flow.view}
      preview={flow.preview}
      isMirrored={flow.facing === 'front'}
      isStalled={flow.isPoseStalled}
      onRetry={flow.restartAligning}
    />
  );
}

function TopBar({ flow, onBack }: Pick<Props, 'flow' | 'onBack'>) {
  const insets = useSafeAreaInsets();
  const muteIcon = flow.isMuted ? 'volume-mute-outline' : 'volume-high-outline';
  const muteLabel = flow.isMuted ? 'Bật tiếng' : 'Tắt tiếng';
  return (
    <View style={[styles.topBar, { top: insets.top + spacing.lg }]} pointerEvents="box-none">
      <RoundIconButton icon="chevron-back" label="Quay lại" isOnCamera onPress={onBack} />
      {flow.isActive && (
        <View style={styles.rightActions} pointerEvents="box-none">
          {flow.isSpeechAvailable && (
            <RoundIconButton
              icon={muteIcon}
              label={muteLabel}
              isOnCamera
              accessibilityState={{ checked: flow.isMuted }}
              onPress={flow.toggleMute}
            />
          )}
          <RoundIconButton icon="camera-reverse-outline" label="Đổi camera" isOnCamera onPress={flow.toggleFacing} />
        </View>
      )}
    </View>
  );
}

export function LiveView({ flow, mistakes, session, delegate, engine, isPerf, onCameraError, onBack }: Props) {
  const theme = useTheme();
  const leave = leaveActions(flow, onBack);
  const perf = usePerfProbe({
    isEnabled: isPerf,
    epoch: flow.alignEpoch,
    readySinceMs: flow.alignment.ready_since_ms,
  });
  const { handleFrame } = flow;
  const { reportFirstResult, reportDetectorError } = delegate;
  const { measureFrame, buildReport } = perf;

  const handlePose = useCallback(
    (frame: PoseFrame) => {
      reportFirstResult();
      measureFrame(frame, handleFrame);
    },
    [reportFirstResult, measureFrame, handleFrame],
  );

  const handleDetectorError = useCallback(
    (message: string) => {
      if (!reportDetectorError()) onCameraError(message);
    },
    [reportDetectorError, onCameraError],
  );

  const handleSharePerf = useCallback(
    () => sharePerfReport(buildReport, engine, delegate.delegate),
    [buildReport, engine, delegate.delegate],
  );

  return (
    <View style={[styles.fill, { backgroundColor: theme.background }]}>
      <PoseCamera
        key={delegate.cameraKey}
        facing={flow.facing}
        isActive={flow.isActive}
        delegate={delegate.delegate}
        useFormat={engine.useCameraFormat}
        onPose={handlePose}
        onError={onCameraError}
        onDetectorError={handleDetectorError}
        onInference={isPerf ? perf.onInference : undefined}
      />
      <PhaseOverlay
        flow={flow}
        mistakes={mistakes}
        session={session}
        leave={leave}
        onSharePerf={isPerf ? handleSharePerf : undefined}
      />
      <TopBar flow={flow} onBack={leave.requestBack} />
      {isPerf && flow.isActive && (
        <PerfHud
          snapshot={perf.snapshot}
          meta={{
            profile: engine.profile,
            delegate: delegate.delegate,
            modelVariant: engine.modelVariant,
            formatLabel: perf.formatLabel,
          }}
        />
      )}
      {flow.confirm !== null && <ConfirmDiscard onDiscard={leave.discard} onStay={flow.cancelDiscard} />}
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
  rightActions: {
    flexDirection: 'row',
    gap: spacing.md,
  },
});
