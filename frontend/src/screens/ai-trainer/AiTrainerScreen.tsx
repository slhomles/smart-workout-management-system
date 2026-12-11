// Màn Camera AI `/ai-trainer/{slug}` (spec fe-ai-trainer §2.1, §2.2; ảnh mẫu 09, 10). Các lớp chặn lần lượt:
// quyền (`useMe`) → bài tập (`useExerciseDetail`, luật tư thế) → buổi tập (chỉ chế độ hiệp) → các giai đoạn
// `intro` → `camera` → `aligning` → `tracking` → `summary` (`useTrainerFlow`). Mỗi lớp là một component riêng
// để query của lớp sau chỉ chạy khi lớp trước cho qua (thiếu quyền thì không gọi API bài tập, buổi tập).
import { router, useLocalSearchParams } from 'expo-router';

import { useMe } from '@/hooks/auth/useMe';
import { useExerciseDetail } from '@/hooks/exercise-wiki/useExerciseDetail';
import { useWorkoutSession } from '@/hooks/workout/useWorkoutSession';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import { canUseAiTrainer, getPoseRules, type ExerciseRule } from '@/utils/pose';

import { usePoseDelegate } from './camera/usePoseDelegate';
import { CameraStage } from './CameraStage';
import { getEngineProfileConfig } from './engine-profile';
import { useKeepAwake } from './feedback/useKeepAwake';
import { IntroView } from './IntroView';
import {
  accessDenialMessage,
  isSessionMode,
  parseTrainerTuning,
  resolveSessionTarget,
  type SessionTarget,
  type TrainerParams,
  type TrainerTuning,
} from './trainer-access';
import { BlockedView, QueryStatusView, type NotFoundView } from './TrainerStatusViews';
import { useTrainerFlow } from './useTrainerFlow';

// Mã đã đăng ký ở Claude_api_respone.md §10.3; thông điệp theo spec §2.2.
const EXERCISE_NOT_FOUND: NotFoundView = { code: 'exercise_not_found', title: 'Không tìm thấy bài tập' };
const SESSION_NOT_FOUND: NotFoundView = { code: 'workout_session_not_found', title: 'Không tìm thấy buổi tập' };
const UNSUPPORTED_MESSAGE = 'Bài này chưa hỗ trợ AI chỉnh tư thế';

type FlowProps = { detail: ExerciseDetail; rule: ExerciseRule; target: SessionTarget | null; tuning: TrainerTuning };

function goBack(): void {
  router.back();
}

function TrainerFlowView({ detail, rule, target, tuning }: FlowProps) {
  const engine = getEngineProfileConfig(tuning.profile);
  const flow = useTrainerFlow(rule, { profile: tuning.profile, mistakes: detail.mistakes, slug: detail.slug });
  const isCameraRunning = flow.phase === 'aligning' || flow.phase === 'tracking';
  // Giữ sáng màn hình trong camera/căn khung/đang tập; tắt khi sang tổng kết hoặc unmount (spec fe-ai-trainer-ux-v3 §2.2).
  useKeepAwake(flow.phase === 'camera' || isCameraRunning);
  // Nạp lựa chọn delegate ngay từ giai đoạn intro để sẵn sàng trước khi mount camera (spec fe-pose-engine-v3 §2.5).
  const delegate = usePoseDelegate({ profile: tuning.profile, override: tuning.delegateOverride, isCameraRunning });
  if (flow.phase === 'intro') return <IntroView detail={detail} rule={rule} target={target} onStart={flow.start} />;
  return (
    <CameraStage
      flow={flow}
      mistakes={detail.mistakes}
      session={target}
      delegate={delegate}
      engine={engine}
      isPerf={tuning.isPerf}
      onBack={goBack}
    />
  );
}

type SessionGateProps = Omit<FlowProps, 'target'> & { sessionId: string; sessionExerciseId: string; slug: string };

/** Chế độ hiệp: bài phải có trong buổi, đúng slug, buổi còn đang tập (spec §2.2 "Chế độ hiệp"). */
function SessionGate({ sessionId, sessionExerciseId, slug, detail, rule, tuning }: SessionGateProps) {
  const session = useWorkoutSession(sessionId);
  if (session.data === undefined) return <QueryStatusView query={session} notFound={SESSION_NOT_FOUND} />;
  const check = resolveSessionTarget(session.data, sessionExerciseId, slug);
  if (check.target === null) return <BlockedView title={check.message} icon="search-outline" />;
  return <TrainerFlowView detail={detail} rule={rule} target={check.target} tuning={tuning} />;
}

function ExerciseGate({ params }: { params: TrainerParams }) {
  const detail = useExerciseDetail(params.slug);
  if (detail.data === undefined) return <QueryStatusView query={detail} notFound={EXERCISE_NOT_FOUND} />;
  // Bài phải vừa bật cờ AI vừa có luật tư thế (frontend-standards §8.3).
  const rule = canUseAiTrainer(detail.data) ? getPoseRules(detail.data.slug) : null;
  if (rule === null) return <BlockedView title={UNSUPPORTED_MESSAGE} icon="body-outline" />;
  const tuning = parseTrainerTuning(params);
  const { session_id, session_exercise_id } = params;
  if (session_id && session_exercise_id) {
    return (
      <SessionGate
        sessionId={session_id}
        sessionExerciseId={session_exercise_id}
        slug={params.slug}
        detail={detail.data}
        rule={rule}
        tuning={tuning}
      />
    );
  }
  return <TrainerFlowView detail={detail.data} rule={rule} target={null} tuning={tuning} />;
}

export default function AiTrainerScreen() {
  const params = useLocalSearchParams<TrainerParams>();
  const me = useMe();
  if (me.data === undefined) return <QueryStatusView query={me} />;
  // Ẩn/hiện chỉ theo `me.permissions` (doc 04 §7 ý 7).
  const denial = accessDenialMessage(me.data.permissions, isSessionMode(params));
  if (denial !== null) return <BlockedView title={denial} />;
  return <ExerciseGate params={params} />;
}
