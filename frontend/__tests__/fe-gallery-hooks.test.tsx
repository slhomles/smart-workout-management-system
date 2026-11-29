/**
 * Hook của `fe-progress-gallery` (spec §2.3 "Hook", §5 FEGAL-20). Giả API bằng `jest.mock` service,
 * mỗi test bọc `QueryClientProvider` với `retry: false` (spec §5 "Quy ước chung").
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import { usePhotoComparisons } from '@/hooks/progress-gallery/usePhotoComparisons';
import { MEDIA_STALE_MS, usePhotoMediaUrl } from '@/hooks/progress-gallery/usePhotoMediaUrl';
import { useProgressPhotos } from '@/hooks/progress-gallery/useProgressPhotos';
import { hasGalleryPermission } from '@/screens/progress-gallery/gallery-utils';
import { API_BASE_URL } from '@/services/api/client';
import { getMe } from '@/services/auth';
import { getMedia, listPhotoComparisons, listProgressPhotos } from '@/services/progress-gallery';
import { useSession } from '@/store/session';

import {
  apiError,
  C_1,
  C_2,
  flushPromises,
  GALLERY_DEMO_ME,
  GALLERY_EDITOR_ME,
  mediaFor,
  P_SIDE,
  P_W00,
  P_W06,
  page,
  SESSION_USER,
} from '../test-utils/fe-gallery-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/progress-gallery');

const mockedGetMe = jest.mocked(getMe);
const mockedGetMedia = jest.mocked(getMedia);
const mockedListPhotos = jest.mocked(listProgressPhotos);
const mockedListComparisons = jest.mocked(listPhotoComparisons);

const S3_URL = 'https://s3.test/users/demo/progress/w06.thumb.jpg?X-Amz-Signature=fake';

const clients: QueryClient[] = [];

function newClient(): QueryClient {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return client;
}

async function renderWithProvider<T>(hook: () => T) {
  const client = newClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const rendered = await renderHook(hook, { wrapper });
  return { ...rendered, client };
}

beforeEach(() => {
  jest.clearAllMocks();
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useComparePair.getState().clear();
  mockedGetMe.mockResolvedValue(GALLERY_DEMO_ME);
  mockedGetMedia.mockImplementation(async (id: string) => mediaFor(id));
});

afterEach(() => {
  for (const client of clients.splice(0)) client.clear();
});

describe('usePhotoMediaUrl', () => {
  it('FEGAL-20 (a) url tương đối ghép với gốc API_BASE_URL, getMedia gọi đúng 1 lần', async () => {
    const { result } = await renderWithProvider(() => usePhotoMediaUrl('m-w06-th'));

    const expected = API_BASE_URL.replace(/\/api\/v1\/?$/, '') + '/api/v1/media/m-w06-th/content';
    await waitFor(() => expect(result.current).toBe(expected));
    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith('m-w06-th');
  });

  it('FEGAL-20 (b) url presigned S3 tuyệt đối được giữ nguyên', async () => {
    mockedGetMedia.mockResolvedValue({ ...mediaFor('m-w06-th'), url: S3_URL });

    const { result } = await renderWithProvider(() => usePhotoMediaUrl('m-w06-th'));

    await waitFor(() => expect(result.current).toBe(S3_URL));
  });

  it('FEGAL-20 (c) getMedia lỗi 404 thì trả null và không retry', async () => {
    mockedGetMedia.mockRejectedValue(apiError(404, 'not_found'));

    const { result, client } = await renderWithProvider(() => usePhotoMediaUrl('m-w06-th'));

    await waitFor(() => expect(client.getQueryState(['media', 'm-w06-th'])?.status).toBe('error'));
    await flushPromises();
    expect(result.current).toBeNull();
    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    // Hook tự đặt `retry: false`, `staleTime` 10 phút, không dựa vào mặc định của QueryClient.
    const options = client.getQueryCache().find({ queryKey: ['media', 'm-w06-th'] })?.options;
    expect(options?.retry).toBe(false);
    expect(options).toMatchObject({ staleTime: MEDIA_STALE_MS });
    expect(MEDIA_STALE_MS).toBe(600_000);
  });

  it('FEGAL-20 (d) mediaId null thì trả null và không gọi getMedia', async () => {
    const { result } = await renderWithProvider(() => usePhotoMediaUrl(null));

    await flushPromises();
    expect(result.current).toBeNull();
    expect(mockedGetMedia).not.toHaveBeenCalled();
  });

  it('trả null khi đang tải', async () => {
    mockedGetMedia.mockReturnValue(new Promise(() => undefined));

    const { result } = await renderWithProvider(() => usePhotoMediaUrl('m-w00-th'));

    expect(result.current).toBeNull();
    expect(mockedGetMedia).toHaveBeenCalledWith('m-w00-th');
  });
});

describe('useComparePair', () => {
  // Không có component nào đăng ký store nên không cần `act`.
  it('giá trị đầu đều null; setPair rồi clear', () => {
    expect(useComparePair.getState()).toMatchObject({ before: null, after: null, comparisonId: null, title: null });

    useComparePair.getState().setPair({ before: P_W00, after: P_W06, comparisonId: 'c-1', title: '6 tuần giảm mỡ' });
    expect(useComparePair.getState()).toMatchObject({
      before: P_W00,
      after: P_W06,
      comparisonId: 'c-1',
      title: '6 tuần giảm mỡ',
    });

    useComparePair.getState().clear();
    expect(useComparePair.getState()).toMatchObject({ before: null, after: null, comparisonId: null, title: null });
  });
});

describe('hasGalleryPermission', () => {
  it('chỉ dựa vào permissions; me chưa tải thì false', () => {
    expect(hasGalleryPermission(GALLERY_DEMO_ME)).toBe(true);
    expect(hasGalleryPermission(GALLERY_EDITOR_ME)).toBe(false);
    expect(hasGalleryPermission(undefined)).toBe(false);
  });
});

describe('useProgressPhotos', () => {
  it('trang 1 chỉ có limit, trang 2 thêm cursor; key theo góc chụp', async () => {
    mockedListPhotos
      .mockResolvedValueOnce(page([P_SIDE, P_W06], 'c-2'))
      .mockResolvedValueOnce(page([P_W00]));

    const { result, client } = await renderWithProvider(() => useProgressPhotos(null));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockedListPhotos).toHaveBeenNthCalledWith(1, { limit: 30 });
    expect(result.current.hasNextPage).toBe(true);
    expect(client.getQueryData(['progress-photos', 'all'])).toBeDefined();

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(mockedListPhotos).toHaveBeenNthCalledWith(2, { limit: 30, cursor: 'c-2' });
    expect(result.current.data?.pages.flatMap((p) => p.data)).toEqual([P_SIDE, P_W06, P_W00]);
  });

  it('lọc góc thì gửi angle và dùng key theo góc', async () => {
    mockedListPhotos.mockResolvedValue(page([P_SIDE]));

    const { result, client } = await renderWithProvider(() => useProgressPhotos('side'));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockedListPhotos).toHaveBeenCalledWith({ limit: 30, angle: 'side' });
    expect(client.getQueryData(['progress-photos', 'side'])).toBeDefined();
  });

  it('has_more true nhưng next_cursor null thì không có trang sau', async () => {
    mockedListPhotos.mockResolvedValue({ data: [P_W06], pagination: { next_cursor: null, has_more: true } });

    const { result } = await renderWithProvider(() => useProgressPhotos(null));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.hasNextPage).toBe(false);
  });

  it('thiếu quyền thì không gọi listProgressPhotos', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);

    const { result } = await renderWithProvider(() => useProgressPhotos(null));

    await waitFor(() => expect(mockedGetMe).toHaveBeenCalled());
    await flushPromises();
    expect(mockedListPhotos).not.toHaveBeenCalled();
    expect(result.current.fetchStatus).toBe('idle');
  });
});

describe('usePhotoComparisons', () => {
  it('trang 1 { limit: 20 }, trang 2 thêm cursor, key photo-comparisons', async () => {
    mockedListComparisons.mockResolvedValueOnce(page([C_1], 'c-2')).mockResolvedValueOnce(page([C_2]));

    const { result, client } = await renderWithProvider(() => usePhotoComparisons());

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(mockedListComparisons).toHaveBeenNthCalledWith(1, { limit: 20 });
    expect(client.getQueryData(['photo-comparisons'])).toBeDefined();

    // Đọc `hasNextPage` trước: React Query chỉ render lại theo các field đã được đọc (tracked props).
    expect(result.current.hasNextPage).toBe(true);

    await act(async () => {
      await result.current.fetchNextPage();
    });
    await waitFor(() => expect(result.current.hasNextPage).toBe(false));
    expect(mockedListComparisons).toHaveBeenNthCalledWith(2, { limit: 20, cursor: 'c-2' });
    expect(mockedListComparisons).toHaveBeenCalledTimes(2);
  });

  it('thiếu quyền thì không gọi listPhotoComparisons', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);

    await renderWithProvider(() => usePhotoComparisons());

    await waitFor(() => expect(mockedGetMe).toHaveBeenCalled());
    await flushPromises();
    expect(mockedListComparisons).not.toHaveBeenCalled();
  });
});
