// Phản hồi ở bước căn khung (spec fe-camera-framing §2.3, fe-ai-trainer §2.2 "Giai đoạn aligning"):
// khung xương vẽ ngay khi có landmark, dòng phụ nói rõ lý do chưa sẵn sàng, cảnh báo khi MediaPipe không trả khung.
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react-native';
import { Vibration } from 'react-native';

import { AligningOverlay } from '@/screens/ai-trainer/AligningOverlay';
import type { AlignmentState } from '@/screens/ai-trainer/alignment';
import { NO_FRAME_TIMEOUT_MS } from '@/screens/ai-trainer/constants';
import { FRAMING_DETAIL, framingDetail } from '@/screens/ai-trainer/framing';
import { useTrainerFlow, type AlignPreview } from '@/screens/ai-trainer/useTrainerFlow';

import { NOBODY, px, sq, TR } from '../test-utils/fe-ai-trainer-pose-data';

// Khung xương ẩn khỏi trình đọc màn hình (`no-hide-descendants`), nên phải bật includeHiddenElements.
const HIDDEN = { includeHiddenElements: true };
const NOT_READY_HINT = 'Lùi lại để toàn thân lọt vào khung hình';
const NOT_READY: AlignmentState = { ready_since_ms: null, seconds_left: null, is_done: false, framing_issue: 'no_person' };

function previewOf(t: number): AlignPreview {
  const frame = sq(t, 170, 170);
  return { px: px(frame), width: frame.width, height: frame.height };
}

describe('AligningOverlay: khung xương và dòng phụ', () => {
  it('FCAF-13 có landmark thì vẽ khung xương ngay ở bước căn khung; không có thì không vẽ', async () => {
    const view = await render(<AligningOverlay alignment={NOT_READY} view="side" preview={previewOf(0)} />);
    expect(screen.getByTestId('pose-skeleton', HIDDEN)).toBeTruthy();

    await view.rerender(<AligningOverlay alignment={NOT_READY} view="side" preview={null} />);
    expect(screen.queryByTestId('pose-skeleton', HIDDEN)).toBeNull();

    await view.rerender(
      <AligningOverlay alignment={NOT_READY} view="side" preview={{ px: [], width: 100, height: 100 }} />,
    );
    expect(screen.queryByTestId('pose-skeleton', HIDDEN)).toBeNull();
  });

  it('FCAF-14 dòng phụ theo framing_issue, câu chính giữ nguyên', async () => {
    expect(framingDetail('no_person')).toBe(FRAMING_DETAIL.no_person);
    expect(framingDetail('low_visibility')).toBe(FRAMING_DETAIL.low_visibility);
    expect(framingDetail('body_clipped')).toBeNull();
    expect(framingDetail('wrong_angle')).toBeNull();
    expect(framingDetail(null)).toBeNull();

    const view = await render(<AligningOverlay alignment={NOT_READY} view="side" />);
    expect(screen.getByText(NOT_READY_HINT)).toBeTruthy();
    expect(screen.getByText(FRAMING_DETAIL.no_person)).toBeTruthy();

    await view.rerender(
      <AligningOverlay alignment={{ ...NOT_READY, framing_issue: 'low_visibility' }} view="side" />,
    );
    expect(screen.getByText(NOT_READY_HINT)).toBeTruthy();
    expect(screen.getByText(FRAMING_DETAIL.low_visibility)).toBeTruthy();

    // Đang đếm ngược: không hiện dòng phụ.
    await view.rerender(
      <AligningOverlay alignment={{ ready_since_ms: 0, seconds_left: 2, is_done: false, framing_issue: null }} view="side" />,
    );
    expect(screen.queryByText(FRAMING_DETAIL.no_person)).toBeNull();
    expect(screen.queryByText(FRAMING_DETAIL.low_visibility)).toBeNull();
  });

  it('FCAF-15 MediaPipe không trả khung: báo rõ và "Thử lại" gọi onRetry', async () => {
    const onRetry = jest.fn();
    await render(<AligningOverlay alignment={NOT_READY} view="side" isStalled onRetry={onRetry} />);

    expect(screen.getByText(FRAMING_DETAIL.no_frame)).toBeTruthy();
    expect(screen.queryByText(FRAMING_DETAIL.no_person)).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('useTrainerFlow: theo dõi khung từ MediaPipe', () => {
  let vibrate: jest.SpyInstance;

  beforeEach(() => {
    jest.useFakeTimers();
    vibrate = jest.spyOn(Vibration, 'vibrate').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vibrate.mockRestore();
    jest.useRealTimers();
  });

  it('FCAF-16 quá NO_FRAME_TIMEOUT_MS chưa có khung thì isPoseStalled; có khung thì xoá cờ và lưu preview', async () => {
    const { result } = await renderHook(() => useTrainerFlow(TR));
    await act(async () => result.current.restartAligning());
    expect(result.current.phase).toBe('aligning');
    expect(result.current.isPoseStalled).toBe(false);

    await act(async () => jest.advanceTimersByTime(NO_FRAME_TIMEOUT_MS - 1));
    expect(result.current.isPoseStalled).toBe(false);
    await act(async () => jest.advanceTimersByTime(1));
    expect(result.current.isPoseStalled).toBe(true);

    await act(async () => result.current.handleFrame(sq(1000, 170, 170)));
    expect(result.current.isPoseStalled).toBe(false);
    expect(result.current.hasFrame).toBe(true);
    expect(result.current.preview?.px.length).toBeGreaterThan(0);

    // Khung không có người vẫn là có khung: không báo kẹt, preview rỗng (không vẽ khung xương).
    await act(async () => result.current.handleFrame(NOBODY(1500)));
    await act(async () => jest.advanceTimersByTime(NO_FRAME_TIMEOUT_MS * 2));
    expect(result.current.isPoseStalled).toBe(false);
    expect(result.current.preview?.px).toEqual([]);
  });

  it('FCAF-16 "Thử lại" (restartAligning) đếm lại thời gian chờ từ đầu', async () => {
    const { result } = await renderHook(() => useTrainerFlow(TR));
    await act(async () => result.current.restartAligning());
    await act(async () => jest.advanceTimersByTime(NO_FRAME_TIMEOUT_MS));
    expect(result.current.isPoseStalled).toBe(true);

    await act(async () => result.current.restartAligning());
    expect(result.current.isPoseStalled).toBe(false);
    expect(result.current.preview).toBeNull();
    await act(async () => jest.advanceTimersByTime(NO_FRAME_TIMEOUT_MS));
    expect(result.current.isPoseStalled).toBe(true);
  });
});
