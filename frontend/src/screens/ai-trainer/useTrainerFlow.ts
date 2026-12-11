/**
 * Giai đoạn của màn AI (spec fe-ai-trainer §2.1: `intro` → `camera` → `aligning` → `tracking` → `summary`).
 * Bộ xử lý khung (`TrainerEngine`) nằm trong ref vì khung về liên tục từ camera; state chỉ giữ cái cần vẽ.
 * Tổng kết (`result`), khung xác nhận "Bỏ kết quả" (`confirm`) và cờ đã lưu hiệp (`isSaved`) cùng nằm trong
 * state để "Tập lại" (về `aligning` với phiên mới) xoá sạch chúng một lần.
 */
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Vibration } from 'react-native';

import type { PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseMistake } from '@/types/exercise-wiki';
import { toPixelLandmarks, type ExerciseRule, type Landmark } from '@/utils/pose';

import type { AlignmentState } from './alignment';
import { NO_FRAME_TIMEOUT_MS } from './constants';
import { buildSessionOptions, getEngineProfileConfig, type EngineProfile } from './engine-profile';
import { useTrainerFeedback, type TrainerFeedback, type TrainerFeedbackView } from './feedback/useTrainerFeedback';
import { recordPublish, shouldPublish, type PublishRecord } from './publish-gate';
import { createTrainerEngine, INITIAL_ALIGNMENT, type EngineStep, type TrackingSnapshot, type TrainerEngine } from './trainer-engine';
import { useHoldClock, type HoldClock } from './useHoldClock';

/** Landmark pixel của khung mới nhất ở bước căn khung, để vẽ khung xương trước khi đếm rep. */
export type AlignPreview = { px: Landmark[]; width: number; height: number };

export type TrainerPhase = 'intro' | 'camera' | 'aligning' | 'tracking' | 'summary';
export type CameraFacing = 'front' | 'back';
/** Thao tác đang chờ xác nhận "Bỏ kết quả" (spec §2.2): "Tập lại" hoặc "Quay lại". */
export type DiscardAction = 'retry' | 'back';

export type TrainerFlowState = {
  phase: TrainerPhase;
  alignment: AlignmentState;
  tracking: TrackingSnapshot | null;
  /** Kết quả `session.finish` khi bấm "Dừng"; `null` trước đó. */
  result: PoseSessionResult | null;
  confirm: DiscardAction | null;
  /** Hiệp đã tạo trên server (bước 2 của "Lưu hiệp"): rời màn không cần hỏi. */
  isSaved: boolean;
  /** Khung xương ở bước căn khung; `null` khi chưa có khung nào. */
  preview: AlignPreview | null;
  /** Đã nhận ít nhất một khung từ MediaPipe kể từ lần vào căn khung gần nhất. */
  hasFrame: boolean;
  /** Vào căn khung quá `NO_FRAME_TIMEOUT_MS` mà chưa nhận khung nào. */
  isPoseStalled: boolean;
  /** Tăng mỗi lần vào căn khung ("Thử lại", "Tập lại") để đếm lại thời gian chờ khung từ đầu. */
  alignEpoch: number;
};

export type TrainerFlow = TrainerFlowState &
  TrainerFeedbackView & {
    /** Thời lượng giữ (ms) cho bài isometric; `null` cho bài đếm rep (spec fe-ai-trainer-ux-v3 §2.5). */
    holdMs: number | null;
    /** Góc quay của bài, để `AligningOverlay` chọn câu `wrong_angle` (spec fe-camera-framing §2.3). */
    view: ExerciseRule['view'];
    /** Slug bài tập để tra nguồn gốc ngưỡng cho tấm "Vì sao?" (spec fe-ai-trainer-ux-v3 §2.6). */
    slug: string | null;
    /** Luật tư thế của bài để tính ngưỡng ± biên trong tấm "Vì sao?". */
    rule: ExerciseRule;
    facing: CameraFacing;
    /** Camera chỉ chạy ở căn chỉnh và tracking; tổng kết thì tắt (spec §2.2 "Bấm Dừng"). */
    isActive: boolean;
    /** Intro → `camera` (xin quyền). */
    start: () => void;
    /** Về `aligning` với phiên mới: khi vừa có quyền camera, khi mở lại camera sau lỗi, khi "Tập lại". */
    restartAligning: () => void;
    handleFrame: (frame: PoseFrame) => void;
    stop: () => void;
    toggleFacing: () => void;
    askDiscard: (action: DiscardAction) => void;
    cancelDiscard: () => void;
    markSaved: () => void;
  };

const INITIAL_STATE: TrainerFlowState = {
  phase: 'intro',
  alignment: INITIAL_ALIGNMENT,
  tracking: null,
  result: null,
  confirm: null,
  isSaved: false,
  preview: null,
  hasFrame: false,
  isPoseStalled: false,
  alignEpoch: 0,
};

function previewOf(frame: PoseFrame): AlignPreview {
  const px = frame.landmarks.length === 0 ? [] : toPixelLandmarks(frame.landmarks, frame.width, frame.height);
  return { px, width: frame.width, height: frame.height };
}

function applyStep(state: TrainerFlowState, step: EngineStep, frame: PoseFrame): TrainerFlowState {
  const received = { hasFrame: true, isPoseStalled: false };
  if (step.stage === 'aligning') {
    return { ...state, ...received, phase: 'aligning', alignment: step.alignment, preview: previewOf(frame) };
  }
  return { ...state, ...received, phase: 'tracking', tracking: step.snapshot };
}

/** Ở căn khung mà quá `NO_FRAME_TIMEOUT_MS` chưa có khung nào thì bật `isPoseStalled` (lỗi pipeline camera/AI). */
function usePoseStallWatch(
  { phase, hasFrame, alignEpoch }: Pick<TrainerFlowState, 'phase' | 'hasFrame' | 'alignEpoch'>,
  setState: (update: (prev: TrainerFlowState) => TrainerFlowState) => void,
) {
  useEffect(() => {
    if (phase !== 'aligning' || hasFrame) return undefined;
    const timer = setTimeout(() => setState((prev) => ({ ...prev, isPoseStalled: true })), NO_FRAME_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [phase, hasFrame, alignEpoch, setState]);
}

/** "Quay lại" phải hỏi khi đang tập hoặc khi tổng kết chưa được lưu (spec §2.2 "Bỏ kết quả"). */
export function needsDiscardConfirm({ phase, isSaved }: Pick<TrainerFlowState, 'phase' | 'isSaved'>): boolean {
  return phase === 'tracking' || (phase === 'summary' && !isSaved);
}

function useDiscardActions(setState: (update: (prev: TrainerFlowState) => TrainerFlowState) => void) {
  const askDiscard = useCallback((action: DiscardAction) => setState((prev) => ({ ...prev, confirm: action })), [setState]);
  const cancelDiscard = useCallback(() => setState((prev) => ({ ...prev, confirm: null })), [setState]);
  const markSaved = useCallback(() => setState((prev) => ({ ...prev, isSaved: true })), [setState]);
  return { askDiscard, cancelDiscard, markSaved };
}

const EMPTY_MISTAKES: readonly ExerciseMistake[] = [];

export type UseTrainerFlowOptions = {
  profile?: EngineProfile;
  mistakes?: readonly ExerciseMistake[];
  slug?: string;
};

type EngineActionsInput = {
  rule: ExerciseRule;
  profile: EngineProfile;
  feedback: Pick<TrainerFeedback, 'handleStep' | 'reset' | 'stopSpeech'>;
  holdClock: Pick<HoldClock, 'handleStep' | 'reset' | 'freeze'>;
  setState: Dispatch<SetStateAction<TrainerFlowState>>;
};

function useEngineActions({ rule, profile, feedback, holdClock, setState }: EngineActionsInput) {
  const { throttlePublish } = getEngineProfileConfig(profile);
  // `null` ngoài căn chỉnh/tracking: khung về muộn sau "Dừng" bị bỏ qua.
  const engineRef = useRef<TrainerEngine | null>(null);
  const lastPublishRef = useRef<PublishRecord | null>(null);
  const { handleStep: handleFeedback, reset: resetFeedback, stopSpeech } = feedback;
  const { handleStep: handleHold, reset: resetHold, freeze: freezeHold } = holdClock;

  const start = useCallback(() => {
    resetFeedback();
    resetHold();
    setState({ ...INITIAL_STATE, phase: 'camera' });
  }, [resetFeedback, resetHold, setState]);

  const restartAligning = useCallback(() => {
    engineRef.current = createTrainerEngine(rule, buildSessionOptions(rule, profile));
    lastPublishRef.current = null;
    resetFeedback();
    resetHold();
    setState((prev) => ({ ...INITIAL_STATE, phase: 'aligning', alignEpoch: prev.alignEpoch + 1 }));
  }, [rule, profile, resetFeedback, resetHold, setState]);

  const handleFrame = useCallback(
    (frame: PoseFrame) => {
      const engine = engineRef.current;
      if (engine === null) return;
      const step = engine.feed(frame);
      for (const ms of step.vibrations) Vibration.vibrate(ms);
      handleFeedback(step, frame.t_ms);
      handleHold(step, frame.t_ms);
      if (!shouldPublish(lastPublishRef.current, step, frame.t_ms, { throttle: throttlePublish })) return;
      lastPublishRef.current = recordPublish(step, frame.t_ms);
      setState((prev) => applyStep(prev, step, frame));
    },
    [throttlePublish, handleFeedback, handleHold, setState],
  );

  const stop = useCallback(() => {
    const result = engineRef.current?.finish(Date.now()) ?? null;
    engineRef.current = null;
    lastPublishRef.current = null;
    freezeHold();
    stopSpeech();
    setState((prev) => ({ ...prev, phase: 'summary', result }));
  }, [freezeHold, stopSpeech, setState]);

  return { start, restartAligning, handleFrame, stop };
}

export function useTrainerFlow(rule: ExerciseRule, options?: UseTrainerFlowOptions): TrainerFlow {
  const profile = options?.profile ?? 'v3';
  const isIsometric = (rule.mode ?? 'reps') === 'isometric';
  const [state, setState] = useState<TrainerFlowState>(INITIAL_STATE);
  const [facing, setFacing] = useState<CameraFacing>('front');
  const discard = useDiscardActions(setState);
  const { handleStep, reset, stopSpeech, ...feedbackView } = useTrainerFeedback(options?.mistakes ?? EMPTY_MISTAKES);
  const holdClock = useHoldClock(isIsometric);
  const actions = useEngineActions({
    rule,
    profile,
    feedback: { handleStep, reset, stopSpeech },
    holdClock,
    setState,
  });
  usePoseStallWatch(state, setState);
  const toggleFacing = useCallback(() => setFacing((prev) => (prev === 'front' ? 'back' : 'front')), []);
  const isActive = state.phase !== 'summary';
  return {
    ...state,
    ...discard,
    ...feedbackView,
    ...actions,
    holdMs: holdClock.holdMs,
    view: rule.view,
    slug: options?.slug ?? null,
    rule,
    facing,
    isActive,
    toggleFacing,
  };
}
