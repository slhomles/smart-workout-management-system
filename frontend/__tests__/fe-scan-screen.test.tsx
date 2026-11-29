/**
 * Màn quét thiết bị `ScanScreen`: quyền, trạng thái `me`, chụp/chọn ảnh, đang nhận diện, lỗi và thử lại
 * (spec fe-equipment-scanner §2.2 "Quyền", "Màn quét", "Chụp ảnh / chọn ảnh", "4 trạng thái"; §2.4;
 * §5 FESCAN-06..FESCAN-09, FESCAN-13). Giả API bằng `jest.mock` service (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { AxiosError } from 'axios';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import ScanScreen from '@/screens/equipment-scanner/ScanScreen';
import { getMe } from '@/services/auth';
import { createEquipmentScan } from '@/services/equipment-scanner';
import { useSession } from '@/store/session';
import type { EquipmentScan } from '@/types/equipment-scanner';

import {
  apiError,
  ASSET_JPG,
  cleanupClients,
  deferred,
  FILE_JPG,
  ME_DEMO,
  ME_NOAI,
  networkError,
  renderWithClient,
  SCAN_OK,
  SESSION_USER,
} from '../test-utils/fe-scan-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/equipment-scanner');
jest.mock('@/services/workout');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Redirect: () => null,
}));
// `jest.setup.ts` là file core nên mock picker ngay trong file test (spec §5 "Quy ước chung").
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
// `Image` giả hiện URL nguồn trong testID; factory của `jest.mock` không được tham chiếu biến ngoài.
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu nạp lười module React Native; cổng chạy song song với --coverage có thể vượt 5s mặc định.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedScan = jest.mocked(createEquipmentScan);
const mockedRouter = jest.mocked(router);
const mockedPicker = jest.mocked(ImagePicker);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const CAMERA = 'Chụp ảnh';
const LIBRARY = 'Chọn từ thư viện';
const PHOTO = 'Ảnh thiết bị đã chụp';
const RECOGNIZING = 'Đang nhận diện thiết bị...';
const RESULT_TITLE = 'Thiết bị nhận diện';
const FRAME_HINT = 'Hướng camera vào toàn bộ máy tập, đủ sáng và không bị che';
const CAMERA_DENIED = 'Cần quyền truy cập camera để chụp ảnh. Bạn có thể chọn ảnh từ thư viện';
const NO_AI_PERMISSION = 'Bạn không có quyền dùng tính năng nhận diện thiết bị';
const PICKER_OPTIONS = { mediaTypes: ['images'], quality: 0.8, exif: false };
const PREVIEW_TEST_ID = 'image:file:///cache/scan.jpg';

type PickResult = Awaited<ReturnType<typeof ImagePicker.launchCameraAsync>>;
type CameraPermission = Awaited<ReturnType<typeof ImagePicker.requestCameraPermissionsAsync>>;

/** Kết quả picker giả; chỉ các field module đọc (`PickedAsset`), ép kiểu vì mock không cần đủ field. */
function picked(asset: object): PickResult {
  return { canceled: false, assets: [asset] } as unknown as PickResult;
}

function cameraPermission(isGranted: boolean): CameraPermission {
  return { granted: isGranted } as CameraPermission;
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

/** react-query v5 có thể truyền thêm đối số context cho `mutationFn`, nên chỉ so đối số đầu. */
function scanFileOfCall(index: number): unknown {
  return mockedScan.mock.calls[index]?.[0];
}

async function renderScan() {
  await renderWithClient(<ScanScreen />);
  await screen.findByRole('button', { name: CAMERA });
}

/** Thư viện trả ASSET-JPG, bấm "Chọn từ thư viện" và chờ ảnh xem trước hiện ra. */
async function pickFromLibrary() {
  mockedPicker.launchImageLibraryAsync.mockResolvedValue(picked(ASSET_JPG));
  await renderScan();
  await fireEvent.press(button(LIBRARY));
  await screen.findByLabelText(PHOTO);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedScan]) mock.mockReset();
  mockedPicker.requestCameraPermissionsAsync.mockReset();
  mockedPicker.launchCameraAsync.mockReset();
  mockedPicker.launchImageLibraryAsync.mockReset();
  // `useMe` tắt khi `signedOut` nên cần phiên `signedIn` (spec §5 "Quy ước chung").
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  mockedGetMe.mockResolvedValue(ME_DEMO);
});

afterEach(cleanupClients);

describe('ScanScreen: quyền, trạng thái me, quay lại', () => {
  it('FESCAN-06 (a) getMe chưa trả về: hiện trạng thái đang tải', async () => {
    mockedGetMe.mockReturnValue(new Promise(() => undefined));
    await renderWithClient(<ScanScreen />);

    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    expect(screen.queryByLabelText(CAMERA)).toBeNull();
  });

  it('FESCAN-06 (b) getMe lỗi mạng rồi bấm Thử lại: tải lại và hiện nút chụp', async () => {
    mockedGetMe.mockReset();
    mockedGetMe.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(ME_DEMO);
    await renderWithClient(<ScanScreen />);

    expect(await screen.findByText('Không kết nối được máy chủ')).toBeTruthy();
    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByRole('button', { name: CAMERA })).toBeTruthy();
    expect(mockedGetMe).toHaveBeenCalledTimes(2);
  });

  it('FESCAN-06 (c) thiếu ai:use: báo không có quyền, không có nút, không gọi picker hay API', async () => {
    mockedGetMe.mockResolvedValue(ME_NOAI);
    await renderWithClient(<ScanScreen />);

    expect(await screen.findByText(NO_AI_PERMISSION)).toBeTruthy();
    expect(screen.queryByLabelText(CAMERA)).toBeNull();
    expect(screen.queryByLabelText(LIBRARY)).toBeNull();
    expect(mockedPicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();
    expect(mockedScan).not.toHaveBeenCalled();
  });

  it('FESCAN-06 (d) bấm Quay lại: gọi router.back một lần', async () => {
    await renderScan();

    await fireEvent.press(screen.getByLabelText('Quay lại'));

    expect(mockedRouter.back).toHaveBeenCalledTimes(1);
  });
});

describe('ScanScreen: trạng thái rỗng và chụp bằng camera', () => {
  it('FESCAN-07 (a) chưa thao tác: khung quét có hướng dẫn, hai nút bấm được, chưa có ảnh hay kết quả', async () => {
    await renderScan();

    expect(screen.getByText(FRAME_HINT)).toBeTruthy();
    expect(button(CAMERA)).not.toBeDisabled();
    expect(button(LIBRARY)).not.toBeDisabled();
    expect(screen.queryByLabelText(PHOTO)).toBeNull();
    expect(screen.queryByText(RESULT_TITLE)).toBeNull();
  });

  it('FESCAN-07 (b) bị từ chối quyền camera: hiện thông báo, không mở camera', async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(false));
    await renderScan();

    await fireEvent.press(button(CAMERA));

    expect(await screen.findByText(CAMERA_DENIED)).toBeTruthy();
    expect(mockedPicker.requestCameraPermissionsAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(mockedScan).not.toHaveBeenCalled();
  });

  it('FESCAN-07 (c) huỷ chụp: mở camera đúng tuỳ chọn một lần, không gửi ảnh', async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(true));
    mockedPicker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null } as PickResult);
    await renderScan();

    await fireEvent.press(button(CAMERA));

    await waitFor(() => expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1));
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledWith(PICKER_OPTIONS);
    expect(mockedScan).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(PHOTO)).toBeNull();
  });

  it('FESCAN-07 (d) camera trả danh sách ảnh rỗng: không gửi ảnh, không có ảnh xem trước', async () => {
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(true));
    mockedPicker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [] } as unknown as PickResult);
    await renderScan();

    await fireEvent.press(button(CAMERA));

    await waitFor(() => expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1));
    expect(mockedScan).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(PHOTO)).toBeNull();
  });
});

describe('ScanScreen: chọn từ thư viện', () => {
  it('FESCAN-08 ảnh HEIC rồi ảnh quá 10 MB: lần lượt báo lỗi, không xin quyền camera, không gửi ảnh', async () => {
    const heic = { uri: 'file:///IMG_1.heic', mimeType: 'image/heic', fileName: 'IMG_1.heic', fileSize: 3000000 };
    mockedPicker.launchImageLibraryAsync
      .mockResolvedValueOnce(picked(heic))
      .mockResolvedValueOnce(picked({ ...ASSET_JPG, fileSize: 10485761 }));
    await renderScan();

    await fireEvent.press(button(LIBRARY));
    expect(await screen.findByText('Chỉ hỗ trợ ảnh JPEG hoặc PNG')).toBeTruthy();
    await fireEvent.press(button(LIBRARY));
    expect(await screen.findByText('Ảnh vượt quá 10 MB')).toBeTruthy();

    expect(mockedPicker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledWith(PICKER_OPTIONS);
    expect(mockedScan).not.toHaveBeenCalled();
    expect(screen.queryByLabelText(PHOTO)).toBeNull();
  });
});

describe('ScanScreen: đang nhận diện', () => {
  it('FESCAN-09 trong lúc chờ khoá hai nút và chỉ gửi một lần; xong thì hiện kết quả', async () => {
    const pending = deferred<EquipmentScan>();
    mockedPicker.requestCameraPermissionsAsync.mockResolvedValue(cameraPermission(true));
    mockedPicker.launchCameraAsync.mockResolvedValue(picked(ASSET_JPG));
    mockedScan.mockReturnValue(pending.promise);
    await renderScan();

    await fireEvent.press(button(CAMERA));
    expect(await screen.findByLabelText(RECOGNIZING)).toBeTruthy();
    await fireEvent.press(button(CAMERA));
    await fireEvent.press(button(LIBRARY));

    expect(mockedScan).toHaveBeenCalledTimes(1);
    expect(scanFileOfCall(0)).toEqual(FILE_JPG);
    expect(screen.getByLabelText(PHOTO)).toBeTruthy();
    expect(screen.getByTestId(PREVIEW_TEST_ID)).toBeTruthy();
    expect(button(CAMERA)).toBeDisabled();
    expect(button(LIBRARY)).toBeDisabled();
    expect(mockedPicker.launchCameraAsync).toHaveBeenCalledTimes(1);
    expect(mockedPicker.launchImageLibraryAsync).not.toHaveBeenCalled();

    pending.resolve(SCAN_OK);

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeTruthy();
    expect(button(CAMERA)).not.toBeDisabled();
    expect(button(LIBRARY)).not.toBeDisabled();
    expect(screen.queryByLabelText(RECOGNIZING)).toBeNull();
  });
});

type ScanErrorCase = { label: string; error: () => AxiosError; message: string };

const SCAN_ERROR_CASES: ScanErrorCase[] = [
  {
    label: '(1) 422 validation_error',
    error: () => apiError(422, 'validation_error', undefined, [{ field: 'image', message: 'x', code: 'value_error' }]),
    message: 'Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB',
  },
  {
    label: '(2) 503 service_unavailable',
    error: () => apiError(503, 'service_unavailable', undefined, []),
    message: 'Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút',
  },
  {
    label: '(3) 403 permission_denied',
    error: () => apiError(403, 'permission_denied'),
    message: 'Bạn không có quyền thực hiện thao tác này',
  },
  { label: '(4) lỗi mạng', error: networkError, message: 'Không kết nối được máy chủ' },
  {
    label: '(5) 500 internal_error',
    error: () => apiError(500, 'internal_error', 'Lỗi hệ thống'),
    message: 'Lỗi hệ thống',
  },
];

describe('ScanScreen: lỗi khi nhận diện', () => {
  it.each(SCAN_ERROR_CASES)('FESCAN-13 $label: hiện thông điệp, có Thử lại, ảnh xem trước vẫn còn', async (item) => {
    mockedScan.mockRejectedValueOnce(item.error());
    await pickFromLibrary();

    expect(await screen.findByText(item.message)).toBeTruthy();
    expect(button('Thử lại')).toBeTruthy();
    expect(screen.getByLabelText(PHOTO)).toBeTruthy();
    expect(screen.queryByText(RESULT_TITLE)).toBeNull();
  });

  it('FESCAN-13 (2) bấm Thử lại: gửi lại đúng file, không mở lại thư viện, hiện kết quả', async () => {
    mockedScan.mockRejectedValueOnce(apiError(503, 'service_unavailable', undefined, [])).mockResolvedValueOnce(SCAN_OK);
    await pickFromLibrary();
    await screen.findByText('Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút');

    await fireEvent.press(button('Thử lại'));

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeTruthy();
    expect(mockedScan).toHaveBeenCalledTimes(2);
    expect(scanFileOfCall(1)).toEqual(FILE_JPG);
    expect(mockedPicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
  });
});
