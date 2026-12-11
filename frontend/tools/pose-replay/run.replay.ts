/// <reference types="node" />
/**
 * Lớp I/O chạy replay hàng loạt C4 -> C5 bằng Jest (`jest.replay.config.js`, spec fe-pose-engine-v3 §2.3, §6 ý 4).
 * Đọc `SW_REPLAY_IN`, `SW_REPLAY_OUT`, `SW_REPLAY_PROFILE` (`v3` mặc định), `SW_REPLAY_RULES` (mặc định
 * `shared/constants/pose-rules.json`), ghi `<SW_REPLAY_OUT>/<sequence_id>.ts.json` và in tiến độ qua stdout.
 */
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

import { parseEngineProfile, type EngineProfile } from '@/screens/ai-trainer/engine-profile';
import { parseLandmarkSequence } from '@/screens/ai-trainer/replay/landmark-sequence';
import { runReplay, toReplayPrediction } from '@/screens/ai-trainer/replay/replay-run';
import { validatePoseRules, type PoseRulesFile } from '@/utils/pose';

export type ReplayEnv = Record<string, string | undefined>;

export type ReplayBatchSummary = {
  count: number;
  outputFiles: string[];
  rulesSha256: string;
  profile: EngineProfile;
};

type BatchConfig = {
  inDir: string;
  outDir: string;
  profile: EngineProfile;
  rulesPath: string;
};

const DEFAULT_RULES_PATH = path.resolve(__dirname, '../../../shared/constants/pose-rules.json');

function requireEnvPath(env: ReplayEnv, key: string): string {
  const value = env[key]?.trim();
  if (!value) throw new Error(`Thiếu biến môi trường bắt buộc ${key}`);
  return value;
}

function readBatchConfig(env: ReplayEnv): BatchConfig {
  return {
    inDir: requireEnvPath(env, 'SW_REPLAY_IN'),
    outDir: requireEnvPath(env, 'SW_REPLAY_OUT'),
    profile: parseEngineProfile(env.SW_REPLAY_PROFILE),
    rulesPath: env.SW_REPLAY_RULES?.trim() || DEFAULT_RULES_PATH,
  };
}

function loadRulesWithHash(rulesPath: string): { rules: PoseRulesFile; rulesSha256: string } {
  const rawBytes = fs.readFileSync(rulesPath);
  const rulesSha256 = crypto.createHash('sha256').update(rawBytes).digest('hex');
  const rules = validatePoseRules(JSON.parse(rawBytes.toString('utf8')));
  return { rules, rulesSha256 };
}

function listInputJsonFiles(inDir: string): string[] {
  return fs
    .readdirSync(inDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
}

function replayOneFile(
  filePath: string,
  outDir: string,
  rules: PoseRulesFile,
  meta: { profile: EngineProfile; rulesSha256: string },
): string {
  const raw: unknown = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const sequence = parseLandmarkSequence(raw, rules);
  const run = runReplay(sequence, rules, meta.profile);
  const prediction = toReplayPrediction(run, { rulesSha256: meta.rulesSha256 });
  const outPath = path.join(outDir, `${prediction.sequence_id}.ts.json`);
  fs.writeFileSync(outPath, `${JSON.stringify(prediction, null, 2)}\n`, 'utf8');
  return outPath;
}

/** Chạy replay mọi file C4 `*.json` trong `SW_REPLAY_IN` và ghi C5 vào `SW_REPLAY_OUT`. */
export function runReplayBatch(env: ReplayEnv = process.env): ReplayBatchSummary {
  const cfg = readBatchConfig(env);
  const { rules, rulesSha256 } = loadRulesWithHash(cfg.rulesPath);
  fs.mkdirSync(cfg.outDir, { recursive: true });
  const inputFiles = listInputJsonFiles(cfg.inDir);
  const outputFiles: string[] = [];

  for (let i = 0; i < inputFiles.length; i += 1) {
    const fileName = inputFiles[i];
    if (fileName === undefined) continue;
    const outPath = replayOneFile(path.join(cfg.inDir, fileName), cfg.outDir, rules, {
      profile: cfg.profile,
      rulesSha256,
    });
    outputFiles.push(outPath);
    process.stdout.write(`[replay ${i + 1}/${inputFiles.length}] ${fileName} -> ${path.basename(outPath)}\n`);
  }

  return { count: outputFiles.length, outputFiles, rulesSha256, profile: cfg.profile };
}

// Chỉ đăng ký block Jest khi chạy trực tiếp bằng `jest.replay.config.js`, tránh ảnh hưởng khi file test khác import.
const currentTestPath = typeof expect === 'function' ? expect.getState().testPath : undefined;
if (typeof test === 'function' && currentTestPath?.endsWith('.replay.ts')) {
  test('run pose replay batch', () => {
    runReplayBatch(process.env);
  });
}
