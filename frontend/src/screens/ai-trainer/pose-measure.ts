/**
 * Helper khởi tạo bộ ổn định và hàm đo góc cho một khung hình của `createPoseSession`
 * (spec fe-pose-stabilizer §2.3).
 */
import {
  createPoseStabilizer,
  measureJoint,
  type Landmark,
  type MeasureFn,
  type PoseStabilizer,
  type StabilizerConfig,
} from '@/utils/pose';

export type StabilizerOption = Partial<StabilizerConfig> | boolean;

export type FrameMeasureConfig = {
  stabilizer: PoseStabilizer | null;
  minVisibility: number;
  use3d: boolean;
};

/** Chuyển tuỳ chọn `stabilizer` sang instance `PoseStabilizer` (hoặc `null` khi tắt). */
export function resolveStabilizer(option?: StabilizerOption): PoseStabilizer | null {
  if (option === undefined || option === false) return null;
  return option === true ? createPoseStabilizer() : createPoseStabilizer(option);
}

/** Tạo hàm đo dùng chung cho cả khớp rep và luật kiểm tra trong cùng một khung hình. */
export function createFrameMeasurer(config: FrameMeasureConfig, px: readonly Landmark[], tMs: number): MeasureFn {
  const { stabilizer, minVisibility, use3d } = config;
  if (stabilizer !== null) {
    return (joint) => stabilizer.measureJoint(px, joint, { tMs, minVisibility, use3d });
  }
  return (joint) => measureJoint(px, joint, minVisibility, { use3d });
}
