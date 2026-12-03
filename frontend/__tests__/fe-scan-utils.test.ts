import {
  addErrorMessage,
  confidenceLabel,
  MAX_SCAN_BYTES,
  PICKER_OPTIONS,
  predictionLine,
  SCAN_SESSION_NAME,
  scanErrorMessage,
  toScanUpload,
} from '@/screens/equipment-scanner/scan-utils';
import type { PickedAsset, ScanUploadResult } from '@/types/equipment-scanner';

import { apiError, ASSET_JPG, FILE_JPG, networkError } from '../test-utils/fe-scan-fixtures';

const UNSUPPORTED: ScanUploadResult = { ok: false, error: 'Chỉ hỗ trợ ảnh JPEG hoặc PNG' };

type UploadCase = { name: string; asset: PickedAsset; expected: ScanUploadResult };

// Các ca (a)…(f) của FESCAN-01 (spec fe-equipment-scanner §5), kết quả đúng như cột "Kết quả mong đợi".
const UPLOAD_CASES: UploadCase[] = [
  { name: '(a) ASSET-JPG ra FILE-JPG', asset: ASSET_JPG, expected: { ok: true, file: FILE_JPG } },
  {
    name: '(b) không mimeType, không fileName: suy type từ đuôi uri, tên mặc định scan.png',
    asset: { uri: 'file:///cache/b.png', mimeType: null, fileName: null },
    expected: { ok: true, file: { uri: 'file:///cache/b.png', name: 'scan.png', type: 'image/png' } },
  },
  {
    name: '(c) mimeType image/jpg đổi thành image/jpeg, giữ fileName',
    asset: { uri: 'file:///x/IMG.JPG', mimeType: 'image/jpg', fileName: 'IMG.JPG' },
    expected: { ok: true, file: { uri: 'file:///x/IMG.JPG', name: 'IMG.JPG', type: 'image/jpeg' } },
  },
  {
    name: '(d) HEIC bị từ chối',
    asset: { uri: 'file:///IMG_1.heic', mimeType: 'image/heic', fileName: 'IMG_1.heic', fileSize: 3000000 },
    expected: UNSUPPORTED,
  },
  {
    name: '(e) không suy được type (uri không có đuôi) bị từ chối',
    asset: { uri: 'file:///x', mimeType: null, fileName: null },
    expected: UNSUPPORTED,
  },
  {
    name: '(f) fileSize vượt 10 MB 1 byte bị từ chối',
    asset: { ...ASSET_JPG, fileSize: 10485761 },
    expected: { ok: false, error: 'Ảnh vượt quá 10 MB' },
  },
];

describe('scan-utils: toScanUpload và hằng số (spec fe-equipment-scanner §2.3 "Hàm thuần")', () => {
  it.each(UPLOAD_CASES)('FESCAN-01 toScanUpload $name', ({ asset, expected }) => {
    expect(toScanUpload(asset)).toEqual(expected);
  });

  it('FESCAN-01 (g) fileSize đúng bằng MAX_SCAN_BYTES vẫn hợp lệ', () => {
    expect(toScanUpload({ ...ASSET_JPG, fileSize: 10485760 })).toEqual({ ok: true, file: FILE_JPG });
  });

  it('FESCAN-01 (h) không có fileSize thì bỏ qua bước kiểm dung lượng', () => {
    expect(toScanUpload({ ...ASSET_JPG, fileSize: undefined })).toEqual({ ok: true, file: FILE_JPG });
  });

  it('toScanUpload chấp nhận ảnh WebP, chuẩn hoá MIME có tham số và fallback sang đuôi của uri', () => {
    expect(toScanUpload({ uri: 'file:///cache/m.webp', mimeType: 'image/webp', fileName: null })).toEqual({
      ok: true,
      file: { uri: 'file:///cache/m.webp', name: 'scan.webp', type: 'image/webp' },
    });
    expect(toScanUpload({ uri: 'file:///cache/a.jpg?v=1', mimeType: null, fileName: 'IMG_100' })).toEqual({
      ok: true,
      file: { uri: 'file:///cache/a.jpg?v=1', name: 'IMG_100', type: 'image/jpeg' },
    });
    expect(toScanUpload({ uri: 'blob:https://example.com/1', mimeType: 'IMAGE/JPEG; charset=utf-8', fileName: 'p.jpg' })).toEqual({
      ok: true,
      file: { uri: 'blob:https://example.com/1', name: 'p.jpg', type: 'image/jpeg' },
    });
  });

  it('FESCAN-01 MAX_SCAN_BYTES là 10 MiB và PICKER_OPTIONS chỉ ảnh, chất lượng 0.8, không EXIF', () => {
    expect(MAX_SCAN_BYTES).toBe(10485760);
    expect(PICKER_OPTIONS).toEqual({ mediaTypes: ['images'], quality: 0.8, exif: false });
  });
});

describe('scan-utils: nhãn và thông điệp (spec fe-equipment-scanner §2.3, §2.4)', () => {
  it.each([
    [0.9234, 'Độ tin cậy 92%'],
    [0.0154, 'Độ tin cậy 2%'],
    [1, 'Độ tin cậy 100%'],
    [0, 'Độ tin cậy 0%'],
    [null, 'Độ tin cậy chưa xác định'],
  ])('FESCAN-02 confidenceLabel(%p) trả "%s"', (confidence, expected) => {
    expect(confidenceLabel(confidence)).toBe(expected);
  });

  it('FESCAN-02 predictionLine ghép tên thiết bị và phần trăm làm tròn', () => {
    const prediction = {
      equipment_id: 14,
      equipment_code: 'lat_pulldown_machine',
      equipment_name: 'Máy kéo xô',
      confidence: 0.0512,
    };
    expect(predictionLine(prediction)).toBe('Máy kéo xô · 5%');
  });

  it.each([
    ['422 validation_error', apiError(422, 'validation_error'), 'Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB'],
    ['503 service_unavailable', apiError(503, 'service_unavailable'), 'Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút'],
    ['403 permission_denied', apiError(403, 'permission_denied'), 'Bạn không có quyền thực hiện thao tác này'],
    ['lỗi mạng', networkError(), 'Không kết nối được máy chủ'],
    ['500 internal_error', apiError(500, 'internal_error', 'Lỗi hệ thống'), 'Lỗi hệ thống'],
    ['Error thường', new Error('x'), 'Đã có lỗi, vui lòng thử lại'],
  ])('FESCAN-02 scanErrorMessage với %s', (_label, err, expected) => {
    expect(scanErrorMessage(err)).toBe(expected);
  });

  it.each([
    ['409 session_not_in_progress', apiError(409, 'session_not_in_progress'), 'Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới'],
    ['404 workout_session_not_found', apiError(404, 'workout_session_not_found'), 'Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới'],
    ['409 session_already_in_progress', apiError(409, 'session_already_in_progress'), 'Bạn vừa bắt đầu một buổi tập khác. Hãy bấm thêm lại'],
    ['404 exercise_not_found', apiError(404, 'exercise_not_found'), 'Bài tập này không còn trong thư viện'],
    ['403 permission_denied', apiError(403, 'permission_denied'), 'Bạn không có quyền thực hiện thao tác này'],
    ['lỗi mạng', networkError(), 'Không kết nối được máy chủ'],
    ['422 validation_error', apiError(422, 'validation_error', 'Dữ liệu gửi lên không hợp lệ'), 'Dữ liệu gửi lên không hợp lệ'],
  ])('FESCAN-02 addErrorMessage với %s', (_label, err, expected) => {
    expect(addErrorMessage(err)).toBe(expected);
  });

  it('FESCAN-02 SCAN_SESSION_NAME là tên buổi tạo mới khi chưa có buổi đang dở', () => {
    expect(SCAN_SESSION_NAME).toBe('Buổi tập hôm nay');
  });
});
