/**
 * Giai đoạn của màn AI (spec fe-ai-trainer §2.1: `intro` → `camera` → `aligning` → `tracking` → `summary`).
 * Bộ xử lý khung (`TrainerEngine`) nằm trong ref vì khung về liên tục từ camera; state chỉ giữ cái cần vẽ.
 * Tổng kết (`result`) giữ trong state để màn tổng kết, "Tập lại", "Bỏ kết quả" dựng tiếp trên cùng hook.
 */
import { useCallback, useRef, useState } from 'react';
import { Vibration } from 'react-native';

import type { PoseFrame, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseRule } from '@/utils/pose';

import type { AlignmentState } from './alignment';
import { createTrainerEngine, INITIAL_ALIGNMENT, type EngineStep, type TrackingSnapshot, type TrainerEngine } from './trainer-engine';

export type TrainerPhase = 'intro' | 'camera' | 'aligning' | 'tracking' | 'summary';
export type CameraFacing = 'front' | 'back';

export type TrainerFlowState = {
  phase: TrainerPhase;
  alignment: AlignmentState;
  tracking: TrackingSnapshot | null;
  /** Kết quả `session.finish` khi bấm "Dừng"; `null` trước đó. */
  result: PoseSessionResult | null;
};

export type TrainerFlow = TrainerFlowState & {
  facing: CameraFacing;
  /** Camera chỉ chạy ở căn chỉnh và tracking; tổng kết thì tắt (spec §2.2 "Bấm Dừng"). */
  isActive: boolean;
  /** Intro → `camera` (xin quyền). */
  start: () => void;
  /** Về `aligning` với phiên mới: khi vừa có quyền camera, khi mở lại camera sau lỗi. */
  restartAligning: () => void;
  handleFrame: (frame: PoseFrame) => void;
  stop: () => void;
  toggleFacing: () => void;
};

const INITIAL_STATE: TrainerFlowState = { phase: 'intro', alignment: INITIAL_ALIGNMENT, tracking: null, result: null };

function applyStep(state: TrainerFlowState, step: EngineStep): TrainerFlowState {
  if (step.stage === 'aligning') return { ...state, phase: 'aligning', alignment: step.alignment };
  return { ...state, phase: 'tracking', tracking: step.snapshot };
}

export function useTrainerFlow(rule: ExerciseRule): TrainerFlow {
  const [state, setState] = useState<TrainerFlowState>(INITIAL_STATE);
  const [facing, setFacing] = useState<CameraFacing>('front');
  // `null` ngoài căn chỉnh/tracking: khung về muộn sau "Dừng" bị bỏ qua.
  const engineRef = useRef<TrainerEngine | null>(null);

  const start = useCallback(() => setState({ ...INITIAL_STATE, phase: 'camera' }), []);
  const restartAligning = useCallback(() => {
    engineRef.current = createTrainerEngine(rule);
    setState({ ...INITIAL_STATE, phase: 'aligning' });
  }, [rule]);
  const handleFrame = useCallback((frame: PoseFrame) => {
    const engine = engineRef.current;
    if (engine === null) return;
    const step = engine.feed(frame);
    for (const ms of step.vibrations) Vibration.vibrate(ms);
    setState((prev) => applyStep(prev, step));
  }, []);
  const stop = useCallback(() => {
    const result = engineRef.current?.finish(Date.now()) ?? null;
    engineRef.current = null;
    setState((prev) => ({ ...prev, phase: 'summary', result }));
  }, []);
  const toggleFacing = useCallback(() => setFacing((prev) => (prev === 'front' ? 'back' : 'front')), []);

  const isActive = state.phase !== 'summary';
  return { ...state, facing, isActive, start, restartAligning, handleFrame, stop, toggleFacing };
}
