/**
 * Cấu hình profile engine `v3` và `legacy` (spec fe-pose-engine-v3 §2.3, §2.5).
 * Dùng chung `buildSessionOptions` cho cả app live và bộ replay để đảm bảo đo trước/sau trên cùng logic.
 */
import type { ExerciseRule } from '@/utils/pose';

import type { PoseSessionOptions } from './pose-session';

export type EngineProfile = 'v3' | 'legacy';

export type EngineProfileConfig = {
  profile: EngineProfile;
  delegateMode: 'auto' | 'cpu';
  modelVariant: 'full';
  useCameraFormat: boolean;
  throttlePublish: boolean;
  margin: boolean;
};

const PROFILE_CONFIGS: Record<EngineProfile, Readonly<EngineProfileConfig>> = {
  v3: Object.freeze({
    profile: 'v3',
    delegateMode: 'auto',
    modelVariant: 'full',
    useCameraFormat: true,
    throttlePublish: true,
    margin: true,
  }),
  legacy: Object.freeze({
    profile: 'legacy',
    delegateMode: 'cpu',
    modelVariant: 'full',
    useCameraFormat: false,
    throttlePublish: false,
    margin: false,
  }),
};

/** Đọc tên profile từ route hoặc biến môi trường; chỉ `'legacy'` đổi về cấu hình cũ, còn lại mặc định `'v3'`. */
export function parseEngineProfile(raw?: string | null): EngineProfile {
  return raw === 'legacy' ? 'legacy' : 'v3';
}

export function getEngineProfileConfig(profile: EngineProfile): Readonly<EngineProfileConfig> {
  return PROFILE_CONFIGS[profile];
}

/** Dựng option cho `createPoseSession` dùng chung giữa app live và replay (giữ `stabilizer: true`). */
export function buildSessionOptions(
  rule: ExerciseRule,
  profile: EngineProfile,
  minVisibility?: number,
): PoseSessionOptions {
  const config = getEngineProfileConfig(profile);
  if (minVisibility === undefined) {
    return { rule, stabilizer: true, margin: config.margin };
  }
  return { rule, minVisibility, stabilizer: true, margin: config.margin };
}
