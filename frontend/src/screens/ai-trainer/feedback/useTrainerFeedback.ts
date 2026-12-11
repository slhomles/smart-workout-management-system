/**
 * Hook điều phối phản hồi giọng nói, banner một lời nhắc và tắt tiếng cho màn AI (spec fe-ai-trainer-ux-v3 §2.2, §2.3).
 * Giữ bộ lập lịch thuần (`createCueScheduler`), adapter `expo-speech` và lựa chọn tắt tiếng SecureStore.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';

import type { ExerciseMistake } from '@/types/exercise-wiki';

import type { EngineStep } from '../trainer-engine';
import { createCueScheduler, type CueFrame, type CueScheduler, type SpeechCue } from './cue-scheduler';
import { createSpeechAdapter, type SpeechAdapter } from './speech';
import { useMutePreference } from './useMutePreference';

export type TrainerFeedbackView = {
  bannerCode: string | null;
  isSpeechAvailable: boolean;
  isMuted: boolean;
  isMissingViVoice: boolean;
  toggleMute: () => void;
};

export type TrainerFeedback = TrainerFeedbackView & {
  handleStep: (step: EngineStep, tMs: number) => void;
  reset: () => void;
  stopSpeech: () => void;
};

type SpeechRuntime = {
  speech: SpeechAdapter;
  scheduler: CueScheduler;
  isMutedRef: MutableRefObject<boolean>;
  utteranceIdRef: MutableRefObject<number>;
  lastTimeMsRef: MutableRefObject<number>;
};

/** Ánh xạ bước engine sang khung đầu vào thuần cho bộ lập lịch (mỗi khung, không throttle). */
export function toCueFrame(step: EngineStep, tMs: number): CueFrame {
  if (step.stage === 'aligning') {
    return {
      t_ms: tMs,
      stage: 'aligning',
      seconds_left: step.alignment.seconds_left,
      violations: [],
      partial_code: null,
      completed_rep_count: null,
    };
  }
  const { frame, partial_code } = step.snapshot;
  return {
    t_ms: tMs,
    stage: 'tracking',
    seconds_left: null,
    violations: frame.violations,
    partial_code,
    completed_rep_count: frame.completed_rep !== null ? frame.rep_count : null,
  };
}

/** Giải phóng trạng thái đang nói của scheduler khi tắt tiếng / thiếu TTS để không kẹt hàng đợi rep. */
function drainSpeechMuted(scheduler: CueScheduler, tMs: number): void {
  const first = scheduler.speechEnded(tMs);
  if (first.speech.length > 0) {
    scheduler.speechEnded(tMs);
  }
}

function speakSingleCue(runtime: SpeechRuntime, cue: SpeechCue): void {
  const id = ++runtime.utteranceIdRef.current;
  if (cue.interrupt) runtime.speech.stop();
  let isHandled = false;
  const handleEnd = () => {
    if (isHandled || runtime.utteranceIdRef.current !== id) return;
    isHandled = true;
    const nextOutput = runtime.scheduler.speechEnded(runtime.lastTimeMsRef.current);
    dispatchCues(runtime, nextOutput.speech, runtime.lastTimeMsRef.current);
  };
  runtime.speech.speak(cue.text, { onDone: handleEnd, onStopped: handleEnd, onError: handleEnd });
}

function dispatchCues(runtime: SpeechRuntime, cues: readonly SpeechCue[], tMs: number): void {
  if (cues.length === 0) return;
  if (!runtime.speech.isAvailable || runtime.isMutedRef.current) {
    drainSpeechMuted(runtime.scheduler, tMs);
    return;
  }
  for (const cue of cues) {
    speakSingleCue(runtime, cue);
  }
}

function useVietnameseVoiceCheck(speech: SpeechAdapter): boolean {
  const [isMissingViVoice, setIsMissingViVoice] = useState(false);

  useEffect(() => {
    if (!speech.isAvailable) return undefined;
    let isCancelled = false;
    void speech.hasVietnameseVoice().then((hasVoice) => {
      if (!isCancelled && !hasVoice) setIsMissingViVoice(true);
    });
    return () => {
      isCancelled = true;
    };
  }, [speech]);

  return isMissingViVoice;
}

function useSchedulerAccessor(mistakes: readonly ExerciseMistake[]) {
  const schedulerRef = useRef<CueScheduler | null>(null);
  const mistakesRef = useRef(mistakes);
  const getScheduler = useCallback((): CueScheduler => {
    if (schedulerRef.current === null || mistakesRef.current !== mistakes) {
      mistakesRef.current = mistakes;
      schedulerRef.current = createCueScheduler(mistakes);
    }
    return schedulerRef.current;
  }, [mistakes]);
  return { schedulerRef, getScheduler };
}

function useBannerCodeState() {
  const [bannerCode, setBannerCode] = useState<string | null>(null);
  const bannerCodeRef = useRef<string | null>(null);
  const updateBannerCode = useCallback((nextCode: string | null) => {
    if (nextCode === bannerCodeRef.current) return;
    bannerCodeRef.current = nextCode;
    setBannerCode(nextCode);
  }, []);
  return { bannerCode, updateBannerCode };
}

function useSpeechLifecycle(
  speech: SpeechAdapter,
  isMuted: boolean,
  isMutedRef: MutableRefObject<boolean>,
  stopSpeech: () => void,
) {
  useEffect(() => {
    isMutedRef.current = isMuted;
    if (isMuted) stopSpeech();
  }, [isMuted, isMutedRef, stopSpeech]);

  useEffect(() => () => {
    stopSpeech();
  }, [speech, stopSpeech]);
}

export function useTrainerFeedback(mistakes: readonly ExerciseMistake[]): TrainerFeedback {
  const speech = useMemo(() => createSpeechAdapter(), []);
  const { isMuted, toggleMute: toggleMutePreference } = useMutePreference();
  const isMissingViVoice = useVietnameseVoiceCheck(speech);
  const { bannerCode, updateBannerCode } = useBannerCodeState();
  const { schedulerRef, getScheduler } = useSchedulerAccessor(mistakes);
  const isMutedRef = useRef(isMuted);
  const utteranceIdRef = useRef(0);
  const lastTimeMsRef = useRef(0);

  const stopSpeech = useCallback(() => {
    utteranceIdRef.current += 1;
    speech.stop();
    if (schedulerRef.current !== null) drainSpeechMuted(schedulerRef.current, lastTimeMsRef.current);
  }, [schedulerRef, speech]);

  useSpeechLifecycle(speech, isMuted, isMutedRef, stopSpeech);

  const handleStep = useCallback(
    (step: EngineStep, tMs: number) => {
      lastTimeMsRef.current = tMs;
      const scheduler = getScheduler();
      const output = scheduler.next(toCueFrame(step, tMs));
      updateBannerCode(output.banner_code);
      dispatchCues({ speech, scheduler, isMutedRef, utteranceIdRef, lastTimeMsRef }, output.speech, tMs);
    },
    [getScheduler, speech, updateBannerCode],
  );

  const reset = useCallback(() => {
    utteranceIdRef.current += 1;
    speech.stop();
    schedulerRef.current?.reset();
    updateBannerCode(null);
  }, [schedulerRef, speech, updateBannerCode]);

  const toggleMute = useCallback(() => {
    const nextMuted = !isMutedRef.current;
    isMutedRef.current = nextMuted;
    toggleMutePreference();
    if (nextMuted) stopSpeech();
  }, [stopSpeech, toggleMutePreference]);

  return { bannerCode, isSpeechAvailable: speech.isAvailable, isMuted, isMissingViVoice, toggleMute, handleStep, reset, stopSpeech };
}
