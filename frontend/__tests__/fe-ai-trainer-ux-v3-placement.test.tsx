/**
 * Test thẻ hướng dẫn đặt máy theo view/mode ở màn intro và danh sách chấm form từng rep ở màn tổng kết
 * (spec fe-ai-trainer-ux-v3 §2.7, §5: AIUX-13). Không dùng camera thật, không gọi mạng.
 */
import { render, screen, within } from '@testing-library/react-native';

import { AiSummary } from '@/screens/ai-trainer/AiSummary';
import { placementGuide, SIDE_PLACEMENT_GUIDE } from '@/screens/ai-trainer/placement-guide';
import { PlacementGuideCard } from '@/screens/ai-trainer/PlacementGuideCard';
import { repFormRows } from '@/screens/ai-trainer/rep-form';
import { RepFormList } from '@/screens/ai-trainer/RepFormList';
import type { DetectedIssue, PoseSessionResult } from '@/types/ai-trainer';

import { SEQ_REP_EVENTS, SQ_DETAIL, TR } from '../test-utils/fe-ai-trainer-fixtures';
import { mockTrainerApi, renderTrainer, WAIT } from '../test-utils/fe-ai-trainer-screen';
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
// Mock Ionicons để kiểm tra tên icon hiển thị theo trạng thái đạt/lỗi (không chỉ dựa vào màu).
jest.mock('@expo/vector-icons', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Ionicons: ({ name, color }: { name: string; color?: string }) =>
      createElement(View, { testID: `icon:${name}`, accessibilityHint: color }),
  };
});

jest.setTimeout(20_000);

const GUIDE_SIDE_LINE = 'Đặt điện thoại ngang người, lùi lại để thấy toàn thân';
const GUIDE_FRONT_LINE = 'Đặt điện thoại trước mặt, ngang hông, lùi lại để thấy toàn thân';
const GUIDE_FRONT_CENTER = 'Đứng thẳng giữa khung hình';
const GUIDE_REPS_LINE = 'Tập đủ biên độ, AI đếm từng rep';
const GUIDE_ISOMETRIC_LINE = 'Giữ yên tư thế, đồng hồ chỉ chạy khi thấy toàn thân';

function makeRepResult(issues: DetectedIssue[], repEvents = SEQ_REP_EVENTS): PoseSessionResult {
  return {
    rep_count: repEvents.length,
    rep_events: repEvents,
    tempo: null,
    evaluated_frames: 30,
    violating_frames: issues.length > 0 ? 5 : 0,
    correct_form_pct: issues.length > 0 ? 83.3 : 100,
    issues,
    stopped_at_ms: 9000,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  resetWorkoutState();
  mockTrainerApi();
});

afterEach(async () => {
  await cleanupClients();
});

describe('AIUX-13: Thẻ hướng dẫn đặt máy theo view và mode (spec fe-ai-trainer-ux-v3 §2.7)', () => {
  it('AIUX-13 placementGuide trả dòng hướng dẫn theo view (side/front) và mode (reps/isometric, mặc định reps)', () => {
    expect(SIDE_PLACEMENT_GUIDE).toBe(GUIDE_SIDE_LINE);

    const sideReps = placementGuide('side');
    expect(sideReps[0]).toBe(GUIDE_SIDE_LINE);
    expect(sideReps).toContain(GUIDE_REPS_LINE);
    expect(sideReps).not.toContain(GUIDE_FRONT_LINE);
    expect(sideReps).not.toContain(GUIDE_ISOMETRIC_LINE);
    expect(sideReps.length).toBeLessThanOrEqual(4);

    const sideIso = placementGuide('side', 'isometric');
    expect(sideIso[0]).toBe(GUIDE_SIDE_LINE);
    expect(sideIso).toContain(GUIDE_ISOMETRIC_LINE);
    expect(sideIso).not.toContain(GUIDE_REPS_LINE);

    const frontReps = placementGuide('front', 'reps');
    expect(frontReps[0]).toBe(GUIDE_FRONT_LINE);
    expect(frontReps).toContain(GUIDE_FRONT_CENTER);
    expect(frontReps).toContain(GUIDE_REPS_LINE);
    expect(frontReps).not.toContain(GUIDE_SIDE_LINE);
    expect(frontReps.length).toBeLessThanOrEqual(4);

    const frontIso = placementGuide('front', 'isometric');
    expect(frontIso[0]).toBe(GUIDE_FRONT_LINE);
    expect(frontIso).toContain(GUIDE_FRONT_CENTER);
    expect(frontIso).toContain(GUIDE_ISOMETRIC_LINE);
    expect(frontIso).not.toContain(GUIDE_SIDE_LINE);
    expect(frontIso).not.toContain(GUIDE_REPS_LINE);
  });

  it('AIUX-13 màn intro bài side/reps hiện thẻ Đặt máy kèm GUIDE gốc đúng một lần và dòng mode reps', async () => {
    await renderTrainer();

    expect(await screen.findByRole('header', { name: 'Đặt máy' }, WAIT)).toBeTruthy();
    expect(screen.getAllByText(GUIDE_SIDE_LINE)).toHaveLength(1);
    expect(screen.getByText(GUIDE_REPS_LINE)).toBeTruthy();
    expect(screen.queryByText(GUIDE_FRONT_LINE)).toBeNull();
    expect(screen.queryByText(GUIDE_ISOMETRIC_LINE)).toBeNull();
  });

  it('AIUX-13 màn intro bài side/isometric hiện dòng giữ tư thế thay cho dòng đếm rep', async () => {
    mockTrainerApi({ rule: { ...TR, view: 'side', mode: 'isometric' } });
    await renderTrainer();

    expect(await screen.findByRole('header', { name: 'Đặt máy' }, WAIT)).toBeTruthy();
    expect(screen.getByText(GUIDE_SIDE_LINE)).toBeTruthy();
    expect(screen.getByText(GUIDE_ISOMETRIC_LINE)).toBeTruthy();
    expect(screen.queryByText(GUIDE_REPS_LINE)).toBeNull();
  });

  it('AIUX-13 PlacementGuideCard với view front và mode isometric hiện đúng hướng dẫn trước mặt và icon trang trí ẩn trợ năng', async () => {
    await render(<PlacementGuideCard view="front" mode="isometric" />);

    expect(screen.getByRole('header', { name: 'Đặt máy' })).toBeTruthy();
    expect(screen.getByText(GUIDE_FRONT_LINE)).toBeTruthy();
    expect(screen.getByText(GUIDE_FRONT_CENTER)).toBeTruthy();
    expect(screen.getByText(GUIDE_ISOMETRIC_LINE)).toBeTruthy();
    expect(screen.queryByText(GUIDE_SIDE_LINE)).toBeNull();
    expect(screen.queryByText(GUIDE_REPS_LINE)).toBeNull();

    const icon = screen.getByTestId('icon:phone-portrait-outline', { includeHiddenElements: true });
    expect(icon.parent?.props.accessible).toBe(false);
    expect(icon.parent?.props.importantForAccessibility).toBe('no-hide-descendants');
  });
});

describe('AIUX-13: Chấm form từng rep trong màn tổng kết (spec fe-ai-trainer-ux-v3 §2.7)', () => {
  it('AIUX-13 repFormRows gán nhãn đạt/có lỗi theo DetectedIssue.rep_no, gộp trùng và bỏ qua rep_no null', () => {
    expect(repFormRows([], [])).toEqual([]);

    const issues: DetectedIssue[] = [
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 2, offset_ms: 4800, severity: 'critical', measured_angle_deg: 35 },
      { mistake_code: 'SQUAT_KNEE_VALGUS', rep_no: 2, offset_ms: 5100, severity: 'warning', measured_angle_deg: null },
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: null, offset_ms: 100, severity: 'warning', measured_angle_deg: 38 },
      { mistake_code: 'SQUAT_SHALLOW_DEPTH', rep_no: 99, offset_ms: 8000, severity: 'warning', measured_angle_deg: 125 },
    ];

    expect(repFormRows(SEQ_REP_EVENTS, issues)).toEqual([
      { repNo: 1, hasIssue: false, label: 'Rep 1: đạt' },
      { repNo: 2, hasIssue: true, label: 'Rep 2: có lỗi' },
      { repNo: 3, hasIssue: false, label: 'Rep 3: đạt' },
    ]);

    expect(repFormRows(SEQ_REP_EVENTS, [])).toEqual([
      { repNo: 1, hasIssue: false, label: 'Rep 1: đạt' },
      { repNo: 2, hasIssue: false, label: 'Rep 2: đạt' },
      { repNo: 3, hasIssue: false, label: 'Rep 3: đạt' },
    ]);
  });

  it('AIUX-13 AiSummary với rep 2 có lỗi hiện "Form từng rep", icon khác nhau giữa đạt và lỗi kèm nhãn chữ đầy đủ', async () => {
    const result = makeRepResult([
      { mistake_code: 'SQUAT_BACK_ROUNDING', rep_no: 2, offset_ms: 5000, severity: 'critical', measured_angle_deg: 34 },
    ]);

    await renderWithClient(
      withSafeArea(
        <AiSummary
          result={result}
          holdMs={null}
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

    expect(screen.getByRole('header', { name: 'Form từng rep' })).toBeTruthy();
    expect(screen.getByText('Rep 1: đạt')).toBeTruthy();
    expect(screen.getByText('Rep 2: có lỗi')).toBeTruthy();
    expect(screen.getByText('Rep 3: đạt')).toBeTruthy();

    const row1 = screen.getByLabelText('Rep 1: đạt');
    const row2 = screen.getByLabelText('Rep 2: có lỗi');
    const row3 = screen.getByLabelText('Rep 3: đạt');

    // Rep 2 dùng icon cảnh báo khác với icon đạt của rep 1 và rep 3 (không chỉ dựa vào màu).
    const icon1 = within(row1).getByTestId('icon:checkmark-circle-outline', { includeHiddenElements: true });
    const icon2 = within(row2).getByTestId('icon:warning-outline', { includeHiddenElements: true });
    const icon3 = within(row3).getByTestId('icon:checkmark-circle-outline', { includeHiddenElements: true });
    expect(icon1.props.testID).not.toBe(icon2.props.testID);
    expect(icon3.props.testID).toBe(icon1.props.testID);
    expect(icon2.parent?.props.accessible).toBe(false);
    expect(icon2.parent?.props.importantForAccessibility).toBe('no-hide-descendants');
  });

  it('AIUX-13 AiSummary bài isometric (holdMs là số) và bài rep_events rỗng không hiện Form từng rep', async () => {
    const isoResult = makeRepResult([], []);
    const { rerender } = await renderWithClient(
      withSafeArea(
        <AiSummary
          result={isoResult}
          holdMs={12_000}
          mistakes={SQ_DETAIL.mistakes}
          slug="plank"
          rule={{ ...TR, mode: 'isometric' }}
          session={null}
          onRetry={jest.fn()}
          onBack={jest.fn()}
          onSetSaved={jest.fn()}
        />,
      ),
    );
    expect(screen.queryByText('Form từng rep')).toBeNull();

    // Kể cả khi rep_events rỗng trên bài đếm rep (rep_count > 0), không render thẻ rỗng.
    const emptyEventsResult: PoseSessionResult = { ...makeRepResult([], []), rep_count: 2 };
    await rerender(
      withSafeArea(
        <AiSummary
          result={emptyEventsResult}
          holdMs={null}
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
    expect(screen.queryByText('Form từng rep')).toBeNull();

    // RepFormList trực tiếp với danh sách rỗng không render tiêu đề.
    await render(<RepFormList rows={[]} />);
    expect(screen.queryByText('Form từng rep')).toBeNull();
  });
});
