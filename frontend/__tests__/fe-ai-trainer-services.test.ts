/**
 * Service `src/services/ai-trainer.ts` và hook `useLastPoseAnalysis` (spec fe-ai-trainer §2.3, §5 AITR-07).
 * Service: `jest.spyOn(api, 'post' | 'get')` như `fe-workout-services.test.ts`. Hook: mock service, bọc
 * `QueryClientProvider` với `retry: false`.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react-native';
import { AxiosError, AxiosHeaders } from 'axios';
import { createElement, type ReactNode } from 'react';

import { useLastPoseAnalysis } from '@/hooks/ai-trainer/useLastPoseAnalysis';
import { ME_QUERY_KEY } from '@/hooks/auth/useMe';
import * as aiTrainer from '@/services/ai-trainer';
import { api } from '@/services/api/client';
import { getErrorCode } from '@/services/api/errors';
import { getMe } from '@/services/auth';
import { useSession } from '@/store/session';
import type { CreateAiSetRequest, CreatePoseAnalysisRequest } from '@/types/ai-trainer';
import type { Me } from '@/types/auth';

import { makePoseAnalysis, SAVED_SET, SEQ_REP_EVENTS } from '../test-utils/fe-ai-trainer-fixtures';
import { DEMO_ME, meWithout, SESSION_USER } from '../test-utils/fe-workout-fixtures';

jest.mock('@/services/auth');

const mockedGetMe = jest.mocked(getMe);

const { createAiSet, createPoseAnalysis, listPoseAnalyses } = aiTrainer;

const SET_BODY: CreateAiSetRequest = {
  set_type: 'working',
  source: 'ai_realtime',
  weight_kg: 60,
  rep_events: SEQ_REP_EVENTS,
};

const ANALYSIS_BODY: CreatePoseAnalysisRequest = {
  set_id: 101,
  model_name: 'mediapipe_blazepose',
  model_version: '0.10.14',
  correct_form_pct: 84.62,
  detected_rep_count: 3,
  analyzed_at: '2026-11-29T03:00:00.000Z',
  issues: [{ mistake_id: 1, rep_no: 2, offset_ms: 4500, severity: 'critical', measured_angle_deg: 35 }],
};

const LIST_PARAMS = { exercise_id: 15, mode: 'realtime_edge', limit: 1 } as const;

function apiError(status: number, code: string): AxiosError {
  const config = { headers: new AxiosHeaders() };
  const data = { error: { code, message: 'Dữ liệu gửi lên không hợp lệ', details: [], request_id: 'req-1' } };
  return new AxiosError('fail', 'ERR_BAD_REQUEST', config, null, { status, statusText: '', headers: {}, config, data });
}

describe('services ai-trainer (spec fe-ai-trainer §2.3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('AITR-07 createAiSet gọi api.post đúng URL hiệp, body nguyên vẹn và trả thẳng res.data', async () => {
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: SAVED_SET });

    // toBe: phải là đúng object `res.data`, không đọc tiếp `.data.data`.
    await expect(createAiSet('ws-1', 'se-1', SET_BODY)).resolves.toBe(SAVED_SET);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toStrictEqual(['/workout-sessions/ws-1/exercises/se-1/sets', SET_BODY]);
  });

  it('AITR-07 createPoseAnalysis gọi api.post /ai/pose-analyses và trả thẳng res.data', async () => {
    const analysis = makePoseAnalysis({ set_id: 101 });
    const spy = jest.spyOn(api, 'post').mockResolvedValue({ data: analysis });

    await expect(createPoseAnalysis(ANALYSIS_BODY)).resolves.toBe(analysis);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toStrictEqual(['/ai/pose-analyses', ANALYSIS_BODY]);
  });

  it('AITR-07 hiệp tạo trước, phân tích sau: hai lần api.post đúng thứ tự', async () => {
    const analysis = makePoseAnalysis({ set_id: 101 });
    const spy = jest
      .spyOn(api, 'post')
      .mockResolvedValueOnce({ data: SAVED_SET })
      .mockResolvedValueOnce({ data: analysis });

    await createAiSet('ws-1', 'se-1', SET_BODY);
    await createPoseAnalysis(ANALYSIS_BODY);

    expect(spy.mock.calls).toStrictEqual([
      ['/workout-sessions/ws-1/exercises/se-1/sets', SET_BODY],
      ['/ai/pose-analyses', ANALYSIS_BODY],
    ]);
  });

  it('AITR-07 listPoseAnalyses gọi api.get với { params } và trả thẳng Page', async () => {
    const page = { data: [makePoseAnalysis()], pagination: { next_cursor: null, has_more: false } };
    const spy = jest.spyOn(api, 'get').mockResolvedValue({ data: page });

    await expect(listPoseAnalyses({ ...LIST_PARAMS })).resolves.toBe(page);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toStrictEqual(['/ai/pose-analyses', { params: LIST_PARAMS }]);
  });

  it('AITR-07 lỗi 422 validation_error của api.post được ném nguyên cho tầng gọi', async () => {
    const failure = apiError(422, 'validation_error');
    jest.spyOn(api, 'post').mockRejectedValue(failure);

    const setError = await createAiSet('ws-1', 'se-1', SET_BODY).catch((err: unknown) => err);
    const analysisError = await createPoseAnalysis(ANALYSIS_BODY).catch((err: unknown) => err);

    expect(setError).toBe(failure);
    expect(analysisError).toBe(failure);
    expect(getErrorCode(setError)).toBe('validation_error');
  });

  it('AITR-07 lỗi mạng (không có response) của api.get cho getErrorCode = network_error', async () => {
    const failure = new AxiosError('Network Error');
    jest.spyOn(api, 'get').mockRejectedValue(failure);

    const err = await listPoseAnalyses({ ...LIST_PARAMS }).catch((caught: unknown) => caught);

    expect(err).toBe(failure);
    expect(getErrorCode(err)).toBe('network_error');
  });
});

describe('useLastPoseAnalysis (spec fe-ai-trainer §2.3 "Hook")', () => {
  const clients: QueryClient[] = [];

  /**
   * Hook chỉ đọc cache `['auth','me']` mà cổng quyền của `AiTrainerScreen` đã tải, nên test nạp sẵn `me`
   * vào cache (bỏ trống `me` để giả lập cổng quyền chưa tải xong).
   */
  function renderLast(exerciseId: number | undefined, me?: Me) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    clients.push(client);
    if (me) client.setQueryData(ME_QUERY_KEY, me);
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    return { client, rendered: renderHook(() => useLastPoseAnalysis(exerciseId), { wrapper }) };
  }

  beforeEach(() => {
    useSession.setState({ status: 'signedIn', user: SESSION_USER });
  });

  afterEach(() => {
    clients.splice(0).forEach((client) => client.clear());
    jest.restoreAllMocks();
    jest.clearAllMocks();
  });

  it('AITR-07 có ai:use và exerciseId: gọi listPoseAnalyses đúng params, cache theo key', async () => {
    const page = { data: [makePoseAnalysis()], pagination: { next_cursor: null, has_more: false } };
    const spy = jest.spyOn(aiTrainer, 'listPoseAnalyses').mockResolvedValue(page);

    const { client, rendered } = renderLast(15, DEMO_ME);
    const { result } = await rendered;

    await waitFor(() => expect(result.current.data).toBe(page));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith({ exercise_id: 15, mode: 'realtime_edge', limit: 1 });
    expect(client.getQueryData(['ai', 'pose-analyses', 15])).toBe(page);
  });

  it('AITR-07 cache đã có me: mount hook không gọi lại getMe', async () => {
    const page = { data: [makePoseAnalysis()], pagination: { next_cursor: null, has_more: false } };
    jest.spyOn(aiTrainer, 'listPoseAnalyses').mockResolvedValue(page);

    const { client, rendered } = renderLast(15, DEMO_ME);
    const { result } = await rendered;

    await waitFor(() => expect(result.current.data).toBe(page));
    expect(mockedGetMe).not.toHaveBeenCalled();
    expect(client.getQueryData(ME_QUERY_KEY)).toBe(DEMO_ME);
  });

  it('AITR-07 thiếu ai:use: không gọi listPoseAnalyses', async () => {
    const spy = jest.spyOn(aiTrainer, 'listPoseAnalyses');

    const { rendered } = renderLast(15, meWithout('ai:use'));
    const { result } = await rendered;

    expect(result.current.fetchStatus).toBe('idle');
    expect(spy).not.toHaveBeenCalled();
    expect(mockedGetMe).not.toHaveBeenCalled();
  });

  it('AITR-07 chưa có exerciseId: không gọi listPoseAnalyses dù có ai:use', async () => {
    const spy = jest.spyOn(aiTrainer, 'listPoseAnalyses');

    const { rendered } = renderLast(undefined, DEMO_ME);
    const { result } = await rendered;

    expect(spy).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('AITR-07 cache chưa có me: không tự gọi getMe, không gọi listPoseAnalyses', async () => {
    const spy = jest.spyOn(aiTrainer, 'listPoseAnalyses');

    const { client, rendered } = renderLast(15);
    const { result } = await rendered;

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockedGetMe).not.toHaveBeenCalled();
    expect(spy).not.toHaveBeenCalled();
    expect(client.getQueryData(ME_QUERY_KEY)).toBeUndefined();
  });
});
