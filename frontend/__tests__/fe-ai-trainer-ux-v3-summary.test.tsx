/**
 * Test "Cách sửa" trong danh sách lỗi và tấm "Vì sao?" ở màn tổng kết AI trainer
 * (spec fe-ai-trainer-ux-v3 §2.6, §5: AIUX-11, AIUX-12). Không dùng camera thật, không gọi mạng.
 */
import { fireEvent, screen } from '@testing-library/react-native';
import { Vibration } from 'react-native';

import { AiSummary } from '@/screens/ai-trainer/AiSummary';
import { mistakeLine, tallyMistakes } from '@/screens/ai-trainer/summary-format';
import { buildWhyInfo, whyInfo, type ProvenanceFile } from '@/screens/ai-trainer/why-format';
import type { DetectedIssue, PoseSessionResult } from '@/types/ai-trainer';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import { POSE_RULES, type ExerciseRule } from '@/utils/pose';

import { SQ_DETAIL, TR } from '../test-utils/fe-ai-trainer-fixtures';
import { button, finishSeq, mockTrainerApi, renderTrainer, runToTracking } from '../test-utils/fe-ai-trainer-screen';
import { cleanupClients, renderWithClient, resetWorkoutState, withSafeArea } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/ai-trainer');
jest.mock('@/services/exercise-wiki');
jest.mock('@/services/workout');
jest.mock('@/services/auth');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
  Stack: () => null,
}));
// Camera native và MediaPipe không chạy trong jest: thay nguyên module (spec fe-ai-trainer §5, §6 ý 5).
jest.mock('@/screens/ai-trainer/camera', () => ({ PoseCamera: jest.fn(() => null), useCameraAccess: jest.fn() }));
jest.mock('@/utils/pose', () => ({ ...jest.requireActual('@/utils/pose'), getPoseRules: jest.fn() }));

jest.setTimeout(30_000);

const MYER_2014_TITLE =
  'The back squat: A proposed assessment of functional deficits and technical factors that limit performance';

type TestNode = { parent: TestNode | null; props?: Record<string, unknown> };

function hasModalAncestor(node: TestNode | null): boolean {
  let current = node;
  while (current !== null) {
    if (current.props?.accessibilityViewIsModal === true) return true;
    current = current.parent;
  }
  return false;
}

const SQ_DETAIL_WITH_NULL_CUE: ExerciseDetail = {
  ...SQ_DETAIL,
  mistakes: SQ_DETAIL.mistakes.map((mistake) =>
    mistake.code === 'SQUAT_SHALLOW_DEPTH' ? { ...mistake, correction_cue: null } : mistake,
  ),
};

let vibrate: jest.SpyInstance;

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockTrainerApi();
  vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
});

afterEach(async () => {
  vibrate.mockRestore();
  await cleanupClients();
});

describe('AIUX-11: "Cách sửa" trong danh sách lỗi tổng kết (spec fe-ai-trainer-ux-v3 §2.6)', () => {
  it('AIUX-11 tallyMistakes lấy correction_cue theo mã lỗi, giữ mistakeLine và trả null khi cue null', () => {
    const issues: DetectedIssue[] = [
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 1, offset_ms: 1000, severity: 'critical', measured_angle_deg: 35 },
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 2, offset_ms: 3000, severity: 'critical', measured_angle_deg: 32 },
      { mistake_code: 'SQUAT_SHALLOW_DEPTH', rep_no: 3, offset_ms: 5000, severity: 'warning', measured_angle_deg: 125 },
      { mistake_code: 'UNKNOWN_CODE', rep_no: 3, offset_ms: 6000, severity: 'warning', measured_angle_deg: null },
    ];

    const tallies = tallyMistakes(issues, SQ_DETAIL_WITH_NULL_CUE.mistakes);

    expect(tallies).toEqual([
      {
        code: 'SQUAT_BACK_ROUNDING',
        title: 'Cong lưng dưới',
        count: 2,
        correctionCue: 'Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.',
      },
      {
        code: 'SQUAT_SHALLOW_DEPTH',
        title: 'Xuống chưa đủ sâu',
        count: 1,
        correctionCue: null,
      },
      {
        code: 'UNKNOWN_CODE',
        title: 'UNKNOWN_CODE',
        count: 1,
        correctionCue: null,
      },
    ]);
    expect(mistakeLine(tallies[0]!)).toBe('Cong lưng dưới • 2 lần');
    expect(mistakeLine(tallies[1]!)).toBe('Xuống chưa đủ sâu • 1 lần');
  });

  it('AIUX-11 tổng kết hiện dòng "Cách sửa: …" riêng khi có cue, ẩn khi cue null và giữ dòng "{title} • {n} lần"', async () => {
    mockTrainerApi({ detail: SQ_DETAIL_WITH_NULL_CUE });
    await renderTrainer();
    await runToTracking();
    await finishSeq();

    // Dòng lỗi gốc phải giữ nguyên (AITR-15).
    expect(screen.getByText('Cong lưng dưới • 1 lần')).toBeTruthy();
    expect(screen.getByText('Xuống chưa đủ sâu • 1 lần')).toBeTruthy();

    // Chỉ lỗi có correction_cue khác null mới hiện dòng "Cách sửa: …" riêng biệt.
    expect(
      screen.getByText('Cách sửa: Siết bụng, giữ ngực mở, giảm độ sâu nếu chưa đủ linh hoạt hông.'),
    ).toBeTruthy();
    expect(screen.getAllByText(/^Cách sửa:/)).toHaveLength(1);
  });
});

describe('AIUX-12: Tấm "Vì sao?" và đọc provenance (spec fe-ai-trainer-ux-v3 §2.6)', () => {
  it('AIUX-12 whyInfo đọc provenance thật: góc đo xa ngưỡng nhất, ngưỡng ± biên, mức bằng chứng, tài liệu, MAE, draft; thiếu item trả null', () => {
    const squatRuleWithMargin: ExerciseRule = {
      ...TR,
      checks: TR.checks.map((check) => ({ ...check, margin_deg: 5 })),
    };
    const issues: DetectedIssue[] = [
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 1, offset_ms: 1000, severity: 'critical', measured_angle_deg: 38 },
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 2, offset_ms: 2000, severity: 'critical', measured_angle_deg: 32 },
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 3, offset_ms: 3000, severity: 'critical', measured_angle_deg: 35 },
      { mistake_code: 'SQUAT_SHALLOW_DEPTH', rep_no: 3, offset_ms: 4000, severity: 'warning', measured_angle_deg: 125 },
    ];

    const backInfo = whyInfo('barbell-back-squat', 'SQUAT_BACK_ROUNDING', squatRuleWithMargin, issues);
    expect(backInfo).not.toBeNull();
    expect(backInfo!.measurementLine).toBe('Góc đo 32° · ngưỡng ≥ 40° ± 5°');
    expect(backInfo!.angleDefinition).toContain('Góc tại hông');
    expect(backInfo!.evidenceLevel).toBe('A');
    expect(backInfo!.evidenceLabel).toBe('Mức A');
    expect(backInfo!.maeText).toBe('11°');
    expect(backInfo!.isDraft).toBe(false);
    expect(backInfo!.references.map((ref) => ref.title)).toContain(MYER_2014_TITLE);

    // Mục mức C chưa đo sai số (draft) vẫn trả đúng Chưa đo và isDraft = true.
    const curlRule = POSE_RULES.exercises['barbell-curl']!;
    const driftInfo = whyInfo('barbell-curl', 'CURL_ELBOW_DRIFT', curlRule, [
      { mistake_code: 'CURL_ELBOW_DRIFT', rep_no: 1, offset_ms: 1000, severity: 'warning', measured_angle_deg: 38 },
    ]);
    expect(driftInfo).not.toBeNull();
    expect(driftInfo!.evidenceLevel).toBe('C');
    expect(driftInfo!.evidenceLabel).toBe('Mức C');
    expect(driftInfo!.maeText).toBe('Chưa đo');
    expect(driftInfo!.isDraft).toBe(true);

    // Lỗi thiếu biên độ đọc ngưỡng từ rep.partial_deg.
    const shallowInfo = whyInfo('barbell-back-squat', 'SQUAT_SHALLOW_DEPTH', TR, issues);
    expect(shallowInfo).not.toBeNull();
    expect(shallowInfo!.measurementLine).toBe('Góc đo 125° · ngưỡng ≤ 130° ± 0°');

    // Khi không có measured_angle_deg khác null thì góc đo hiện "—".
    const noAngleInfo = whyInfo('barbell-back-squat', 'SQUAT_BACK_ROUNDING', TR, [
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 1, offset_ms: 1000, severity: 'critical', measured_angle_deg: null },
    ]);
    expect(noAngleInfo!.measurementLine).toBe('Góc đo — · ngưỡng ≥ 40° ± 0°');

    // Lỗi ngưỡng trên (max_deg) trên bài plank chọn góc vượt ngưỡng xa nhất.
    const plankRule = POSE_RULES.exercises.plank!;
    const pikeInfo = whyInfo('plank', 'PLANK_HIP_PIKE', plankRule, [
      { mistake_code: 'PLANK_HIP_PIKE', rep_no: null, offset_ms: 1000, severity: 'warning', measured_angle_deg: 28 },
      { mistake_code: 'PLANK_HIP_PIKE', rep_no: null, offset_ms: 2000, severity: 'warning', measured_angle_deg: 34 },
    ]);
    expect(pikeInfo).not.toBeNull();
    expect(pikeInfo!.measurementLine).toBe('Góc đo 34° · ngưỡng ≤ 25° ± 0°');

    // Lỗi/slug không có trong provenance trả null (kể cả key prototype).
    expect(whyInfo('barbell-back-squat', 'SQUAT_KNEE_VALGUS', TR, issues)).toBeNull();
    expect(whyInfo('unknown-slug', 'SQUAT_BACK_ROUNDING', TR, issues)).toBeNull();
    expect(whyInfo('__proto__', 'toString', TR, issues)).toBeNull();
    expect(whyInfo(null, 'SQUAT_BACK_ROUNDING', TR, issues)).toBeNull();

    // Dữ liệu provenance đã duyệt và có measurement_error.mae_deg.
    const customProvenance: ProvenanceFile = {
      version: 1,
      rules_sha256: 'abc',
      references: {
        ref1: { title: 'Bài báo sinh cơ học 2025', authors: 'Nguyễn A', year: 2025 },
      },
      exercises: {
        'barbell-back-squat': {
          view: 'side',
          items: {
            SQUAT_BACK_ROUNDING: {
              angle_definition: 'Góc vai-hông-gối',
              evidence_level: 'A',
              literature: [{ ref_id: 'ref1', claim: 'ROC hiệu chỉnh', locator: 'Bảng 2' }],
              measurement_error: { mae_deg: 3.2 },
              status: 'reviewed',
            },
          },
        },
      },
    };
    const reviewed = buildWhyInfo({
      provenance: customProvenance,
      slug: 'barbell-back-squat',
      code: 'SQUAT_BACK_ROUNDING',
      rule: squatRuleWithMargin,
      issues,
    });
    expect(reviewed).not.toBeNull();
    expect(reviewed!.evidenceLevel).toBe('A');
    expect(reviewed!.evidenceLabel).toBe('Mức A');
    expect(reviewed!.maeText).toBe('3,2°');
    expect(reviewed!.isDraft).toBe(false);
    expect(reviewed!.references[0]?.title).toBe('Bài báo sinh cơ học 2025');
  });

  it('AIUX-12 bấm "Vì sao?" của lỗi có provenance đã duyệt mở tấm modal hiện góc đo, ngưỡng, mức A, MAE, tài liệu và đóng được', async () => {
    await renderTrainer();
    await runToTracking();
    await finishSeq();

    await fireEvent.press(button('Vì sao: Cong lưng dưới'));

    // Tấm modal phải đặt accessibilityViewIsModal.
    const modalHeader = screen.getByRole('header', { name: 'Cong lưng dưới' });
    expect(hasModalAncestor(modalHeader)).toBe(true);
    expect(screen.queryByText('Chưa duyệt')).toBeNull();
    expect(screen.getByText('Góc đo 35° · ngưỡng ≥ 40° ± 0°')).toBeTruthy();
    expect(screen.getByText(/Góc tại hông giữa thân/)).toBeTruthy();
    expect(screen.getByText(/Mức A/)).toBeTruthy();
    expect(screen.getByText(/11°/)).toBeTruthy();
    expect(screen.getByText(new RegExp(MYER_2014_TITLE))).toBeTruthy();

    // Nút "Đóng" có label rõ ràng và đóng được tấm.
    const closeBtn = button('Đóng');
    expect(closeBtn).toBeTruthy();
    await fireEvent.press(closeBtn);
    expect(screen.queryByText('Góc đo 35° · ngưỡng ≥ 40° ± 0°')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Đóng' })).toBeNull();
  });

  it('AIUX-12 bấm "Vì sao?" của lỗi mức C (draft) hiện nhãn "Chưa duyệt", Mức C và Chưa đo', async () => {
    const curlRule = POSE_RULES.exercises['barbell-curl']!;
    const curlResult: PoseSessionResult = {
      rep_count: 1,
      rep_events: [],
      tempo: null,
      evaluated_frames: 10,
      violating_frames: 2,
      correct_form_pct: 80,
      issues: [
        {
          mistake_code: 'CURL_ELBOW_DRIFT',
          rep_no: 1,
          offset_ms: 1000,
          severity: 'warning',
          measured_angle_deg: 38,
        },
      ],
      stopped_at_ms: 3000,
    };

    await renderWithClient(
      withSafeArea(
        <AiSummary
          result={curlResult}
          mistakes={[
            {
              id: 901,
              code: 'CURL_ELBOW_DRIFT',
              title: 'Khuỷu tay đưa ra trước',
              description: null,
              correction_cue: null,
              at_risk_joint: 'elbow',
              is_ai_detectable: true,
              display_order: 1,
            },
          ]}
          slug="barbell-curl"
          rule={curlRule}
          session={null}
          onRetry={jest.fn()}
          onBack={jest.fn()}
          onSetSaved={jest.fn()}
        />,
      ),
    );

    await fireEvent.press(button('Vì sao: Khuỷu tay đưa ra trước'));

    const modalHeader = screen.getByRole('header', { name: 'Khuỷu tay đưa ra trước' });
    expect(hasModalAncestor(modalHeader)).toBe(true);
    expect(screen.getByText('Chưa duyệt')).toBeTruthy();
    expect(screen.getByText(/Mức C/)).toBeTruthy();
    expect(screen.getByText(/Chưa đo/)).toBeTruthy();

    await fireEvent.press(button('Đóng'));
    expect(screen.queryByText('Chưa duyệt')).toBeNull();
  });

  it('AIUX-12 bấm "Vì sao?" của lỗi không có item provenance hiện "Chưa có nguồn" và có nút "Đóng"', async () => {
    const resultWithMissingItem: PoseSessionResult = {
      rep_count: 2,
      rep_events: [],
      tempo: null,
      evaluated_frames: 20,
      violating_frames: 2,
      correct_form_pct: 90,
      issues: [
        {
          mistake_code: 'SQUAT_KNEE_VALGUS',
          rep_no: 1,
          offset_ms: 1500,
          severity: 'warning',
          measured_angle_deg: null,
        },
      ],
      stopped_at_ms: 5000,
    };

    await renderWithClient(
      withSafeArea(
        <AiSummary
          result={resultWithMissingItem}
          mistakes={SQ_DETAIL.mistakes}
          slug="barbell-back-squat"
          rule={TR}
          session={null}
          onRetry={jest.fn()}
          onBack={jest.fn()}
          onSetSaved={jest.fn()}
        />,
      ),
    );

    await fireEvent.press(button('Vì sao: Gối chụm vào trong'));

    const modalHeader = screen.getByRole('header', { name: 'Gối chụm vào trong' });
    expect(hasModalAncestor(modalHeader)).toBe(true);
    expect(screen.getByText('Chưa có nguồn')).toBeTruthy();
    expect(screen.queryByText('Chưa duyệt')).toBeNull();

    await fireEvent.press(button('Đóng'));
    expect(screen.queryByText('Chưa có nguồn')).toBeNull();
  });
});
