/**
 * Thống kê hiệu năng thuần cho màn AI Trainer (spec fe-pose-engine-v3 §2.5, §2.6).
 * Không import React và không tự đọc đồng hồ; mọi mốc thời gian được truyền từ ngoài để test tất định.
 */
import { POSE_CAMERA_FPS, type PoseDelegateKind, type PoseModelVariant } from '../camera/pose-camera-config';
import type { EngineProfile } from '../engine-profile';

/** ~10 giây mẫu ở 30 fps. */
export const PERF_SAMPLE_CAPACITY = 300;
/** Chu kỳ khung lý tưởng theo FPS mục tiêu (~33,3 ms ở 30 fps). */
export const PERF_FRAME_INTERVAL_MS = 1000 / POSE_CAMERA_FPS;
export const PERF_REPORT_SCHEMA = 'sw-perf/v1' as const;

export type PerfPercentiles = {
  p50: number | null;
  p95: number | null;
};

export type PerfSnapshot = {
  fps: number | null;
  inference_ms: PerfPercentiles;
  js_ms: PerfPercentiles;
  dropped_frames: number;
  first_result_ms: number | null;
  first_person_ms: number | null;
  ready_ms: number | null;
  sample_count: number;
  frame_count: number;
};

export type PerfFrameSample = {
  t_ms: number;
  js_ms: number;
  has_person: boolean;
};

export type PerfStatsOptions = {
  startMs: number;
  capacity?: number;
};

export type PerfStats = {
  recordFrame: (sample: PerfFrameSample) => void;
  recordInference: (ms: number) => void;
  markReady: (t_ms: number) => void;
  snapshot: () => PerfSnapshot;
};

export type PerfReportMeta = {
  createdAt: string;
  platform: string;
  profile: EngineProfile;
  delegate: PoseDelegateKind;
  modelVariant: PoseModelVariant;
  cameraFormat: string | null;
};

export type PerfReport = {
  schema: typeof PERF_REPORT_SCHEMA;
  created_at: string;
  platform: string;
  profile: EngineProfile;
  delegate: PoseDelegateKind;
  model_variant: PoseModelVariant;
  camera_format: string | null;
  /** `memo(PoseCamera)` không tắt được trong profile `legacy` (spec fe-pose-engine-v3 §2.5). */
  pose_camera_memo: true;
  fps: number | null;
  inference_ms: PerfPercentiles;
  js_ms: PerfPercentiles;
  dropped_frames: number;
  first_result_ms: number | null;
  first_person_ms: number | null;
  ready_ms: number | null;
  sample_count: number;
  frame_count: number;
};

type RingBuffer = {
  push: (value: number) => void;
  toArray: () => number[];
  first: () => number | null;
  last: () => number | null;
  count: () => number;
};

function createRingBuffer(capacity: number): RingBuffer {
  const maxSize = Math.max(1, Math.floor(capacity));
  const values: number[] = [];
  let head = 0;
  let size = 0;

  return {
    push(value: number) {
      if (size < maxSize) {
        values.push(value);
        size += 1;
        return;
      }
      values[head] = value;
      head = (head + 1) % maxSize;
    },
    toArray() {
      if (size < maxSize) return values.slice();
      return [...values.slice(head), ...values.slice(0, head)];
    },
    first() {
      return size === 0 ? null : (values[head] ?? null);
    },
    last() {
      return size === 0 ? null : (values[(head + size - 1) % maxSize] ?? null);
    },
    count() {
      return size;
    },
  };
}

function clampDuration(ms: number): number {
  return Number.isFinite(ms) && ms > 0 ? ms : 0;
}

function clampElapsed(tMs: number, startMs: number): number {
  const diff = tMs - startMs;
  return Number.isFinite(diff) && diff > 0 ? diff : 0;
}

function droppedFramesBetween(prevMs: number, nextMs: number): number {
  const gap = nextMs - prevMs;
  if (!Number.isFinite(gap) || gap <= 0) return 0;
  return Math.max(0, Math.round(gap / PERF_FRAME_INTERVAL_MS) - 1);
}

function nearestRank(sorted: readonly number[], percentile: number): number | null {
  const n = sorted.length;
  if (n === 0) return null;
  const rawIndex = Math.ceil((percentile / 100) * n) - 1;
  const index = Math.min(n - 1, Math.max(0, rawIndex));
  return sorted[index] ?? null;
}

function computePercentiles(samples: readonly number[]): PerfPercentiles {
  if (samples.length === 0) return { p50: null, p95: null };
  const sorted = [...samples].sort((a, b) => a - b);
  return { p50: nearestRank(sorted, 50), p95: nearestRank(sorted, 95) };
}

function computeFps(frameTimes: RingBuffer): number | null {
  const n = frameTimes.count();
  if (n < 2) return null;
  const first = frameTimes.first();
  const last = frameTimes.last();
  if (first === null || last === null) return null;
  const span = last - first;
  return span > 0 ? ((n - 1) * 1000) / span : null;
}

export function createPerfStats({ startMs, capacity = PERF_SAMPLE_CAPACITY }: PerfStatsOptions): PerfStats {
  const frameTimes = createRingBuffer(capacity);
  const jsDurations = createRingBuffer(capacity);
  const inferenceDurations = createRingBuffer(capacity);
  let prevFrameMs: number | null = null;
  let droppedFrames = 0;
  let frameCount = 0;
  let firstResultMs: number | null = null;
  let firstPersonMs: number | null = null;
  let readyMs: number | null = null;

  return {
    recordFrame({ t_ms, js_ms, has_person }: PerfFrameSample) {
      if (prevFrameMs !== null) droppedFrames += droppedFramesBetween(prevFrameMs, t_ms);
      prevFrameMs = t_ms;
      frameTimes.push(t_ms);
      jsDurations.push(clampDuration(js_ms));
      frameCount += 1;
      if (firstResultMs === null) firstResultMs = clampElapsed(t_ms, startMs);
      if (has_person && firstPersonMs === null) firstPersonMs = clampElapsed(t_ms, startMs);
    },
    recordInference(ms: number) {
      inferenceDurations.push(clampDuration(ms));
    },
    markReady(t_ms: number) {
      if (readyMs === null) readyMs = clampElapsed(t_ms, startMs);
    },
    snapshot(): PerfSnapshot {
      return {
        fps: computeFps(frameTimes),
        inference_ms: computePercentiles(inferenceDurations.toArray()),
        js_ms: computePercentiles(jsDurations.toArray()),
        dropped_frames: droppedFrames,
        first_result_ms: firstResultMs,
        first_person_ms: firstPersonMs,
        ready_ms: readyMs,
        sample_count: frameTimes.count(),
        frame_count: frameCount,
      };
    },
  };
}

/** Dựng payload JSON `sw-perf/v1` đúng 17 key (không chứa dữ liệu cá nhân, token hay landmark). */
export function buildPerfReport(snapshot: PerfSnapshot, meta: PerfReportMeta): PerfReport {
  return {
    schema: PERF_REPORT_SCHEMA,
    created_at: meta.createdAt,
    platform: meta.platform,
    profile: meta.profile,
    delegate: meta.delegate,
    model_variant: meta.modelVariant,
    camera_format: meta.cameraFormat,
    pose_camera_memo: true,
    fps: snapshot.fps,
    inference_ms: { p50: snapshot.inference_ms.p50, p95: snapshot.inference_ms.p95 },
    js_ms: { p50: snapshot.js_ms.p50, p95: snapshot.js_ms.p95 },
    dropped_frames: snapshot.dropped_frames,
    first_result_ms: snapshot.first_result_ms,
    first_person_ms: snapshot.first_person_ms,
    ready_ms: snapshot.ready_ms,
    sample_count: snapshot.sample_count,
    frame_count: snapshot.frame_count,
  };
}
