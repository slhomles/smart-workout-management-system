import { createVideoJobErrorMessage } from '@/screens/workout/video/video-job-errors';
import {
  formatCount,
  formatJobTime,
  formatPercent,
  formatScore,
  isPendingJob,
  newlyCompletedIds,
  parseSetId,
  VIDEO_JOB_POLL_MS,
  VIDEO_JOB_STATUS_LABELS,
  videoJobsRefetchInterval,
} from '@/screens/workout/video/video-job-format';
import type { VideoJobStatus } from '@/types/video-jobs';

import {
  apiError,
  JOB_DONE,
  JOB_FAILED,
  JOB_PROC,
  JOB_QUEUED,
  networkError,
  videoJob,
} from '../test-utils/fe-video-analysis-fixtures';

const ID_1 = 'a1b2c3d4-0000-4000-8000-000000000001';
const ID_3 = 'a1b2c3d4-0000-4000-8000-000000000003';
const ID_4 = 'a1b2c3d4-0000-4000-8000-000000000004';
const ID_9 = 'a1b2c3d4-0000-4000-8000-000000000009';

describe('parseSetId (spec fe-video-analysis §2.3)', () => {
  it.each([
    ['1024', 1024],
    ['1', 1],
    [String(Number.MAX_SAFE_INTEGER), Number.MAX_SAFE_INTEGER],
  ])('FEVA-02 nhận chuỗi số nguyên dương %p → %p', (value, expected) => {
    expect(parseSetId(value)).toBe(expected);
  });

  it.each([[undefined], [''], ['0'], ['-1'], ['1.5'], ['abc'], [' 12'], ['9007199254740993'], [['1']]])(
    'FEVA-02 giá trị không hợp lệ %p → null',
    (value) => {
      expect(parseSetId(value)).toBeNull();
    },
  );
});

describe('trạng thái và chu kỳ tải lại (spec §2.3, §6 ý 4)', () => {
  it('FEVA-03 nhãn đủ 5 trạng thái, đúng từng chữ', () => {
    expect(VIDEO_JOB_STATUS_LABELS).toStrictEqual({
      queued: 'Đang chờ xử lý',
      processing: 'Đang phân tích',
      completed: 'Đã phân tích xong',
      failed: 'Phân tích thất bại',
      cancelled: 'Đã huỷ',
    });
  });

  it.each<[VideoJobStatus, boolean]>([
    ['queued', true],
    ['processing', true],
    ['completed', false],
    ['failed', false],
    ['cancelled', false],
  ])('FEVA-03 isPendingJob(%s) = %p', (status, expected) => {
    expect(isPendingJob(videoJob({ status }))).toBe(expected);
  });

  it('FEVA-03 VIDEO_JOB_POLL_MS là 5000 ms', () => {
    expect(VIDEO_JOB_POLL_MS).toBe(5000);
  });

  it('FEVA-03 videoJobsRefetchInterval chỉ tải lại khi còn job đang chờ', () => {
    expect(videoJobsRefetchInterval([])).toBe(false);
    expect(videoJobsRefetchInterval([JOB_DONE, JOB_FAILED])).toBe(false);
    expect(videoJobsRefetchInterval([JOB_DONE, JOB_QUEUED])).toBe(5000);
    expect(videoJobsRefetchInterval([JOB_PROC])).toBe(5000);
  });
});

describe('newlyCompletedIds (spec §2.3)', () => {
  it('FEVA-04 (a) prev undefined → []', () => {
    expect(newlyCompletedIds(undefined, [JOB_DONE])).toStrictEqual([]);
  });

  it('FEVA-04 (b) chỉ job chờ chuyển sang completed', () => {
    const next = [{ ...JOB_QUEUED, status: 'completed' as const }, { ...JOB_PROC, status: 'processing' as const }];
    expect(newlyCompletedIds([JOB_QUEUED, JOB_PROC], next)).toStrictEqual([ID_3]);
    expect(next[1]?.id).toBe(ID_4);
  });

  it('FEVA-04 (c) job chờ chuyển sang failed không tính', () => {
    expect(newlyCompletedIds([JOB_PROC], [{ ...JOB_PROC, status: 'failed' }])).toStrictEqual([]);
  });

  it('FEVA-04 (d) job đã completed từ trước không tính', () => {
    expect(newlyCompletedIds([JOB_DONE], [JOB_DONE])).toStrictEqual([]);
    expect(JOB_DONE.id).toBe(ID_1);
  });

  it('FEVA-04 (e) job mới không có trong prev thì không tính', () => {
    const next = [videoJob({ id: ID_9, status: 'completed' }), { ...JOB_QUEUED, status: 'completed' as const }];
    expect(newlyCompletedIds([JOB_QUEUED], next)).toStrictEqual([ID_3]);
  });
});

describe('định dạng số và giờ (spec §2.3, §6 ý 8)', () => {
  it('FEVA-05 formatScore', () => {
    expect(formatScore(85)).toBe('85');
    expect(formatScore(72.25)).toBe('72,3');
    expect(formatScore(0)).toBe('0');
    expect(formatScore(100)).toBe('100');
    expect(formatScore(null)).toBe('—');
  });

  it('FEVA-05 formatPercent', () => {
    expect(formatPercent(90)).toBe('90%');
    expect(formatPercent(66.7)).toBe('67%');
    expect(formatPercent(null)).toBe('—');
  });

  it('FEVA-05 formatCount', () => {
    expect(formatCount(3)).toBe('3');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(null)).toBe('—');
  });

  it('FEVA-05 formatJobTime theo giờ máy, chuỗi không phải ngày giữ nguyên', () => {
    expect(formatJobTime(new Date(2026, 10, 26, 9, 5).toISOString())).toBe('26/11/2026 09:05');
    expect(formatJobTime('khong-phai-ngay')).toBe('khong-phai-ngay');
  });
});

describe('createVideoJobErrorMessage (spec §2.3, §6 ý 5)', () => {
  it.each([
    ['(1) exercise_set_not_found', apiError(404, 'exercise_set_not_found'), 'Không tìm thấy hiệp tập'],
    [
      '(2) validation_error field set_id',
      apiError(422, 'validation_error', [{ field: 'set_id', code: 'ai_tracking_not_supported', message: 'x' }]),
      'Bài tập của hiệp này chưa hỗ trợ AI phân tích video',
    ],
    [
      '(3) validation_error field source_video_media_id',
      apiError(422, 'validation_error', [{ field: 'source_video_media_id', code: 'invalid_media', message: 'x' }]),
      'Video không hợp lệ hoặc chưa tải lên xong',
    ],
    ['(4) permission_denied', apiError(403, 'permission_denied'), 'Bạn không có quyền thực hiện thao tác này'],
    ['(5) lỗi mạng', networkError(), 'Không kết nối được máy chủ'],
    ['(6) mã khác dùng message server', apiError(500, 'internal_error', [], 'Lỗi máy chủ'), 'Lỗi máy chủ'],
  ])('FEVA-06 %s', (_name, err, expected) => {
    expect(createVideoJobErrorMessage(err)).toBe(expected);
  });

  it('FEVA-06 có cả set_id và source_video_media_id thì ưu tiên thông điệp set_id', () => {
    const err = apiError(422, 'validation_error', [
      { field: 'source_video_media_id', code: 'invalid_media', message: 'x' },
      { field: 'set_id', code: 'ai_tracking_not_supported', message: 'y' },
    ]);
    expect(createVideoJobErrorMessage(err)).toBe('Bài tập của hiệp này chưa hỗ trợ AI phân tích video');
  });

  it('FEVA-06 validation_error không có field đã biết thì dùng message server', () => {
    const err = apiError(422, 'validation_error', [{ field: 'other', code: 'x', message: 'x' }], 'Dữ liệu sai');
    expect(createVideoJobErrorMessage(err)).toBe('Dữ liệu sai');
  });
});
