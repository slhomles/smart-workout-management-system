// Giai đoạn `camera` (spec fe-ai-trainer §2.2 "Giai đoạn camera"): xin quyền, mở camera, lỗi camera.
// `useCameraAccess` chỉ mount sau khi bấm "Bắt đầu tập với AI" vì nó xin quyền ngay khi mount.
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText, ErrorState, GradientButton, Screen } from '@/components/common';
import { useCameraAccess, type CameraAccess } from '@/screens/ai-trainer/camera';
import { OutlineButton } from '@/screens/workout/WorkoutButtons';
import { spacing } from '@/styles/theme';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import type { PoseDelegateControl } from './camera/usePoseDelegate';
import type { EngineProfileConfig } from './engine-profile';
import { LiveView } from './LiveView';
import { RoundIconButton } from './RoundIconButton';
import type { SessionTarget } from './trainer-access';
import { LoadingView } from './TrainerStatusViews';
import type { TrainerFlow } from './useTrainerFlow';

const CAMERA_DENIED_MESSAGE = 'Cần quyền camera để AI đếm rep và chỉnh tư thế';
const CAMERA_ERROR_MESSAGE = 'Không mở được camera';
const CAMERA_WEB_UNSUPPORTED_MESSAGE = 'Camera AI realtime chỉ hỗ trợ trên ứng dụng điện thoại';

type Props = {
  flow: TrainerFlow;
  mistakes: readonly ExerciseMistake[];
  /** Hiệp sẽ ghi (chế độ hiệp); `null` ở chế độ tự do. */
  session: SessionTarget | null;
  delegate: PoseDelegateControl;
  engine: Readonly<EngineProfileConfig>;
  isPerf: boolean;
  onBack: () => void;
};

function CameraDenied({ access, onBack }: { access: CameraAccess; onBack: () => void }) {
  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <RoundIconButton icon="chevron-back" label="Quay lại" onPress={onBack} />
      </View>
      <View style={styles.center}>
        <AppText variant="itemTitle" align="center">
          {CAMERA_DENIED_MESSAGE}
        </AppText>
      </View>
      <View style={styles.actions}>
        <GradientButton label="Cấp quyền camera" onPress={() => void access.request()} />
        <OutlineButton label="Mở cài đặt" onPress={access.openSettings} />
      </View>
    </Screen>
  );
}

function CameraWebUnsupported({ onBack }: { onBack: () => void }) {
  return (
    <Screen scroll={false}>
      <View style={styles.header}>
        <RoundIconButton icon="chevron-back" label="Quay lại" onPress={onBack} />
      </View>
      <View style={styles.center}>
        <AppText variant="itemTitle" align="center">
          {CAMERA_WEB_UNSUPPORTED_MESSAGE}
        </AppText>
      </View>
      <View style={styles.actions}>
        <OutlineButton label="Quay lại" onPress={onBack} />
      </View>
    </Screen>
  );
}

export function CameraStage({ flow, mistakes, session, delegate, engine, isPerf, onBack }: Props) {
  const access = useCameraAccess();
  const [hasCameraError, setHasCameraError] = useState(false);
  const isGranted = access.status === 'granted';
  const { phase, restartAligning } = flow;

  useEffect(() => {
    // Vừa có quyền thì vào căn chỉnh với phiên mới (spec §2.2: `granted` → render `PoseCamera`, sang `aligning`).
    if (isGranted && phase === 'camera') restartAligning();
  }, [isGranted, phase, restartAligning]);

  // Không hiện thông điệp gốc của thư viện camera (tiếng Anh, có thể lộ chi tiết thiết bị).
  const handleCameraError = useCallback(() => setHasCameraError(true), []);
  const retryCamera = () => {
    setHasCameraError(false);
    restartAligning();
  };

  if (Platform.OS === 'web') return <CameraWebUnsupported onBack={onBack} />;
  if (access.status === 'checking') return <LoadingView />;
  if (!isGranted) return <CameraDenied access={access} onBack={onBack} />;
  if (hasCameraError) {
    return (
      <Screen>
        <ErrorState message={CAMERA_ERROR_MESSAGE} onRetry={retryCamera} />
      </Screen>
    );
  }
  if (!delegate.isReady) return <LoadingView />;
  return (
    <LiveView
      flow={flow}
      mistakes={mistakes}
      session={session}
      delegate={delegate}
      engine={engine}
      isPerf={isPerf}
      onCameraError={handleCameraError}
      onBack={onBack}
    />
  );
}

const styles = StyleSheet.create({
  header: { paddingTop: spacing.sm, flexDirection: 'row' },
  center: { flex: 1, justifyContent: 'center' },
  actions: { gap: spacing.md },
});
