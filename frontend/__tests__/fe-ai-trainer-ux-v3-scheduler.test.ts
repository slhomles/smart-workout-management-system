/**
 * Unit test cho bộ lập lịch lời nhắc thuần `createCueScheduler`
 * (spec fe-ai-trainer-ux-v3 §2.3, §5: AIUX-01, AIUX-02, AIUX-03, AIUX-06, AIUX-08).
 */
import * as Speech from 'expo-speech';

import { BANNER_MIN_MS, SPEECH_COOLDOWN_MS } from '@/screens/ai-trainer/constants';
import {
  createCueScheduler,
  type CueFrame,
  type SpeechCue,
} from '@/screens/ai-trainer/feedback/cue-scheduler';
import { createSpeechAdapter, SPEECH_LANGUAGE, type SpeechAdapter } from '@/screens/ai-trainer/feedback/speech';
import type { ExerciseMistake } from '@/types/exercise-wiki';

import { SQ_DETAIL } from '../test-utils/fe-ai-trainer-fixtures';

jest.mock('expo-speech', () => ({ speak: jest.fn(), stop: jest.fn() }));

const NO_CUE_MISTAKE: ExerciseMistake = {
  id: 99,
  code: 'SQUAT_HEEL_RISE',
  title: 'Nhón gót chân',
  description: null,
  correction_cue: null,
  at_risk_joint: 'ankle',
  is_ai_detectable: true,
  display_order: 5,
};

const MISTAKES: readonly ExerciseMistake[] = [...SQ_DETAIL.mistakes, NO_CUE_MISTAKE];

function trackingFrame(tMs: number, overrides: Partial<Omit<CueFrame, 't_ms' | 'stage'>> = {}): CueFrame {
  return {
    t_ms: tMs,
    stage: 'tracking',
    seconds_left: null,
    violations: [],
    partial_code: null,
    completed_rep_count: null,
    ...overrides,
  };
}

function aligningFrame(tMs: number, secondsLeft: number | null): CueFrame {
  return {
    t_ms: tMs,
    stage: 'aligning',
    seconds_left: secondsLeft,
    violations: [],
    partial_code: null,
    completed_rep_count: null,
  };
}

function emitToSpeech(cues: readonly SpeechCue[], adapter: SpeechAdapter): void {
  for (const cue of cues) {
    if (cue.interrupt) adapter.stop();
    adapter.speak(cue.text);
  }
}

describe('createCueScheduler', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('AIUX-01 ưu tiên critical hơn warning; warning chỉ hiện khi critical hết và đủ thời gian tối thiểu', () => {
    const scheduler = createCueScheduler(MISTAKES);

    // Khung có cả warning và critical -> chỉ hiện và nói critical (interrupt: true).
    const first = scheduler.next(
      trackingFrame(1000, {
        violations: [
          { mistake_code: 'SQUAT_KNEE_VALGUS', severity: 'warning' },
          { mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' },
        ],
      }),
    );
    expect(first.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(first.speech).toEqual([
      {
        kind: 'mistake',
        text: 'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
        interrupt: true,
      },
    ]);

    scheduler.speechEnded(1500);

    // Critical đã hết ở 1800 ms nhưng chưa đủ BANNER_MIN_MS (1200 ms) -> giữ banner critical, chưa hiện warning.
    const beforeMin = scheduler.next(
      trackingFrame(1000 + BANNER_MIN_MS - 1, {
        violations: [{ mistake_code: 'SQUAT_KNEE_VALGUS', severity: 'warning' }],
      }),
    );
    expect(beforeMin.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(beforeMin.speech).toEqual([]);

    // Đủ BANNER_MIN_MS và critical đã hết -> chuyển sang warning và nói lời nhắc warning (không ngắt lời).
    const afterMin = scheduler.next(
      trackingFrame(1000 + BANNER_MIN_MS, {
        violations: [{ mistake_code: 'SQUAT_KNEE_VALGUS', severity: 'warning' }],
      }),
    );
    expect(afterMin.banner_code).toBe('SQUAT_KNEE_VALGUS');
    expect(afterMin.speech).toEqual([
      {
        kind: 'mistake',
        text: 'Đẩy gối hướng theo mũi chân, siết mông.',
        interrupt: false,
      },
    ]);
  });

  it('AIUX-01 critical đè ngay warning khi chưa đủ 1200 ms; cùng mức ưu tiên theo thứ tự xuất hiện và không ngắt lời bởi warning', () => {
    const scheduler = createCueScheduler(MISTAKES);

    // Lỗi partial (ưu tiên thấp nhất) hiện trước.
    const partialOut = scheduler.next(trackingFrame(0, { partial_code: 'SQUAT_SHALLOW_DEPTH' }));
    expect(partialOut.banner_code).toBe('SQUAT_SHALLOW_DEPTH');
    expect(partialOut.speech).toEqual([
      { kind: 'mistake', text: 'Hạ thêm đến khi hông ngang hoặc thấp hơn gối.', interrupt: false },
    ]);

    // Warning đè partial ngay dù mới 200 ms, nhưng vì đang nói (chưa speechEnded) nên không ngắt lời.
    const warnOut = scheduler.next(
      trackingFrame(200, {
        violations: [
          { mistake_code: 'SQUAT_KNEE_VALGUS', severity: 'warning' },
          { mistake_code: 'SQUAT_HEEL_RISE', severity: 'warning' },
        ],
        partial_code: 'SQUAT_SHALLOW_DEPTH',
      }),
    );
    expect(warnOut.banner_code).toBe('SQUAT_KNEE_VALGUS');
    expect(warnOut.speech).toEqual([]);

    // Critical đè ngay warning ở 500 ms và được phép ngắt lời (interrupt: true).
    const critOut = scheduler.next(
      trackingFrame(500, {
        violations: [
          { mistake_code: 'SQUAT_KNEE_VALGUS', severity: 'warning' },
          { mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' },
        ],
      }),
    );
    expect(critOut.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(critOut.speech).toEqual([
      {
        kind: 'mistake',
        text: 'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
        interrupt: true,
      },
    ]);
  });

  it('AIUX-02 lỗi chỉ kéo dài 1 khung vẫn giữ banner ít nhất 1200 ms rồi tắt, không kéo dài thêm sau khi đủ 1200 ms', () => {
    expect(BANNER_MIN_MS).toBe(1200);
    const scheduler = createCueScheduler(MISTAKES);

    // Lỗi chỉ xuất hiện đúng 1 khung ở t = 5000.
    expect(
      scheduler.next(
        trackingFrame(5000, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).banner_code,
    ).toBe('SQUAT_BACK_ROUNDING');

    // Ở t = 6199 (1199 ms < 1200 ms): lỗi đã hết nhưng banner vẫn giữ.
    expect(scheduler.next(trackingFrame(6199)).banner_code).toBe('SQUAT_BACK_ROUNDING');

    // Ở t = 6200 (đủ 1200 ms): banner tắt.
    expect(scheduler.next(trackingFrame(6200)).banner_code).toBeNull();

    // Tương thích nhịp SEQ trong AITR-14: F7 (14500) và F8 (15500) có lỗi, F9 (16000) hết lỗi -> 1500 ms >= 1200 ms nên tắt ở F9.
    expect(
      scheduler.next(
        trackingFrame(14500, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).banner_code,
    ).toBe('SQUAT_BACK_ROUNDING');
    expect(
      scheduler.next(
        trackingFrame(15500, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).banner_code,
    ).toBe('SQUAT_BACK_ROUNDING');
    expect(scheduler.next(trackingFrame(16000)).banner_code).toBeNull();

    // F13 (18500): rep 3 thiếu biên độ -> banner hiện SQUAT_SHALLOW_DEPTH.
    expect(
      scheduler.next(
        trackingFrame(18500, {
          partial_code: 'SQUAT_SHALLOW_DEPTH',
          completed_rep_count: 3,
        }),
      ).banner_code,
    ).toBe('SQUAT_SHALLOW_DEPTH');
  });

  it('AIUX-03 không nói lại cùng mã lỗi trong 4 giây, sau 4 giây nói lại; speak dùng correction_cue hoặc tên lỗi với language vi-VN', () => {
    expect(SPEECH_COOLDOWN_MS).toBe(4000);
    const scheduler = createCueScheduler(MISTAKES);
    const speech = createSpeechAdapter();
    expect(speech.isAvailable).toBe(true);

    // Lần 1 ở t = 0: nói correction_cue với vi-VN.
    emitToSpeech(
      scheduler.next(
        trackingFrame(0, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).speech,
      speech,
    );
    scheduler.speechEnded(500);
    expect(Speech.speak).toHaveBeenCalledTimes(1);
    expect(Speech.speak).toHaveBeenLastCalledWith(
      'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
      { language: SPEECH_LANGUAGE },
    );

    // Banner tắt ở 1200 ms.
    expect(scheduler.next(trackingFrame(1200)).banner_code).toBeNull();

    // Lặp lại cùng mã ở 2000 ms (< 4000 ms): banner hiện lại nhưng không nói lại.
    const repeatEarly = scheduler.next(
      trackingFrame(2000, {
        violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
      }),
    );
    expect(repeatEarly.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(repeatEarly.speech).toEqual([]);
    emitToSpeech(repeatEarly.speech, speech);
    expect(Speech.speak).toHaveBeenCalledTimes(1);

    // Tắt banner ở 3200 ms, lặp lại ở 3999 ms (vẫn < 4000 ms) -> vẫn không nói.
    expect(scheduler.next(trackingFrame(3200)).banner_code).toBeNull();
    expect(
      scheduler.next(
        trackingFrame(3999, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).speech,
    ).toEqual([]);

    // Tắt banner ở 5200 ms rồi lặp lại ở 5500 ms (>= 4000 ms) -> nói lại.
    expect(scheduler.next(trackingFrame(5200)).banner_code).toBeNull();
    const repeatAfterCooldown = scheduler.next(
      trackingFrame(5500, {
        violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
      }),
    );
    emitToSpeech(repeatAfterCooldown.speech, speech);
    scheduler.speechEnded(6000);
    expect(Speech.speak).toHaveBeenCalledTimes(2);
    expect(Speech.speak).toHaveBeenLastCalledWith(
      'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
      { language: 'vi-VN' },
    );

    // Đúng mốc 4000 ms từ lần nói 5500 (t = 9500): nói lại.
    expect(scheduler.next(trackingFrame(6700)).banner_code).toBeNull();
    emitToSpeech(
      scheduler.next(
        trackingFrame(9500, {
          violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
        }),
      ).speech,
      speech,
    );
    scheduler.speechEnded(9800);
    expect(Speech.speak).toHaveBeenCalledTimes(3);

    // Lỗi có correction_cue = null -> nói tên lỗi (title) với language vi-VN; cooldown tách biệt từng mã.
    expect(scheduler.next(trackingFrame(10700)).banner_code).toBeNull();
    emitToSpeech(
      scheduler.next(
        trackingFrame(10800, {
          violations: [{ mistake_code: 'SQUAT_HEEL_RISE', severity: 'warning' }],
        }),
      ).speech,
      speech,
    );
    expect(Speech.speak).toHaveBeenCalledTimes(4);
    expect(Speech.speak).toHaveBeenLastCalledWith('Nhón gót chân', { language: 'vi-VN' });
  });

  it('AIUX-06 đọc đếm ngược 3, 2, 1, Bắt đầu mỗi câu đúng một lần và cho phép đọc lại nếu mất khung', () => {
    const scheduler = createCueScheduler(MISTAKES);
    const spoken: SpeechCue[] = [];
    const feed = (frame: CueFrame) => {
      const out = scheduler.next(frame);
      expect(out.banner_code).toBeNull();
      spoken.push(...out.speech);
    };

    // Chưa vào khung -> không nói gì.
    feed(aligningFrame(0, null));
    // Lặp lại cùng seconds_left qua nhiều khung -> chỉ nói mỗi số một lần.
    feed(aligningFrame(1000, 3));
    feed(aligningFrame(1300, 3));
    feed(aligningFrame(2000, 2));
    feed(aligningFrame(2400, 2));
    feed(aligningFrame(3000, 1));
    feed(aligningFrame(3500, 1));

    // Sang tracking -> khung đầu tiên nói "Bắt đầu", các khung sau không lặp lại.
    const start1 = scheduler.next(trackingFrame(4000));
    const start2 = scheduler.next(trackingFrame(4500));
    spoken.push(...start1.speech, ...start2.speech);

    expect(spoken).toEqual([
      { kind: 'countdown', text: '3', interrupt: true },
      { kind: 'countdown', text: '2', interrupt: true },
      { kind: 'countdown', text: '1', interrupt: true },
      { kind: 'countdown', text: 'Bắt đầu', interrupt: true },
    ]);

    // Kiểm thử nhánh mất khung (seconds_left về null) đặt lại đếm ngược.
    const retryScheduler = createCueScheduler(MISTAKES);
    expect(retryScheduler.next(aligningFrame(0, 3)).speech.map((cue) => cue.text)).toEqual(['3']);
    expect(retryScheduler.next(aligningFrame(1000, 2)).speech.map((cue) => cue.text)).toEqual(['2']);
    expect(retryScheduler.next(aligningFrame(1500, null)).speech).toEqual([]);
    expect(retryScheduler.next(aligningFrame(2000, 3)).speech.map((cue) => cue.text)).toEqual(['3']);
    expect(retryScheduler.next(aligningFrame(3000, 2)).speech.map((cue) => cue.text)).toEqual(['2']);
    expect(retryScheduler.next(aligningFrame(4000, 1)).speech.map((cue) => cue.text)).toEqual(['1']);
    expect(retryScheduler.next(trackingFrame(5000)).speech.map((cue) => cue.text)).toEqual(['Bắt đầu']);
  });

  it('AIUX-08 đọc số rep sau khi lời nhắc lỗi kết thúc, không đè lời nhắc đang nói và chỉ giữ rep mới nhất', () => {
    const scheduler = createCueScheduler(MISTAKES);

    // Đang nói lời nhắc lỗi critical.
    const mistakeOut = scheduler.next(
      trackingFrame(1000, {
        violations: [{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' }],
      }),
    );
    expect(mistakeOut.speech).toHaveLength(1);
    expect(mistakeOut.speech[0]?.kind).toBe('mistake');

    // Rep 1 hoàn thành khi lời nhắc lỗi đang nói -> xếp hàng, chưa phát.
    const rep1WhileSpeaking = scheduler.next(trackingFrame(1400, { completed_rep_count: 1 }));
    expect(rep1WhileSpeaking.speech).toEqual([]);

    // Rep 2 hoàn thành trước khi lời nhắc lỗi xong -> ghi đè hàng đợi bằng số rep mới nhất (2).
    const rep2WhileSpeaking = scheduler.next(trackingFrame(1800, { completed_rep_count: 2 }));
    expect(rep2WhileSpeaking.speech).toEqual([]);

    // Khi TTS báo nói xong -> nhả số rep mới nhất ("2"), không ngắt lời.
    const afterMistake = scheduler.speechEnded(2000);
    expect(afterMistake.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(afterMistake.speech).toEqual([{ kind: 'rep', text: '2', interrupt: false }]);

    // Xong câu đọc rep -> không còn câu xếp hàng.
    const afterRep = scheduler.speechEnded(2300);
    expect(afterRep.speech).toEqual([]);

    // Khi không đang nói -> rep 3 được đọc ngay lập tức.
    const rep3Idle = scheduler.next(trackingFrame(3000, { completed_rep_count: 3 }));
    expect(rep3Idle.speech).toEqual([{ kind: 'rep', text: '3', interrupt: false }]);
    scheduler.speechEnded(3300);

    // Cùng khung vừa có lỗi mới vừa xong rep -> nói lỗi trước, số rep nhả ở speechEnded.
    const sameFrame = scheduler.next(
      trackingFrame(4000, {
        partial_code: 'SQUAT_SHALLOW_DEPTH',
        completed_rep_count: 4,
      }),
    );
    expect(sameFrame.speech).toEqual([
      { kind: 'mistake', text: 'Hạ thêm đến khi hông ngang hoặc thấp hơn gối.', interrupt: false },
    ]);
    expect(scheduler.speechEnded(4500).speech).toEqual([{ kind: 'rep', text: '4', interrupt: false }]);
  });

  it('reset đưa bộ lập lịch về trạng thái ban đầu và không mutate dữ liệu khung đầu vào', () => {
    const scheduler = createCueScheduler(MISTAKES);
    const violations = Object.freeze([{ mistake_code: 'SQUAT_BACK_ROUNDING', severity: 'critical' as const }]);
    const frozenFrame = Object.freeze(trackingFrame(100, { violations, completed_rep_count: 1 }));

    expect(scheduler.next(aligningFrame(0, 3)).speech.map((cue) => cue.text)).toEqual(['3']);
    const beforeReset = scheduler.next(frozenFrame);
    expect(beforeReset.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(beforeReset.speech.map((cue) => cue.kind)).toEqual(['countdown', 'mistake']);

    scheduler.reset();

    // Sau reset: không còn hàng đợi rep, cooldown đã xoá, đếm ngược đọc lại từ đầu.
    expect(scheduler.speechEnded(200)).toEqual({ banner_code: null, speech: [] });
    expect(scheduler.next(aligningFrame(300, 3)).speech.map((cue) => cue.text)).toEqual(['3']);
    const afterReset = scheduler.next(trackingFrame(400, { violations }));
    expect(afterReset.banner_code).toBe('SQUAT_BACK_ROUNDING');
    expect(afterReset.speech.map((cue) => cue.kind)).toEqual(['countdown', 'mistake']);
  });
});
