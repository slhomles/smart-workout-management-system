/**
 * Hook quản lý delegate GPU/CPU và watchdog 4 giây cho `PoseCamera` (spec fe-pose-engine-v3 §2.5).
 * Khởi chạy ngay ở giai đoạn intro để sẵn sàng trước khi mount camera; dùng `key` để remount sang CPU
 * tối đa một lần mỗi session khi gặp lỗi detector hoặc quá hạn thăm dò.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';

import type { EngineProfile } from '../engine-profile';

import {
  GPU_PROBE_TIMEOUT_MS,
  nextDelegateDecision,
  type DelegateDecision,
  type DelegateEvent,
  type DelegateState,
} from './delegate-policy';
import { loadStoredDelegate, saveStoredDelegate } from './delegate-store';
import type { PoseDelegateKind } from './pose-camera-config';

export type UsePoseDelegateOptions = {
  profile: EngineProfile;
  override: PoseDelegateKind | null;
  isCameraRunning: boolean;
};

export type PoseDelegateControl = {
  isReady: boolean;
  delegate: PoseDelegateKind;
  cameraKey: number;
  reportFirstResult: () => void;
  reportDetectorError: () => boolean;
};

type BootHookParams = {
  profile: EngineProfile;
  override: PoseDelegateKind | null;
  stateRef: MutableRefObject<DelegateState | null>;
  bootKeyRef: MutableRefObject<string | null>;
  isMountedRef: MutableRefObject<boolean>;
  setState: (next: DelegateState) => void;
  dispatch: (event: DelegateEvent) => DelegateDecision;
};

function syncBootState(profile: EngineProfile, override: PoseDelegateKind | null): DelegateState | null {
  if (profile !== 'legacy' && override === null) return null;
  return nextDelegateDecision(null, { type: 'boot', stored: null, profile, override }).state;
}

function useBootDelegate(params: BootHookParams): void {
  const { profile, override, stateRef, bootKeyRef, isMountedRef, setState, dispatch } = params;
  useEffect(() => {
    const key = `${profile}:${override ?? ''}`;
    const sync = syncBootState(profile, override);
    if (sync !== null) {
      if (bootKeyRef.current === key && stateRef.current !== null) return undefined;
      bootKeyRef.current = key;
      stateRef.current = sync;
      setState(sync);
      return undefined;
    }
    bootKeyRef.current = key;
    let isCurrent = true;
    void loadStoredDelegate().then((stored) => {
      if (!isCurrent || !isMountedRef.current) return;
      dispatch({ type: 'boot', stored, profile, override });
    });
    return () => {
      isCurrent = false;
    };
  }, [profile, override, stateRef, bootKeyRef, isMountedRef, setState, dispatch]);
}

/** Watchdog bắt buộc vì binding MediaPipe 0.4.0 lỗi `createDetector` không gọi `onError` (spec §2.5). */
function useGpuWatchdog(isProbing: boolean, isCameraRunning: boolean, onTimeout: () => void): void {
  useEffect(() => {
    if (!isProbing || !isCameraRunning) return undefined;
    const timer = setTimeout(onTimeout, GPU_PROBE_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [isProbing, isCameraRunning, onTimeout]);
}

export function usePoseDelegate({
  profile,
  override,
  isCameraRunning,
}: UsePoseDelegateOptions): PoseDelegateControl {
  const [state, setState] = useState<DelegateState | null>(() => syncBootState(profile, override));
  const stateRef = useRef<DelegateState | null>(state);
  const bootKeyRef = useRef<string | null>(state !== null ? `${profile}:${override ?? ''}` : null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const dispatch = useCallback((event: DelegateEvent): DelegateDecision => {
    const prev = stateRef.current;
    const decision = nextDelegateDecision(prev, event);
    stateRef.current = decision.state;
    if (isMountedRef.current && decision.state !== prev) setState(decision.state);
    if (decision.write !== null) void saveStoredDelegate(decision.write);
    return decision;
  }, []);

  useBootDelegate({ profile, override, stateRef, bootKeyRef, isMountedRef, setState, dispatch });

  const handleTimeout = useCallback(() => {
    dispatch({ type: 'probe_timeout' });
  }, [dispatch]);
  useGpuWatchdog(state?.isProbing ?? false, isCameraRunning, handleTimeout);

  const reportFirstResult = useCallback(() => {
    if (!stateRef.current?.isProbing) return;
    dispatch({ type: 'first_result' });
  }, [dispatch]);

  const reportDetectorError = useCallback((): boolean => {
    return dispatch({ type: 'error' }).remount;
  }, [dispatch]);

  return useMemo(
    () => ({
      isReady: state !== null,
      delegate: state?.delegate ?? 'cpu',
      cameraKey: state?.cameraKey ?? 0,
      reportFirstResult,
      reportDetectorError,
    }),
    [state, reportFirstResult, reportDetectorError],
  );
}
