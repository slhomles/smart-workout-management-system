/**
 * Màn quét thiết bị `ScanScreen`: kết quả đủ tin cậy kèm bài gợi ý, kết quả chưa chắc chắn, không nhận ra
 * thiết bị và thiết bị chưa có bài (spec fe-equipment-scanner §2.2 "Màn quét", "4 trạng thái"; §2.4;
 * §5 FESCAN-10..FESCAN-12). Giả API bằng `jest.mock` service (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import ScanScreen from '@/screens/equipment-scanner/ScanScreen';
import { getMe } from '@/services/auth';
import { createEquipmentScan } from '@/services/equipment-scanner';
import { listSessions } from '@/services/workout';
import { useSession } from '@/store/session';
import type { EquipmentScan } from '@/types/equipment-scanner';

import {
  ASSET_JPG,
  cleanupClients,
  ME_DEMO,
  renderWithClient,
  SCAN_LOW,
  SCAN_NONE,
  SCAN_NOSUG,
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
const mockedListSessions = jest.mocked(listSessions);
const mockedRouter = jest.mocked(router);
const mockedPicker = jest.mocked(ImagePicker);

// Chuỗi kỳ vọng chép nguyên từ spec §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const CAMERA = 'Chụp ảnh';
const LIBRARY = 'Chọn từ thư viện';
const PHOTO = 'Ảnh thiết bị đã chụp';
const RESULT_TITLE = 'Thiết bị nhận diện';
const OTHERS_TITLE = 'Khả năng khác';
const LOW_CONFIDENCE = 'Kết quả chưa chắc chắn';
const LOW_CONFIDENCE_HINT = 'Chụp lại gần hơn, đủ sáng để nhận gợi ý bài tập';
const SUGGESTIONS_TITLE = 'Bài tập gợi ý';
const NO_SUGGESTIONS = 'Chưa có bài tập cho thiết bị này';
const NOT_RECOGNIZED = 'Không nhận diện được thiết bị';
const NOT_RECOGNIZED_HINT = 'Hãy chụp lại rõ hơn: đủ sáng, thấy toàn bộ máy';
const EQUIPMENT = 'Máy kéo cáp đôi';
const SUGGESTED_NAMES = ['Ép ngực với cáp', 'Face Pull', 'Kéo cáp tay sau'];
const ADD_BUTTON = /^Thêm .* vào buổi tập$/;

type PickResult = Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>;

/** Kết quả picker giả; chỉ các field module đọc (`PickedAsset`), ép kiểu vì mock không cần đủ field. */
function picked(asset: object): PickResult {
  return { canceled: false, assets: [asset] } as unknown as PickResult;
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

/**
 * "Màn có kết quả X" (spec §5): `getMe` trả me demo, thư viện trả ASSET-JPG, `createEquipmentScan` trả X,
 * bấm "Chọn từ thư viện" rồi chờ kết quả hiện ra (`waitText` là chữ chắc chắn có khi kết quả đã về).
 */
async function renderWithResult(result: EquipmentScan, waitText: string) {
  mockedScan.mockResolvedValue(result);
  mockedPicker.launchImageLibraryAsync.mockResolvedValue(picked(ASSET_JPG));
  await renderWithClient(<ScanScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: LIBRARY }));
  await screen.findByLabelText(PHOTO);
  await screen.findByText(waitText);
}

/** Tên bài gợi ý theo đúng thứ tự xuất hiện trong cây render. */
function renderedSuggestionNames(): unknown[] {
  return screen.getAllByText(/^(Ép ngực với cáp|Face Pull|Kéo cáp tay sau)$/).map((node) => node.props.children);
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

describe('ScanScreen: kết quả đủ tin cậy và bài gợi ý', () => {
  it('FESCAN-10 hiện thẻ kết quả, gợi ý đúng thứ tự, nút thêm theo quyền; bấm bài thì mở chi tiết', async () => {
    await renderWithResult(SCAN_OK, SUGGESTIONS_TITLE);

    expect(screen.getByText(RESULT_TITLE)).toBeTruthy();
    expect(screen.getByText(EQUIPMENT)).toBeTruthy();
    expect(screen.getByText('Độ tin cậy 92%')).toBeTruthy();
    expect(screen.getByText(OTHERS_TITLE)).toBeTruthy();
    expect(screen.getByText('Máy kéo xô · 5%')).toBeTruthy();
    expect(screen.getByText('Máy kéo cáp ngồi · 2%')).toBeTruthy();
    expect(screen.queryByText('Máy kéo cáp đôi · 92%')).toBeNull();
    expect(screen.queryByText(LOW_CONFIDENCE)).toBeNull();

    expect(screen.getByText(SUGGESTIONS_TITLE)).toBeTruthy();
    expect(renderedSuggestionNames()).toEqual(SUGGESTED_NAMES);
    expect(screen.getAllByLabelText('Độ khó 1/3')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: ADD_BUTTON })).toHaveLength(3);
    expect(button('Thêm Ép ngực với cáp vào buổi tập')).toBeTruthy();

    await fireEvent.press(screen.getByText('Ép ngực với cáp'));

    expect(mockedRouter.push).toHaveBeenCalledWith('/exercises/cable-chest-fly');
    expect(mockedListSessions).not.toHaveBeenCalled();
  });
});

describe('ScanScreen: kết quả chưa đủ tin cậy', () => {
  it('FESCAN-11 hiện cảnh báo và khả năng khác, không có mục gợi ý hay nút thêm', async () => {
    await renderWithResult(SCAN_LOW, LOW_CONFIDENCE);

    expect(screen.getByText(EQUIPMENT)).toBeTruthy();
    expect(screen.getByText('Độ tin cậy 55%')).toBeTruthy();
    expect(screen.getByText(LOW_CONFIDENCE)).toBeTruthy();
    expect(screen.getByText(LOW_CONFIDENCE_HINT)).toBeTruthy();
    expect(screen.getByText(OTHERS_TITLE)).toBeTruthy();
    expect(screen.getByText('Máy kéo xô · 30%')).toBeTruthy();
    expect(screen.queryByText(SUGGESTIONS_TITLE)).toBeNull();
    expect(screen.queryByText(NO_SUGGESTIONS)).toBeNull();
    expect(screen.queryAllByRole('button', { name: /vào buổi tập$/ })).toHaveLength(0);
  });
});

describe('ScanScreen: không nhận diện được hoặc thiết bị chưa có bài', () => {
  it('FESCAN-12 (a) không nhận ra thiết bị: hiện hướng dẫn chụp lại, không có thẻ kết quả, vẫn chụp được', async () => {
    await renderWithResult(SCAN_NONE, NOT_RECOGNIZED);

    expect(screen.getByText(NOT_RECOGNIZED)).toBeTruthy();
    expect(screen.getByText(NOT_RECOGNIZED_HINT)).toBeTruthy();
    expect(screen.queryByText(RESULT_TITLE)).toBeNull();
    expect(screen.queryByText(OTHERS_TITLE)).toBeNull();
    expect(button(CAMERA)).toBeTruthy();
    expect(button(CAMERA)).not.toBeDisabled();
  });

  it('FESCAN-12 (b) thiết bị chưa có bài: có mục gợi ý kèm thông báo rỗng', async () => {
    await renderWithResult(SCAN_NOSUG, SUGGESTIONS_TITLE);

    expect(screen.getByText(EQUIPMENT)).toBeTruthy();
    expect(screen.getByText(SUGGESTIONS_TITLE)).toBeTruthy();
    expect(screen.getByText(NO_SUGGESTIONS)).toBeTruthy();
  });

  it('FESCAN-12 (c) không nhận ra rồi chọn ảnh lại và nhận ra: hiện bài gợi ý, mất thông báo cũ', async () => {
    await renderWithResult(SCAN_NONE, NOT_RECOGNIZED);
    mockedScan.mockResolvedValue(SCAN_OK);

    await fireEvent.press(button(LIBRARY));

    expect(await screen.findByText('Ép ngực với cáp')).toBeTruthy();
    expect(mockedScan).toHaveBeenCalledTimes(2);
    await waitFor(() => expect(screen.queryByText(NOT_RECOGNIZED)).toBeNull());
  });
});
