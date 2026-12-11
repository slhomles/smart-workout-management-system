/**
 * Validator và bộ chuyển đổi chuỗi landmark C4 `sw-landmarks/v1` sang `PoseFrame[]` (spec fe-pose-engine-v3 §2.3,
 * ai-pose-eval-data §2.11). Bỏ qua `labels`, `origin` và mọi key lạ; lỗi dữ liệu ném `ReplayInputError` kèm `path`.
 */
import type { PoseFrame } from '@/types/ai-trainer';
import { POSE_RULES, type Landmark, type PoseRulesFile } from '@/utils/pose';

export class ReplayInputError extends Error {
  readonly path: string;

  constructor(path: string, reason: string) {
    super(`Chuỗi landmark C4 không hợp lệ tại "${path}": ${reason}`);
    this.name = 'ReplayInputError';
    this.path = path;
    // Babel hạ `class extends Error` có thể làm mất prototype, khiến `instanceof ReplayInputError` sai.
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export type SequenceSource = 'repcount_a' | 'ec3d_synth' | 'penn_action';

export type LandmarkSequenceMeta = {
  schema: 'sw-landmarks/v1';
  sequence_id: string;
  exercise_slug: string;
  source: SequenceSource;
  fps: number;
  width: number;
  height: number;
  layout: 'blazepose33';
  model_id: string | null;
};

export type ParsedLandmarkSequence = {
  frames: PoseFrame[];
  meta: LandmarkSequenceMeta;
};

type JsonObject = Record<string, unknown>;
type FrameDimensions = { width: number; height: number };

const EXPECTED_SCHEMA = 'sw-landmarks/v1';
const EXPECTED_LAYOUT = 'blazepose33';
const ALLOWED_SOURCES: readonly SequenceSource[] = ['repcount_a', 'ec3d_synth', 'penn_action'];
const BLAZEPOSE_LANDMARK_COUNT = 33;
const LANDMARK_TUPLE_LENGTH = 4;

function fail(path: string, reason: string): never {
  throw new ReplayInputError(path, reason);
}

function isPlainObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function expectObject(value: unknown, path: string): JsonObject {
  if (!isPlainObject(value)) fail(path, 'phải là object');
  return value;
}

function expectNonEmptyString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) fail(path, 'phải là chuỗi không rỗng');
  return value;
}

function expectSource(value: unknown): SequenceSource {
  if (typeof value !== 'string' || !ALLOWED_SOURCES.includes(value as SequenceSource)) {
    fail('source', `phải là một trong ${ALLOWED_SOURCES.join(', ')}`);
  }
  return value as SequenceSource;
}

function expectPositiveFinite(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    fail(path, 'phải là số hữu hạn > 0');
  }
  return value;
}

function expectPositiveInt(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    fail(path, 'phải là số nguyên hữu hạn > 0');
  }
  return value;
}

function expectFiniteCoord(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(path, 'phải là số hữu hạn');
  }
  return value;
}

function expectVisibility(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1) {
    fail(path, 'phải là số hữu hạn trong [0, 1]');
  }
  return value;
}

function expectOptionalModelId(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') fail('model_id', 'phải là chuỗi hoặc null');
  return value;
}

function parseLandmarkPoint(raw: unknown, path: string): Landmark {
  if (!Array.isArray(raw) || raw.length !== LANDMARK_TUPLE_LENGTH) {
    fail(path, `phải là mảng đúng ${LANDMARK_TUPLE_LENGTH} phần tử [x, y, z, visibility]`);
  }
  return {
    x: expectFiniteCoord(raw[0], `${path}.0`),
    y: expectFiniteCoord(raw[1], `${path}.1`),
    z: expectFiniteCoord(raw[2], `${path}.2`),
    visibility: expectVisibility(raw[3], `${path}.3`),
  };
}

function parseFrameLandmarks(raw: unknown, path: string): Landmark[] {
  if (raw === null) return [];
  if (!Array.isArray(raw) || raw.length !== BLAZEPOSE_LANDMARK_COUNT) {
    fail(path, `phải là null hoặc mảng đúng ${BLAZEPOSE_LANDMARK_COUNT} điểm`);
  }
  return raw.map((point: unknown, idx) => parseLandmarkPoint(point, `${path}.${idx}`));
}

function expectFrameTimestamp(value: unknown, path: string, prevTMs: number | null): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    fail(path, 'phải là số nguyên hữu hạn >= 0');
  }
  if (prevTMs !== null && value <= prevTMs) {
    fail(path, 'phải tăng nghiêm ngặt so với khung trước');
  }
  return value;
}

function parseFrame(raw: unknown, index: number, prevTMs: number | null, dims: FrameDimensions): PoseFrame {
  const path = `frames.${index}`;
  const frameObj = expectObject(raw, path);
  const tMs = expectFrameTimestamp(frameObj.t_ms, `${path}.t_ms`, prevTMs);
  const landmarks = parseFrameLandmarks(frameObj.landmarks, `${path}.landmarks`);
  return { t_ms: tMs, landmarks, width: dims.width, height: dims.height };
}

function parseFrames(raw: unknown, dims: FrameDimensions): PoseFrame[] {
  if (!Array.isArray(raw) || raw.length < 1) fail('frames', 'phải là mảng có ít nhất 1 khung');
  const frames: PoseFrame[] = [];
  let prevTMs: number | null = null;
  for (let i = 0; i < raw.length; i += 1) {
    const frame = parseFrame(raw[i], i, prevTMs, dims);
    frames.push(frame);
    prevTMs = frame.t_ms;
  }
  return frames;
}

function parseMeta(root: JsonObject, rules: PoseRulesFile): LandmarkSequenceMeta {
  if (root.schema !== EXPECTED_SCHEMA) fail('schema', `phải là "${EXPECTED_SCHEMA}"`);
  const sequenceId = expectNonEmptyString(root.sequence_id, 'sequence_id');
  const exerciseSlug = expectNonEmptyString(root.exercise_slug, 'exercise_slug');
  if (!Object.hasOwn(rules.exercises, exerciseSlug)) {
    fail('exercise_slug', `không có luật cho bài "${exerciseSlug}"`);
  }
  const source = expectSource(root.source);
  const fps = expectPositiveFinite(root.fps, 'fps');
  const width = expectPositiveInt(root.width, 'width');
  const height = expectPositiveInt(root.height, 'height');
  if (root.layout !== EXPECTED_LAYOUT) fail('layout', `phải là "${EXPECTED_LAYOUT}"`);
  const modelId = expectOptionalModelId(root.model_id);
  return {
    schema: EXPECTED_SCHEMA,
    sequence_id: sequenceId,
    exercise_slug: exerciseSlug,
    source,
    fps,
    width,
    height,
    layout: EXPECTED_LAYOUT,
    model_id: modelId,
  };
}

/** Kiểm hợp đồng C4 `sw-landmarks/v1` và chuyển thành `{ frames, meta }` để đưa vào `runReplay`. */
export function parseLandmarkSequence(raw: unknown, rules: PoseRulesFile = POSE_RULES): ParsedLandmarkSequence {
  const root = expectObject(raw, '');
  const meta = parseMeta(root, rules);
  const frames = parseFrames(root.frames, { width: meta.width, height: meta.height });
  return { frames, meta };
}
