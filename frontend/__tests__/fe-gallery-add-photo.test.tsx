/**
 * Màn Thêm ảnh `AddPhotoScreen`: chọn nguồn, kiểm ảnh, lưu và lỗi server
 * (spec fe-progress-gallery §2.2 "Thêm ảnh", §2.4; §5 FEGAL-11..FEGAL-14).
 * Giả API bằng `jest.mock` service, mỗi test bọc `QueryClientProvider` với `retry: false` (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import { useComparePair } from '@/hooks/progress-gallery/useComparePair';
import AddPhotoScreen from '@/screens/progress-gallery/AddPhotoScreen';
import { getMe } from '@/services/auth';
import { uploadProgressPhoto } from '@/services/progress-gallery';
import { useSession } from '@/store/session';
import type { ProgressPhoto } from '@/types/progress-gallery';

import {
  apiError,
  ASSET_JPG,
  cleanupClients,
  deferred,
  flushPromises,
  GALLERY_DEMO_ME,
  GALLERY_EDITOR_ME,
  networkError,
  P_SIDE,
  P_W06,
  renderWithClient,
  SESSION_USER,
} from '../test-utils/fe-gallery-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/progress-gallery');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
// `jest.setup.ts` là file core nên mock picker ngay trong file test (spec §5 "Quy ước chung", §6 ý 1).
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
// `Image` giả giữ `accessibilityLabel` để tìm được "Ảnh xem trước"; factory không được tham chiếu biến ngoài.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source, accessibilityLabel }: { source: { uri: string }; accessibilityLabel?: string }) =>
      createElement(View, { testID: 'image:' + source.uri, accessibilityLabel }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy song song với --coverage, test đầu có
// thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedUpload = jest.mocked(uploadProgressPhoto);
const mockedRouter = jest.mocked(router);
const mockedPicker = jest.mocked(ImagePicker);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const CAMERA = 'Chụp ảnh trực tiếp';
const LIBRARY = 'Tải ảnh từ thư viện';
const SAVE = 'Lưu vào nhật ký';
const PICK_AGAIN = 'Chọn ảnh khác';
const PREVIEW = 'Ảnh xem trước';
const NOTE = 'Ghi chú';
const PICKER_OPTIONS = { mediaTypes: ['images'], quality: 0.8, exif: false };
const UPLOAD_FILE = { uri: 'file:///cache/a.jpg', name: 'a.jpg', type: 'image/jpeg' };

type PickResult = Awaited<ReturnType<typeof ImagePicker.launchCameraAsync>>;
type CameraPermission = Awaited<ReturnType<typeof ImagePicker.requestCameraPermissionsAsync>>;

/** Kết quả picker giả; chỉ các field module đọc (spec §2.3 `PickedAsset`), ép kiểu vì mock không cần đủ field. */
function picked(asset: object): PickResult {
  return { canceled: false, assets: [asset] } as unknown as PickResult;
}

const CANCELED = { canceled: true, assets: null } as PickResult;

function cameraPermission(isGranted: boolean): CameraPermission {
  return { granted: isGranted } as CameraPermission;
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

function isChipSelected(name: string): boolean | undefined {
  return button(name).props.accessibilityState?.selected;
}

async function renderAddPhoto() {
  const client = await renderWithClient(<AddPhotoScreen />);
  await screen.findByLabelText(CAMERA);
  return client;
}

/** Render, chọn ASSET-JPG theo nguồn và chờ tới bước 2. */
async function renderWithAsset(source: 'camera' | 'library') {
  if (source === 'camera') {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(true));
    mockedPicker.launchCameraAsync.mockResolvedValue(picked(ASSET_JPG));
  } else {
    mockedPicker.launchImageLibraryAsync.mockResolvedValue(picked(ASSET_JPG));
  }
  const client = await renderAddPhoto();
  await fireEvent.press(screen.getByLabelText(source === 'camera' ? CAMERA : LIBRARY));
  await screen.findByLabelText(PREVIEW);
  return client;
}

beforeEach(() => {
  jest.clearAllMocks();
  // `useMe` tắt khi `signedOut` nên màn dùng `useMe` cần phiên `signedIn` (spec §5).
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useComparePair.getState().clear();
  mockedGetMe.mockResolvedValue(GALLERY_DEMO_ME);
});

afterEach(async () => {
  await cleanupClients();
});

describe('AddPhotoScreen: chụp bằng camera', () => {
  it('FEGAL-11 ban đầu có 2 nút chọn nguồn, chưa có nút lưu', async () => {
    await renderAddPhoto();

    expect(button(CAMERA)).toBeTruthy();
    expect(button(LIBRARY)).toBeTruthy();
    expect(screen.getByText('Thêm ảnh mới')).toBeTruthy();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
    expect(screen.queryByLabelText(PREVIEW)).toBeNull();
  });

  it('FEGAL-11 (a) bị từ chối quyền camera: hiện thông điệp, không mở camera', async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(false));
    await renderAddPhoto();

    await fireEvent.press(button(CAMERA));

    expect(await screen.findByText('Cần quyền truy cập camera để chụp ảnh')).toBeTruthy();
    expect(mockedPicker.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
  });

  it('FEGAL-11 (b) huỷ chụp: gọi camera đúng 1 lần với PICKER_OPTIONS, giữ nguyên bước chọn nguồn', async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(true));
    mockedPicker.launchCameraAsync.mockResolvedValue(CANCELED);
    await renderAddPhoto();

    await fireEvent.press(button(CAMERA));
    await flushPromises();

    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync.mock.calls[0]?.[0]).toEqual(PICKER_OPTIONS);
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
    expect(button(CAMERA)).toBeTruthy();
    expect(screen.queryByText('Cần quyền truy cập camera để chụp ảnh')).toBeNull();
  });

  it('FEGAL-11 (c) chụp xong: có ảnh xem trước, form lưu, "Mặt trước" mặc định; "Chọn ảnh khác" quay lại bước 1', async () => {
    await renderWithAsset('camera');

    expect(screen.getByLabelText(PREVIEW)).toBeTruthy();
    expect(screen.getByTestId('image:file:///cache/a.jpg')).toBeTruthy();
    expect(button(SAVE)).toBeTruthy();
    expect(button(PICK_AGAIN)).toBeTruthy();
    expect(screen.getByLabelText(NOTE)).toBeTruthy();
    expect(isChipSelected('Mặt trước')).toBe(true);
    expect(isChipSelected('Mặt bên')).toBe(false);
    expect(isChipSelected('Mặt sau')).toBe(false);
    expect(screen.queryByLabelText(CAMERA)).toBeNull();

    await fireEvent.press(button(PICK_AGAIN));

    expect(button(CAMERA)).toBeTruthy();
    expect(button(LIBRARY)).toBeTruthy();
    expect(screen.queryByLabelText(PREVIEW)).toBeNull();
    expect(screen.queryByLabelText(SAVE)).toBeNull();
  });
});

describe('AddPhotoScreen: chọn từ thư viện, ảnh không hợp lệ', () => {
  it('FEGAL-12 ảnh HEIC rồi ảnh > 10 MB: hiện lỗi, vẫn ở bước chọn, không xin quyền camera, không tải lên', async () => {
    mockedPicker.launchImageLibraryAsync
      .mockResolvedValueOnce(
        picked({ uri: 'file:///IMG_1.heic', mimeType: 'image/heic', fileName: 'IMG_1.heic', fileSize: 3000000 }),
      )
      .mockResolvedValueOnce(picked({ ...ASSET_JPG, fileSize: 10485761 }));
    await renderAddPhoto();

    await fireEvent.press(button(LIBRARY));
    expect(await screen.findByText('Chỉ hỗ trợ ảnh JPEG hoặc PNG')).toBeTruthy();
    expect(screen.queryByLabelText(PREVIEW)).toBeNull();

    await fireEvent.press(button(LIBRARY));
    expect(await screen.findByText('Ảnh vượt quá 10 MB')).toBeTruthy();
    expect(screen.queryByText('Chỉ hỗ trợ ảnh JPEG hoặc PNG')).toBeNull();
    expect(screen.queryByLabelText(PREVIEW)).toBeNull();
    expect(screen.queryByLabelText(SAVE)).toBeNull();

    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
    expect(mockedPicker.launchImageLibraryAsync.mock.calls[0]?.[0]).toEqual(PICKER_OPTIONS);
    expect(mockedPicker.launchImageLibraryAsync.mock.calls[1]?.[0]).toEqual(PICKER_OPTIONS);
    expect(mockedPicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockedUpload).not.toHaveBeenCalled();
  });

  it('FEGAL-12 (d) thiếu PERM: hiện thông điệp không có quyền, không có nút chọn nguồn', async () => {
    mockedGetMe.mockResolvedValue(GALLERY_EDITOR_ME);
    await renderWithClient(<AddPhotoScreen />);

    expect(await screen.findByText('Bạn không có quyền xem nhật ký ảnh')).toBeTruthy();
    expect(screen.queryByLabelText(CAMERA)).toBeNull();
    expect(screen.queryByLabelText(LIBRARY)).toBeNull();
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(mockedUpload).not.toHaveBeenCalled();
  });
});

describe('AddPhotoScreen: lưu thành công', () => {
  it('FEGAL-13 (a) góc "Mặt bên", ghi chú được trim, bấm lưu 2 lần chỉ gửi 1 lần; xong thì invalidate và quay lại', async () => {
    const client = await renderWithAsset('library');
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    const upload = deferred<ProgressPhoto>();
    mockedUpload.mockReturnValue(upload.promise);

    await fireEvent.press(button('Mặt bên'));
    expect(isChipSelected('Mặt bên')).toBe(true);
    expect(isChipSelected('Mặt trước')).toBe(false);
    await fireEvent.changeText(screen.getByLabelText(NOTE), '  Tuần 7 ');

    await fireEvent.press(screen.getByLabelText(SAVE));
    await fireEvent.press(screen.getByLabelText(SAVE));

    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0]?.[0]).toEqual({
      file: UPLOAD_FILE,
      angle: 'side',
      capture_source: 'library',
      note: 'Tuần 7',
    });
    expect(mockedRouter.back).not.toHaveBeenCalled();

    upload.resolve({ ...P_SIDE, id: 'p-new' });

    await waitFor(() => expect(mockedRouter.back).toHaveBeenCalledTimes(1));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['progress-photos'] });
    // Đánh dấu lưới cần tải lại trước khi rời màn (spec §2.2 "Lưu").
    expect(invalidate.mock.invocationCallOrder[0]).toBeLessThan(mockedRouter.back.mock.invocationCallOrder[0] ?? 0);
    expect(mockedUpload).toHaveBeenCalledTimes(1);
  });

  it('FEGAL-13 (b) camera, góc mặc định, ghi chú trống: không gửi key note; server xử lý lỗi vẫn quay lại', async () => {
    const client = await renderWithAsset('camera');
    const invalidate = jest.spyOn(client, 'invalidateQueries');
    mockedUpload.mockResolvedValue({ ...P_W06, id: 'p-new2', processing_status: 'failed' });

    await fireEvent.press(screen.getByLabelText(SAVE));

    await waitFor(() => expect(mockedRouter.back).toHaveBeenCalledTimes(1));
    expect(mockedUpload).toHaveBeenCalledTimes(1);
    expect(mockedUpload.mock.calls[0]?.[0]).toEqual({ file: UPLOAD_FILE, angle: 'front', capture_source: 'camera' });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['progress-photos'] });
  });

  it('FEGAL-13 (c) ghi chú 501 ký tự: lỗi dưới ô "Ghi chú", không gọi API', async () => {
    await renderWithAsset('library');

    await fireEvent.changeText(screen.getByLabelText(NOTE), 'a'.repeat(501));
    await fireEvent.press(screen.getByLabelText(SAVE));

    expect(within(screen.getByTestId('field-Ghi chú')).getByText('Ghi chú tối đa 500 ký tự')).toBeTruthy();
    expect(mockedUpload).not.toHaveBeenCalled();
    expect(mockedRouter.back).not.toHaveBeenCalled();
  });
});

describe('AddPhotoScreen: lỗi server khi lưu', () => {
  const INVALID_MESSAGE = 'Dữ liệu gửi lên không hợp lệ';
  const CASES: { name: string; error: Error; expected: string; isNoteField?: boolean }[] = [
    {
      name: '(1) 422 field file',
      error: apiError(422, 'validation_error', [{ field: 'file', message: 'Ảnh phải là JPEG hoặc PNG', code: 'value_error' }], INVALID_MESSAGE),
      expected: 'Ảnh phải là JPEG hoặc PNG',
    },
    {
      name: '(2) 422 field note',
      error: apiError(422, 'validation_error', [{ field: 'note', message: 'Ghi chú quá dài', code: 'string_too_long' }], INVALID_MESSAGE),
      expected: 'Ghi chú quá dài',
      isNoteField: true,
    },
    {
      name: '(3) 422 field taken_at',
      error: apiError(422, 'validation_error', [{ field: 'taken_at', message: 'Thời điểm chụp không hợp lệ', code: 'value_error' }], INVALID_MESSAGE),
      expected: INVALID_MESSAGE,
    },
    {
      name: '(4) 503 service_unavailable',
      error: apiError(503, 'service_unavailable', [{ field: 'storage', message: 'x', code: 'down' }]),
      expected: 'Kho lưu trữ ảnh đang gián đoạn, vui lòng thử lại sau',
    },
    { name: '(5) 403 permission_denied', error: apiError(403, 'permission_denied'), expected: 'Bạn không có quyền thực hiện thao tác này' },
    { name: '(6) lỗi mạng', error: networkError(), expected: 'Không kết nối được máy chủ' },
  ];

  it('FEGAL-14 lần lượt 6 lỗi: hiện đúng thông điệp, không rời màn, giữ ảnh và bấm lưu lại được', async () => {
    await renderWithAsset('library');

    for (const [index, item] of CASES.entries()) {
      mockedUpload.mockRejectedValueOnce(item.error);
      await fireEvent.press(screen.getByLabelText(SAVE));

      expect(await screen.findByText(item.expected)).toBeTruthy();
      if (item.isNoteField) {
        expect(within(screen.getByTestId('field-Ghi chú')).getByText(item.expected)).toBeTruthy();
      } else {
        expect(within(screen.getByTestId('field-Ghi chú')).queryByText(item.expected)).toBeNull();
      }
      expect(mockedUpload).toHaveBeenCalledTimes(index + 1);
      expect(mockedRouter.back).not.toHaveBeenCalled();
      expect(screen.getByLabelText(PREVIEW)).toBeTruthy();
    }
    // Mã khác không lộ `details[].message` thô của server (ca 4).
    expect(screen.queryByText('x')).toBeNull();

    mockedUpload.mockRejectedValueOnce(networkError());
    await fireEvent.press(screen.getByLabelText(SAVE));
    await flushPromises();
    expect(mockedUpload).toHaveBeenCalledTimes(CASES.length + 1);
    expect(mockedRouter.back).not.toHaveBeenCalled();
  });

  it('FEGAL-14 lỗi của lần lưu trước bị xoá khi lưu lại', async () => {
    await renderWithAsset('library');
    const [fileCase, networkCase] = [CASES[0], CASES[5]];
    if (!fileCase || !networkCase) throw new Error('thiếu ca lỗi');

    mockedUpload.mockRejectedValueOnce(fileCase.error);
    await fireEvent.press(screen.getByLabelText(SAVE));
    expect(await screen.findByText(fileCase.expected)).toBeTruthy();

    mockedUpload.mockRejectedValueOnce(networkCase.error);
    await fireEvent.press(screen.getByLabelText(SAVE));
    expect(await screen.findByText(networkCase.expected)).toBeTruthy();
    expect(screen.queryByText(fileCase.expected)).toBeNull();
    expect(screen.getByLabelText(PREVIEW)).toBeTruthy();
  });
});
