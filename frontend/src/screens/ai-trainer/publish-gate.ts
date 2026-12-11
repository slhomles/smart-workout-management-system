/**
 * Cổng giới hạn tần suất đẩy state khung hình lên React (spec fe-pose-engine-v3 §2.4).
 * Giữ nhịp cập nhật tối đa ~15 Hz (mỗi 66 ms) khi trạng thái ổn định, nhưng đẩy ngay khi đổi
 * stage, rep, tập mã lỗi, mã thiếu biên độ, đếm ngược hay lỗi khung hình.
 */
import type { FramingIssue } from './framing';
import type { EngineStep } from './trainer-engine';

/** Khoảng tối thiểu giữa hai lần đẩy state liên tiếp khi không đổi trạng thái (~15 Hz). */
export const PUBLISH_INTERVAL_MS = 66;

export type PublishKey = {
  stage: EngineStep['stage'];
  rep_count: number;
  violation_key: string;
  partial_code: string | null;
  seconds_left: number | null;
  framing_issue: FramingIssue | null;
};

export type PublishRecord = {
  key: PublishKey;
  t_ms: number;
};

export type PublishGateOptions = {
  throttle?: boolean;
  minIntervalMs?: number;
};

/** Rút khoá trạng thái quan trọng của một bước engine để phát hiện thay đổi tức thì. */
export function publishKeyOf(step: EngineStep): PublishKey {
  if (step.stage === 'aligning') {
    return {
      stage: 'aligning',
      rep_count: 0,
      violation_key: '',
      partial_code: null,
      seconds_left: step.alignment.seconds_left,
      framing_issue: step.alignment.framing_issue ?? null,
    };
  }
  const violationCodes = [...new Set(step.snapshot.frame.violations.map((v) => v.mistake_code))].sort();
  return {
    stage: 'tracking',
    rep_count: step.snapshot.frame.rep_count,
    violation_key: violationCodes.join('|'),
    partial_code: step.snapshot.partial_code,
    seconds_left: null,
    framing_issue: null,
  };
}

/** Ghi lại mốc đã đẩy state lên React. */
export function recordPublish(step: EngineStep, tMs: number): PublishRecord {
  return { key: publishKeyOf(step), t_ms: tMs };
}

function isSamePublishKey(a: PublishKey, b: PublishKey): boolean {
  return (
    a.stage === b.stage &&
    a.rep_count === b.rep_count &&
    a.violation_key === b.violation_key &&
    a.partial_code === b.partial_code &&
    a.seconds_left === b.seconds_left &&
    a.framing_issue === b.framing_issue
  );
}

/**
 * Quyết định có đẩy bước `next` lên React ở thời điểm `tMs` hay không.
 * Profile `legacy` truyền `{ throttle: false }` để đẩy mọi khung như bản cũ.
 */
export function shouldPublish(
  prev: PublishRecord | null,
  next: EngineStep,
  tMs: number,
  options?: PublishGateOptions,
): boolean {
  if (options?.throttle === false) return true;
  if (prev === null) return true;
  if (!isSamePublishKey(prev.key, publishKeyOf(next))) return true;
  return tMs - prev.t_ms >= (options?.minIntervalMs ?? PUBLISH_INTERVAL_MS);
}
