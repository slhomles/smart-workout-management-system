import {
  angleLabel,
  buildComparisonListParams,
  buildPhotoListParams,
  buildUploadFile,
  COMPARISON_PAGE_LIMIT,
  detectUploadType,
  groupPhotosByMonth,
  MAX_UPLOAD_BYTES,
  NOTE_MAX_LENGTH,
  orderPair,
  PHOTO_PAGE_LIMIT,
  photoCaption,
  pickFullMediaId,
  positionFromTouch,
  resolveMediaUrl,
  statusLabel,
  TITLE_MAX_LENGTH,
  toggleSelection,
  validateAsset,
} from '@/screens/progress-gallery/gallery-utils';
import type { PickedAsset } from '@/types/progress-gallery';

import { ASSET_JPG, P_FAIL, P_SIDE, P_W00, P_W06 } from '../test-utils/fe-gallery-fixtures';

const LOCAL_BASE = 'http://10.0.0.5:8000/api/v1';
const S3_URL = 'https://s3.test/k?X-Amz-Signature=x';

describe('gallery-utils: nhãn, chú thích, nhóm tháng (spec fe-progress-gallery §2.3)', () => {
  it('FEGAL-01 angleLabel trả nhãn tiếng Việt của từng góc chụp', () => {
    expect(angleLabel('front')).toBe('Mặt trước');
    expect(angleLabel('side')).toBe('Mặt bên');
    expect(angleLabel('back')).toBe('Mặt sau');
  });

  it('FEGAL-01 statusLabel gắn nhãn trạng thái xử lý, completed là chuỗi rỗng', () => {
    expect(statusLabel('queued')).toBe('Đang xử lý');
    expect(statusLabel('processing')).toBe('Đang xử lý');
    expect(statusLabel('failed')).toBe('Xử lý lỗi');
    expect(statusLabel('cancelled')).toBe('Đã huỷ');
    expect(statusLabel('completed')).toBe('');
  });

  it('FEGAL-01 photoCaption nối ngày, cân nặng theo đơn vị và % mỡ bằng " · "', () => {
    expect(photoCaption(P_W06, 'metric')).toBe('26/11/2026 · 70 kg · 18,4% mỡ');
    expect(photoCaption(P_W00, 'metric')).toBe('15/10/2026 · 72,4 kg · 20% mỡ');
    expect(photoCaption(P_W06, 'imperial')).toBe('26/11/2026 · 154,3 lb · 18,4% mỡ');
    expect(photoCaption(P_W00, 'imperial')).toBe('15/10/2026 · 159,6 lb · 20% mỡ');
  });

  it('FEGAL-01 photoCaption bỏ phần null và coi unit null như metric', () => {
    expect(photoCaption(P_FAIL, 'metric')).toBe('03/09/2026 · 53 kg');
    expect(photoCaption({ ...P_FAIL, weight_kg: null }, 'metric')).toBe('03/09/2026');
    expect(photoCaption(P_W06, null)).toBe('26/11/2026 · 70 kg · 18,4% mỡ');
  });

  it('FEGAL-01 groupPhotosByMonth nhóm theo yyyy-mm, giữ nguyên thứ tự server trả', () => {
    const groups = groupPhotosByMonth([P_SIDE, P_W06, P_W00, P_FAIL]);

    expect(groups).toHaveLength(3);
    expect(groups.map((g) => g.key)).toEqual(['2026-11', '2026-10', '2026-09']);
    expect(groups.map((g) => g.title)).toEqual(['Tháng 11/2026', 'Tháng 10/2026', 'Tháng 9/2026']);
    expect(groups[0]?.data).toEqual([P_SIDE, P_W06]);
    expect(groups[1]?.data).toEqual([P_W00]);
    expect(groups[2]?.data).toEqual([P_FAIL]);
  });

  it('FEGAL-01 groupPhotosByMonth với danh sách rỗng trả mảng rỗng', () => {
    expect(groupPhotosByMonth([])).toEqual([]);
  });

  it('FEGAL-01 groupPhotosByMonth không sắp lại: tháng xuất hiện lại sau vẫn vào nhóm đầu tiên của nó', () => {
    const groups = groupPhotosByMonth([P_W00, P_W06, { ...P_W00, id: 'p-w00b' }]);

    expect(groups.map((g) => g.key)).toEqual(['2026-10', '2026-11']);
    expect(groups[0]?.data.map((p) => p.id)).toEqual(['p-w00', 'p-w00b']);
  });
});

describe('gallery-utils: chọn ảnh, tham số, URL, tệp (spec fe-progress-gallery §2.3)', () => {
  it('FEGAL-02 hằng số khớp ngưỡng của spec', () => {
    expect(PHOTO_PAGE_LIMIT).toBe(30);
    expect(COMPARISON_PAGE_LIMIT).toBe(20);
    expect(MAX_UPLOAD_BYTES).toBe(10_485_760);
    expect(NOTE_MAX_LENGTH).toBe(500);
    expect(TITLE_MAX_LENGTH).toBe(100);
  });

  it('FEGAL-02 orderPair đặt ảnh chụp sớm hơn làm Before, cùng thời điểm thì null', () => {
    expect(orderPair(P_W06, P_W00)).toEqual({ before: P_W00, after: P_W06 });
    expect(orderPair(P_W06, P_SIDE)).toEqual({ before: P_W06, after: P_SIDE });
    expect(orderPair(P_W06, { ...P_W00, taken_at: P_W06.taken_at })).toBeNull();
  });

  it('FEGAL-02 orderPair so theo thời điểm, không theo cách viết chuỗi ISO', () => {
    const sameInstant = { ...P_W00, taken_at: '2026-11-26T08:00:00+07:00' };

    expect(orderPair(P_W06, sameInstant)).toBeNull();
  });

  it('FEGAL-02 toggleSelection thêm, bỏ và giữ tối đa 2 ảnh', () => {
    expect(toggleSelection([], 'a')).toEqual(['a']);
    expect(toggleSelection(['a'], 'b')).toEqual(['a', 'b']);
    expect(toggleSelection(['a', 'b'], 'c')).toEqual(['a', 'b']);
    expect(toggleSelection(['a', 'b'], 'a')).toEqual(['b']);
  });

  it('FEGAL-02 toggleSelection không sửa mảng đầu vào', () => {
    const ids = ['a'];

    toggleSelection(ids, 'b');
    toggleSelection(ids, 'a');

    expect(ids).toEqual(['a']);
  });

  it('FEGAL-02 buildPhotoListParams luôn có limit 30, chỉ thêm angle và cursor khi có', () => {
    const allAngles = buildPhotoListParams(null);

    expect(allAngles).toEqual({ limit: 30 });
    expect(Object.keys(allAngles)).toEqual(['limit']);
    expect(buildPhotoListParams('side', 'c-2')).toEqual({ limit: 30, angle: 'side', cursor: 'c-2' });
    expect(buildPhotoListParams(null, 'c-2')).toStrictEqual({ limit: 30, cursor: 'c-2' });
    expect(buildPhotoListParams('back')).toStrictEqual({ limit: 30, angle: 'back' });
  });

  it('FEGAL-02 buildComparisonListParams luôn có limit 20, chỉ thêm cursor khi có', () => {
    const firstPage = buildComparisonListParams();

    expect(firstPage).toEqual({ limit: 20 });
    expect(Object.keys(firstPage)).toEqual(['limit']);
    expect(buildComparisonListParams('c-9')).toStrictEqual({ limit: 20, cursor: 'c-9' });
  });

  it('FEGAL-02 resolveMediaUrl ghép đường dẫn tương đối với gốc API, có hay không có "/" cuối', () => {
    expect(resolveMediaUrl('/api/v1/media/m1/content', LOCAL_BASE)).toBe(
      'http://10.0.0.5:8000/api/v1/media/m1/content',
    );
    expect(resolveMediaUrl('/api/v1/media/m1/content', LOCAL_BASE + '/')).toBe(
      'http://10.0.0.5:8000/api/v1/media/m1/content',
    );
  });

  it('FEGAL-02 resolveMediaUrl giữ nguyên URL tuyệt đối, chuỗi rỗng hay không hợp lệ thì null', () => {
    expect(resolveMediaUrl(S3_URL, LOCAL_BASE)).toBe(S3_URL);
    expect(resolveMediaUrl('http://cdn.test/a.jpg', LOCAL_BASE)).toBe('http://cdn.test/a.jpg');
    expect(resolveMediaUrl('')).toBeNull();
    expect(resolveMediaUrl('abc')).toBeNull();
  });

  it('FEGAL-02 resolveMediaUrl mặc định dùng API_BASE_URL của client', () => {
    const { API_BASE_URL } = jest.requireActual<{ API_BASE_URL: string }>('@/services/api/client');
    const expected = API_BASE_URL.replace(/\/api\/v1\/?$/, '') + '/api/v1/media/m1/content';

    expect(resolveMediaUrl('/api/v1/media/m1/content')).toBe(expected);
  });

  it('FEGAL-02 pickFullMediaId ưu tiên ảnh watermark, chưa có thì dùng ảnh gốc', () => {
    expect(pickFullMediaId(P_W06)).toBe('m-w06-wm');
    expect(pickFullMediaId(P_SIDE)).toBe('m-side-o');
  });

  it('FEGAL-02 positionFromTouch kẹp trong [0, 1], khung chưa đo thì 0,5', () => {
    expect(positionFromTouch(75, 300)).toBe(0.25);
    expect(positionFromTouch(-10, 300)).toBe(0);
    expect(positionFromTouch(400, 300)).toBe(1);
    expect(positionFromTouch(10, 0)).toBe(0.5);
    expect(positionFromTouch(10, -5)).toBe(0.5);
    expect(positionFromTouch(300, 300)).toBe(1);
  });

  it('FEGAL-02 validateAsset nhận JPEG/PNG, suy định dạng từ đuôi tên file không phân biệt hoa thường', () => {
    expect(validateAsset(ASSET_JPG)).toBeNull();
    expect(validateAsset({ uri: 'file:///b.png', mimeType: null, fileName: 'B.PNG' })).toBeNull();
  });

  it('FEGAL-02 validateAsset từ chối định dạng khác JPEG/PNG hoặc không xác định được', () => {
    expect(validateAsset({ uri: 'file:///IMG_1.heic', mimeType: 'image/heic', fileName: 'IMG_1.heic' })).toBe(
      'Chỉ hỗ trợ ảnh JPEG hoặc PNG',
    );
    expect(validateAsset({ uri: 'file:///x', mimeType: null, fileName: null })).toBe('Chỉ hỗ trợ ảnh JPEG hoặc PNG');
  });

  it('FEGAL-02 validateAsset chặn ảnh lớn hơn 10 MB, đúng 10 485 760 byte vẫn hợp lệ', () => {
    expect(validateAsset({ ...ASSET_JPG, fileSize: 10_485_761 })).toBe('Ảnh vượt quá 10 MB');
    expect(validateAsset({ ...ASSET_JPG, fileSize: 10_485_760 })).toBeNull();
    expect(validateAsset({ ...ASSET_JPG, fileSize: null })).toBeNull();
  });

  it('FEGAL-02 validateAsset báo sai định dạng trước khi xét dung lượng', () => {
    const bigHeic: PickedAsset = { uri: 'file:///IMG_1.heic', mimeType: 'image/heic', fileSize: 20_000_000 };

    expect(validateAsset(bigHeic)).toBe('Chỉ hỗ trợ ảnh JPEG hoặc PNG');
  });

  it('FEGAL-02 detectUploadType suy từ mimeType, rồi fileName, rồi uri', () => {
    expect(detectUploadType({ uri: 'file:///a.png', mimeType: 'IMAGE/JPEG' })).toBe('image/jpeg');
    expect(detectUploadType({ uri: 'file:///a.png', fileName: 'a.JPEG' })).toBe('image/jpeg');
    expect(detectUploadType({ uri: 'file:///cache/A.Jpg', fileName: null })).toBe('image/jpeg');
    expect(detectUploadType({ uri: 'file:///cache/a.png', fileName: 'anh' })).toBe('image/png');
    expect(detectUploadType({ uri: 'file:///cache/a.gif' })).toBeNull();
  });

  it('FEGAL-02 buildUploadFile lấy tên file, không có thì đặt theo định dạng', () => {
    expect(buildUploadFile(ASSET_JPG)).toEqual({ uri: 'file:///cache/a.jpg', name: 'a.jpg', type: 'image/jpeg' });
    expect(buildUploadFile({ uri: 'file:///cache/b.png', mimeType: 'image/png', fileName: null })).toEqual({
      uri: 'file:///cache/b.png',
      name: 'progress.png',
      type: 'image/png',
    });
    expect(buildUploadFile({ uri: 'file:///cache/c.jpeg' })).toEqual({
      uri: 'file:///cache/c.jpeg',
      name: 'progress.jpg',
      type: 'image/jpeg',
    });
  });

  it('FEGAL-02 buildUploadFile ném lỗi khi ảnh chưa qua validateAsset', () => {
    expect(() => buildUploadFile({ uri: 'file:///IMG_1.heic', mimeType: 'image/heic' })).toThrow(
      'Chỉ hỗ trợ ảnh JPEG hoặc PNG',
    );
  });
});
