import { api } from '@/services/api/client';
import {
  createPhotoComparison,
  getMedia,
  listPhotoComparisons,
  listProgressPhotos,
  UPLOAD_TIMEOUT_MS,
  uploadProgressPhoto,
} from '@/services/progress-gallery';
import type { UploadPhotoInput } from '@/types/progress-gallery';

type HttpMethod = 'get' | 'post';
type ServiceCase = {
  name: string;
  method: HttpMethod;
  call: () => Promise<unknown>;
  expectedArgs: unknown[];
};

const FILE_A = { uri: 'file:///cache/a.jpg', name: 'a.jpg', type: 'image/jpeg' } as const;
const UPLOAD_INPUT: UploadPhotoInput = { file: FILE_A, angle: 'front', capture_source: 'library', note: '  Tuần 7  ' };
const MULTIPART_CONFIG = { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 60000 };

// Các hàm gửi JSON/query, theo thứ tự bảng spec fe-progress-gallery §2.3 (upload kiểm riêng vì body là FormData).
const SERVICE_CASES: ServiceCase[] = [
  {
    name: 'listProgressPhotos',
    method: 'get',
    call: () => listProgressPhotos({ limit: 30, angle: 'side', cursor: 'c-2' }),
    expectedArgs: ['/progress-photos', { params: { limit: 30, angle: 'side', cursor: 'c-2' } }],
  },
  {
    name: 'listPhotoComparisons',
    method: 'get',
    call: () => listPhotoComparisons({ limit: 20, cursor: 'c-9' }),
    expectedArgs: ['/photo-comparisons', { params: { limit: 20, cursor: 'c-9' } }],
  },
  {
    name: 'createPhotoComparison',
    method: 'post',
    call: () => createPhotoComparison({ before_photo_id: 'p-w00', after_photo_id: 'p-w06', title: '6 tuần' }),
    expectedArgs: ['/photo-comparisons', { before_photo_id: 'p-w00', after_photo_id: 'p-w06', title: '6 tuần' }],
  },
  { name: 'getMedia', method: 'get', call: () => getMedia('m-w06-th'), expectedArgs: ['/media/m-w06-th'] },
];

describe('services progress-gallery (spec fe-progress-gallery §2.3)', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(SERVICE_CASES)(
    'FEGAL-03 $name gọi api.$method đúng URL, body/params và trả thẳng res.data',
    async ({ method, call, expectedArgs }) => {
      const payload = { data: ['X'], marker: 'X' };
      const spy = jest.spyOn(api, method).mockResolvedValue({ data: payload });

      // toBe: phải là đúng object `res.data`, không đọc tiếp `.data.data`.
      await expect(call()).resolves.toBe(payload);

      expect(spy).toHaveBeenCalledTimes(1);
      // toStrictEqual: bắt cả tham số thừa (vd getMedia không được truyền config thứ 2).
      expect(spy.mock.calls[0]).toStrictEqual(expectedArgs);
    },
  );

  it('FEGAL-03 uploadProgressPhoto append đúng 4 field theo thứ tự, note đã trim, gửi multipart timeout 60 giây', async () => {
    const payload = { id: 'p-new', marker: 'X' };
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const postSpy = jest.spyOn(api, 'post').mockResolvedValue({ data: payload });

    await expect(uploadProgressPhoto(UPLOAD_INPUT)).resolves.toBe(payload);

    expect(appendSpy).toHaveBeenCalledTimes(4);
    expect(appendSpy.mock.calls).toEqual([
      ['file', { uri: 'file:///cache/a.jpg', name: 'a.jpg', type: 'image/jpeg' }],
      ['angle', 'front'],
      ['capture_source', 'library'],
      ['note', 'Tuần 7'],
    ]);
    expect(postSpy).toHaveBeenCalledTimes(1);
    expect(postSpy.mock.calls[0]).toStrictEqual(['/progress-photos', expect.any(FormData), MULTIPART_CONFIG]);
    // Mọi lần append đều vào đúng FormData được gửi đi.
    const sentForm = postSpy.mock.calls[0]?.[1];
    expect(appendSpy.mock.contexts.every((form) => form === sentForm)).toBe(true);
  });

  it('FEGAL-03 uploadProgressPhoto bỏ note chỉ toàn khoảng trắng: append đúng 3 lần, không có "note"', async () => {
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    const postSpy = jest.spyOn(api, 'post').mockResolvedValue({ data: { id: 'p-new' } });

    await uploadProgressPhoto({ ...UPLOAD_INPUT, note: '   ' });

    expect(appendSpy).toHaveBeenCalledTimes(3);
    expect(appendSpy.mock.calls.map(([name]) => name)).toEqual(['file', 'angle', 'capture_source']);
    expect(postSpy.mock.calls[0]).toStrictEqual(['/progress-photos', expect.any(FormData), MULTIPART_CONFIG]);
  });

  it('FEGAL-03 uploadProgressPhoto không có note thì không append "note"', async () => {
    const appendSpy = jest.spyOn(FormData.prototype, 'append');
    jest.spyOn(api, 'post').mockResolvedValue({ data: { id: 'p-new' } });
    const { note: _omitted, ...withoutNote } = UPLOAD_INPUT;

    await uploadProgressPhoto(withoutNote);

    expect(appendSpy.mock.calls.map(([name]) => name)).toEqual(['file', 'angle', 'capture_source']);
  });

  it('FEGAL-03 UPLOAD_TIMEOUT_MS là 60 000 ms', () => {
    expect(UPLOAD_TIMEOUT_MS).toBe(60_000);
  });

  it('FEGAL-03 lỗi từ api được ném nguyên cho tầng gọi xử lý', async () => {
    const failure = new Error('network');
    jest.spyOn(api, 'post').mockRejectedValue(failure);

    await expect(uploadProgressPhoto(UPLOAD_INPUT)).rejects.toBe(failure);
  });
});
