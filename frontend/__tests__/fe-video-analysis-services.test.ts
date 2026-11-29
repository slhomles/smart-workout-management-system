import { api } from '@/services/api/client';
import { createVideoJob, listVideoJobs } from '@/services/video-jobs';

describe('services video-jobs (spec fe-video-analysis §2.3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('FEVA-01 listVideoJobs gọi api.get đúng URL, params y nguyên và trả thẳng res.data', async () => {
    const payload = { data: ['X'], pagination: { next_cursor: null, has_more: false } };
    const spy = jest.spyOn(api, 'get').mockResolvedValue({ data: payload });

    // toBe: phải là đúng object `res.data`, không đọc tiếp `.data.data`.
    await expect(listVideoJobs({ set_id: 1024, limit: 20 })).resolves.toBe(payload);

    expect(spy).toHaveBeenCalledTimes(1);
    // toStrictEqual: bắt key thừa (vd `cursor: undefined`) trong params.
    expect(spy.mock.calls[0]).toStrictEqual(['/ai/video-jobs', { params: { set_id: 1024, limit: 20 } }]);
  });

  it('FEVA-01 createVideoJob gọi api.post với body y nguyên và trả thẳng res.data', async () => {
    const payload = { id: 'X', data: 'X' };
    const body = { set_id: 1024, source_video_media_id: 'e7a2c9d1-3f48-4b5e-9c06-1d2e3f4a5b6c' };
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: payload });

    await expect(createVideoJob(body)).resolves.toBe(payload);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toStrictEqual([
      '/ai/video-jobs',
      { set_id: 1024, source_video_media_id: 'e7a2c9d1-3f48-4b5e-9c06-1d2e3f4a5b6c' },
    ]);
  });

  it('FEVA-01 lỗi từ api được ném nguyên cho tầng gọi xử lý', async () => {
    const failure = new Error('network');
    jest.spyOn(api, 'get').mockRejectedValue(failure);
    jest.spyOn(api, 'post').mockRejectedValue(failure);

    await expect(listVideoJobs({ set_id: 1024 })).rejects.toBe(failure);
    await expect(
      createVideoJob({ set_id: 1024, source_video_media_id: 'e7a2c9d1-3f48-4b5e-9c06-1d2e3f4a5b6c' }),
    ).rejects.toBe(failure);
  });
});
