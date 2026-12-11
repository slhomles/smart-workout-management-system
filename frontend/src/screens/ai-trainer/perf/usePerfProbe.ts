/**
 * Hook gom số đo hiệu năng trong ref và chỉ vẽ lại HUD 1 lần mỗi giây (spec fe-pose-engine-v3 §2.6).
 * Khi `isEnabled = false`, không tạo interval, không setState và chỉ chạy thẳng hàm xử lý khung.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

import type { PoseFrame } from '@/types/ai-trainer';

import { nowMs } from '../camera/frame-time';
import type { PoseInferenceInfo } from '../camera/PoseCamera';
import {
  buildPerfReport,
  createPerfStats,
  type PerfReport,
  type PerfReportMeta,
  type PerfSnapshot,
  type PerfStats,
} from './perf-stats';

export const PERF_HUD_REFRESH_MS = 1000;

export type PerfReportInput = Omit<PerfReportMeta, 'cameraFormat'>;

export type UsePerfProbeOptions = {
  isEnabled: boolean;
  epoch: number;
  readySinceMs: number | null;
};

export type PerfProbe = {
  isEnabled: boolean;
  snapshot: PerfSnapshot | null;
  formatLabel: string | null;
  onInference: (info: PoseInferenceInfo) => void;
  measureFrame: (frame: PoseFrame, run: (frame: PoseFrame) => void) => void;
  buildReport: (meta: PerfReportInput) => PerfReport;
};

type HudState = {
  snapshot: PerfSnapshot;
  formatLabel: string | null;
};

function useHudRefresh(
  isEnabled: boolean,
  getStats: () => PerfStats,
  formatLabelRef: RefObject<string | null>,
): HudState | null {
  const [hud, setHud] = useState<HudState | null>(() =>
    isEnabled ? { snapshot: getStats().snapshot(), formatLabel: null } : null,
  );

  useEffect(() => {
    if (!isEnabled) return undefined;
    setHud((prev) => prev ?? { snapshot: getStats().snapshot(), formatLabel: formatLabelRef.current });
    const timer = setInterval(() => {
      setHud({ snapshot: getStats().snapshot(), formatLabel: formatLabelRef.current });
    }, PERF_HUD_REFRESH_MS);
    return () => clearInterval(timer);
  }, [isEnabled, getStats, formatLabelRef]);

  return isEnabled ? hud : null;
}

export function usePerfProbe({ isEnabled, epoch, readySinceMs }: UsePerfProbeOptions): PerfProbe {
  const statsRef = useRef<PerfStats | null>(null);
  const formatLabelRef = useRef<string | null>(null);
  const epochRef = useRef(epoch);

  const getStats = useCallback((): PerfStats => {
    if (statsRef.current === null) {
      statsRef.current = createPerfStats({ startMs: nowMs() });
    }
    return statsRef.current;
  }, []);

  useEffect(() => {
    if (epochRef.current === epoch) return;
    epochRef.current = epoch;
    statsRef.current = createPerfStats({ startMs: nowMs() });
  }, [epoch]);

  useEffect(() => {
    if (!isEnabled || readySinceMs === null) return;
    getStats().markReady(readySinceMs);
  }, [isEnabled, readySinceMs, epoch, getStats]);

  const hud = useHudRefresh(isEnabled, getStats, formatLabelRef);

  const onInference = useCallback(
    (info: PoseInferenceInfo) => {
      if (!isEnabled) return;
      formatLabelRef.current = info.formatLabel;
      getStats().recordInference(info.inferenceTime);
    },
    [isEnabled, getStats],
  );

  const measureFrame = useCallback(
    (frame: PoseFrame, run: (frame: PoseFrame) => void) => {
      if (!isEnabled) {
        run(frame);
        return;
      }
      const startMs = nowMs();
      run(frame);
      const jsMs = nowMs() - startMs;
      getStats().recordFrame({ t_ms: frame.t_ms, js_ms: jsMs, has_person: frame.landmarks.length > 0 });
    },
    [isEnabled, getStats],
  );

  const buildReport = useCallback(
    (meta: PerfReportInput): PerfReport =>
      buildPerfReport(getStats().snapshot(), { ...meta, cameraFormat: formatLabelRef.current }),
    [getStats],
  );

  return {
    isEnabled,
    snapshot: hud?.snapshot ?? null,
    formatLabel: hud?.formatLabel ?? null,
    onInference,
    measureFrame,
    buildReport,
  };
}
