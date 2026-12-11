/**
 * Đọc và định dạng nguồn gốc ngưỡng (`shared/constants/pose-rules-provenance.json`) cho tấm "Vì sao?"
 * ở màn tổng kết AI trainer (spec fe-ai-trainer-ux-v3 §2.6, ai-pose-standards-v3 §2.3).
 * Hàm thuần, thu hẹp kiểu JSON không dùng `any`.
 */
import type { DetectedIssue } from '@/types/ai-trainer';
import type { ExerciseRule, FormCheck } from '@/types/pose';
import { formatNumber } from '@/utils/format';

import rawProvenance from '../../../../shared/constants/pose-rules-provenance.json';

export type EvidenceLevel = 'A' | 'B' | 'C';
export type ProvenanceStatus = 'draft' | 'reviewed';

export type ProvenanceReference = { title: string; authors: string | null; year: number | null };
export type ProvenanceLiterature = { ref_id: string; claim: string; locator: string };
export type ProvenanceMeasurementError = { mae_deg: number };
export type ProvenanceItem = {
  angle_definition: string;
  evidence_level: EvidenceLevel;
  literature: readonly ProvenanceLiterature[];
  measurement_error: ProvenanceMeasurementError | null;
  status: ProvenanceStatus;
};
export type ProvenanceExercise = { view: 'side' | 'front'; items: Readonly<Record<string, ProvenanceItem>> };
export type ProvenanceFile = {
  version: number;
  rules_sha256: string;
  references: Readonly<Record<string, ProvenanceReference>>;
  exercises: Readonly<Record<string, ProvenanceExercise>>;
};
export type WhyReference = { refId: string; title: string; year: number | null; claim: string; locator: string };

export type WhyInfo = {
  /** Dòng so sánh góc đo và ngưỡng ± biên, vd "Góc đo 142° · ngưỡng ≥ 150° ± 5°". */
  measurementLine: string;
  angleDefinition: string;
  evidenceLevel: EvidenceLevel;
  evidenceLabel: string;
  /** Sai số đo MAE (vd "3,2°") hoặc "Chưa đo" khi `measurement_error` là null. */
  maeText: string;
  /** `true` khi `status === 'draft'`, để UI hiện nhãn chữ "Chưa duyệt". */
  isDraft: boolean;
  references: readonly WhyReference[];
};

export type WhyInput = {
  provenance: ProvenanceFile;
  slug: string | null | undefined;
  code: string;
  rule: ExerciseRule | null | undefined;
  issues: readonly DetectedIssue[];
};

type ThresholdSpec = { kind: 'angle' | 'ratio'; min: number | null; max: number | null; margin: number };

const NO_VALUE = '—';
const UNMEASURED_MAE = 'Chưa đo';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function parseReference(raw: unknown): ProvenanceReference | null {
  if (!isRecord(raw)) return null;
  const title = readString(raw.title);
  return title === null ? null : { title, authors: readString(raw.authors), year: readFiniteNumber(raw.year) };
}

function parseLiterature(raw: unknown): ProvenanceLiterature | null {
  if (!isRecord(raw)) return null;
  const refId = readString(raw.ref_id);
  const claim = readString(raw.claim);
  const locator = readString(raw.locator);
  if (refId === null || claim === null || locator === null) return null;
  return { ref_id: refId, claim, locator };
}

function parseMeasurementError(raw: unknown): ProvenanceMeasurementError | null {
  if (!isRecord(raw)) return null;
  const maeDeg = readFiniteNumber(raw.mae_deg);
  return maeDeg === null ? null : { mae_deg: maeDeg };
}

function parseEvidenceLevel(raw: unknown): EvidenceLevel | null {
  return raw === 'A' || raw === 'B' || raw === 'C' ? raw : null;
}

function parseLiteratureList(raw: unknown): ProvenanceLiterature[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseLiterature).filter((entry): entry is ProvenanceLiterature => entry !== null);
}

function parseItem(raw: unknown): ProvenanceItem | null {
  if (!isRecord(raw)) return null;
  const angleDefinition = readString(raw.angle_definition);
  const evidenceLevel = parseEvidenceLevel(raw.evidence_level);
  const status = raw.status === 'reviewed' ? 'reviewed' : raw.status === 'draft' ? 'draft' : null;
  if (angleDefinition === null || evidenceLevel === null || status === null) return null;
  return {
    angle_definition: angleDefinition,
    evidence_level: evidenceLevel,
    literature: parseLiteratureList(raw.literature),
    measurement_error: parseMeasurementError(raw.measurement_error),
    status,
  };
}

function parseRecord<T>(raw: unknown, parseValue: (value: unknown) => T | null): Record<string, T> {
  if (!isRecord(raw)) return {};
  const result: Record<string, T> = {};
  for (const [key, value] of Object.entries(raw)) {
    const parsed = parseValue(value);
    if (parsed !== null) result[key] = parsed;
  }
  return result;
}

function parseExercise(raw: unknown): ProvenanceExercise | null {
  if (!isRecord(raw) || !isRecord(raw.items)) return null;
  const view = raw.view === 'front' ? 'front' : raw.view === 'side' ? 'side' : null;
  if (view === null) return null;
  return { view, items: parseRecord(raw.items, parseItem) };
}

function parseProvenance(raw: unknown): ProvenanceFile {
  if (!isRecord(raw)) return { version: 1, rules_sha256: '', references: {}, exercises: {} };
  return {
    version: readFiniteNumber(raw.version) ?? 1,
    rules_sha256: readString(raw.rules_sha256) ?? '',
    references: parseRecord(raw.references, parseReference),
    exercises: parseRecord(raw.exercises, parseExercise),
  };
}

const PROVENANCE: ProvenanceFile = parseProvenance(rawProvenance);

function extractRatioThreshold(check: FormCheck): ThresholdSpec | null {
  const min = check.min_ratio ?? null;
  const max = check.max_ratio ?? null;
  if (min === null && max === null) return null;
  return { kind: 'ratio', min, max, margin: 0 };
}

function extractAngleThreshold(check: FormCheck): ThresholdSpec | null {
  const min = check.min_deg ?? null;
  const max = check.max_deg ?? null;
  if (min === null && max === null) return null;
  return { kind: 'angle', min, max, margin: check.margin_deg ?? 0 };
}

function extractCheckThreshold(check: FormCheck): ThresholdSpec | null {
  if (check.type === 'x_alignment' || check.type === 'knee_valgus') return extractRatioThreshold(check);
  return extractAngleThreshold(check);
}

function extractThreshold(rule: ExerciseRule | null | undefined, code: string): ThresholdSpec | null {
  if (rule == null) return null;
  const check = rule.checks.find((item) => item.mistake_code === code);
  if (check !== undefined) return extractCheckThreshold(check);
  if (rule.rep != null && rule.rep.partial_mistake_code === code) {
    return rule.rep.start === 'extended'
      ? { kind: 'angle', min: null, max: rule.rep.partial_deg, margin: 0 }
      : { kind: 'angle', min: rule.rep.partial_deg, max: null, margin: 0 };
  }
  return null;
}

function formatBounds(min: number | null, max: number | null, digits: number, unit: string): string {
  if (min !== null && max !== null) return `${formatNumber(min, digits)}${unit}–${formatNumber(max, digits)}${unit}`;
  if (min !== null) return `≥ ${formatNumber(min, digits)}${unit}`;
  return max !== null ? `≤ ${formatNumber(max, digits)}${unit}` : NO_VALUE;
}

function formatThreshold(threshold: ThresholdSpec | null): string {
  if (threshold === null) return NO_VALUE;
  const isRatio = threshold.kind === 'ratio';
  const base = formatBounds(threshold.min, threshold.max, isRatio ? 2 : 1, isRatio ? '' : '°');
  if (base === NO_VALUE || isRatio) return base;
  return `${base} ± ${formatNumber(threshold.margin, 1)}°`;
}

function deviationFromThreshold(value: number, threshold: ThresholdSpec): number {
  const { min, max } = threshold;
  if (min !== null && max !== null) {
    if (value < min) return min - value;
    return value > max ? value - max : 0;
  }
  if (min !== null) return min - value;
  return max !== null ? value - max : 0;
}

/**
 * Chọn góc đo đại diện cho một mã lỗi từ danh sách `DetectedIssue`:
 * lấy giá trị `measured_angle_deg` khác null lệch xa ngưỡng nhất (hoà thì giữ lần gặp đầu tiên).
 * Khi không có ngưỡng số thì lấy giá trị đo đầu tiên; không có mẫu nào trả `null`.
 */
function pickMeasuredValue(
  issues: readonly DetectedIssue[],
  code: string,
  threshold: ThresholdSpec | null,
): number | null {
  let chosen: number | null = null;
  let bestDeviation = -Infinity;
  for (const issue of issues) {
    if (issue.mistake_code !== code || issue.measured_angle_deg === null) continue;
    const angle = issue.measured_angle_deg;
    if (!Number.isFinite(angle)) continue;
    if (threshold === null) return angle;
    const deviation = deviationFromThreshold(angle, threshold);
    if (chosen === null || deviation > bestDeviation) {
      chosen = angle;
      bestDeviation = deviation;
    }
  }
  return chosen;
}

function formatMeasurementLine(measured: number | null, threshold: ThresholdSpec | null): string {
  const thresholdText = formatThreshold(threshold);
  if (threshold?.kind === 'ratio') {
    const valueText = measured === null ? NO_VALUE : formatNumber(measured, 2);
    return `Đo ${valueText} · ngưỡng ${thresholdText}`;
  }
  const valueText = measured === null ? NO_VALUE : `${formatNumber(measured, 1)}°`;
  return `Góc đo ${valueText} · ngưỡng ${thresholdText}`;
}

function lookupItem(provenance: ProvenanceFile, slug: string | null | undefined, code: string): ProvenanceItem | null {
  if (!slug || !Object.hasOwn(provenance.exercises, slug)) return null;
  const exercise = provenance.exercises[slug];
  if (exercise === undefined || !Object.hasOwn(exercise.items, code)) return null;
  return exercise.items[code] ?? null;
}

function resolveReferences(
  item: ProvenanceItem,
  references: Readonly<Record<string, ProvenanceReference>>,
): WhyReference[] {
  return item.literature.map((entry) => {
    const ref = Object.hasOwn(references, entry.ref_id) ? references[entry.ref_id] : undefined;
    return {
      refId: entry.ref_id,
      title: ref?.title ?? entry.ref_id,
      year: ref?.year ?? null,
      claim: entry.claim,
      locator: entry.locator,
    };
  });
}

/** Dựng nội dung hiển thị cho tấm "Vì sao?" từ một nguồn provenance truyền vào (hỗ trợ test thuần). */
export function buildWhyInfo({ provenance, slug, code, rule, issues }: WhyInput): WhyInfo | null {
  const item = lookupItem(provenance, slug, code);
  if (item === null) return null;
  const threshold = extractThreshold(rule, code);
  const measured = pickMeasuredValue(issues, code, threshold);
  return {
    measurementLine: formatMeasurementLine(measured, threshold),
    angleDefinition: item.angle_definition,
    evidenceLevel: item.evidence_level,
    evidenceLabel: `Mức ${item.evidence_level}`,
    maeText: item.measurement_error === null ? UNMEASURED_MAE : `${formatNumber(item.measurement_error.mae_deg, 1)}°`,
    isDraft: item.status === 'draft',
    references: resolveReferences(item, provenance.references),
  };
}

/** Tra nguồn gốc ngưỡng của một mã lỗi trong `shared/constants/pose-rules-provenance.json`; thiếu item trả `null`. */
export function whyInfo(
  slug: string | null | undefined,
  code: string,
  rule: ExerciseRule | null | undefined,
  issues: readonly DetectedIssue[],
): WhyInfo | null {
  return buildWhyInfo({ provenance: PROVENANCE, slug, code, rule, issues });
}
