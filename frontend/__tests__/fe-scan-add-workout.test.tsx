/**
 * Màn quét thiết bị `ScanScreen`: "Thêm vào buổi tập" từ bài gợi ý, phản hồi "Đã thêm …", lỗi và "Mở buổi tập"
 * (spec fe-equipment-scanner §2.2 "Thêm vào buổi tập", dòng cuối "Chụp ảnh / chọn ảnh"; §2.3 `addErrorMessage`;
 * §2.4; §5 FESCAN-14..FESCAN-16; §6 ý 11). Giả API bằng `jest.mock` service (spec §5 "Quy ước chung").
 */
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import type { QueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';

import ScanScreen from '@/screens/equipment-scanner/ScanScreen';
import { getMe } from '@/services/auth';
import { createEquipmentScan } from '@/services/equipment-scanner';
import { addSessionExercise, listSessions, startSession } from '@/services/workout';
import { useSession } from '@/store/session';
import type { SessionExercise } from '@/types/workout';

import { page } from '../test-utils/fe-dashboard-fixtures';
import {
  apiError,
  ASSET_JPG,
  cleanupClients,
  deferred,
  EMPTY_PAGE,
  ME_DEMO,
  ME_NOWORK,
  networkError,
  renderWithClient,
  SCAN_OK,
  SE,
  SESSION_IP,
  SESSION_NEW,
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
const mockedStartSession = jest.mocked(startSession);
const mockedAddSessionExercise = jest.mocked(addSessionExercise);
const mockedRouter = jest.mocked(router);
const mockedPicker = jest.mocked(ImagePicker);

// Chuỗi kỳ vọng chép nguyên từ spec §2.3, §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const LIBRARY = 'Chọn từ thư viện';
const PHOTO = 'Ảnh thiết bị đã chụp';
const SUGGESTIONS_TITLE = 'Bài tập gợi ý';
const OPEN_SESSION = 'Mở buổi tập';
const ADD_CHEST = 'Thêm Ép ngực với cáp vào buổi tập';
const ADD_FACE_PULL = 'Thêm Face Pull vào buổi tập';
const ADD_TRICEPS = 'Thêm Kéo cáp tay sau vào buổi tập';
const ADD_BUTTONS = [ADD_CHEST, ADD_FACE_PULL, ADD_TRICEPS];
const SESSION_ENDED = 'Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới';
const EXERCISE_GONE = 'Bài tập này không còn trong thư viện';
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const INVALIDATE_ARG = { queryKey: ['workout-sessions'] };
const ADD_BODY = (exerciseId: number) => ({ exercise_id: exerciseId, added_via: 'equipment_scan' });

const SE_TRICEPS: SessionExercise = {
  ...SE,
  exercise: { id: 20, slug: 'cable-triceps-pushdown', name: 'Kéo cáp tay sau', supports_ai_tracking: false },
};

type PickResult = Awaited<ReturnType<typeof ImagePicker.launchImageLibraryAsync>>;

/** Kết quả picker giả; chỉ các field module đọc (`PickedAsset`), ép kiểu vì mock không cần đủ field. */
function picked(asset: object): PickResult {
  return { canceled: false, assets: [asset] } as unknown as PickResult;
}

function button(name: string) {
  return screen.getByRole('button', { name });
}

/**
 * "Màn có kết quả SCAN-OK" (spec §5): thư viện trả ASSET-JPG, `createEquipmentScan` trả SCAN-OK, bấm "Chọn từ
 * thư viện" rồi chờ "Ép ngực với cáp" hiện ra. Trả `queryClient` để spy `invalidateQueries` trước khi bấm thêm.
 */
async function renderWithScanOk(): Promise<QueryClient> {
  mockedScan.mockResolvedValue(SCAN_OK);
  mockedPicker.launchImageLibraryAsync.mockResolvedValue(picked(ASSET_JPG));
  const { queryClient } = await renderWithClient(<ScanScreen />);
  await fireEvent.press(await screen.findByRole('button', { name: LIBRARY }));
  await screen.findByLabelText(PHOTO);
  await screen.findByText('Ép ngực với cáp');
  return queryClient;
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedScan, mockedListSessions, mockedStartSession, mockedAddSessionExercise]) {
    mock.mockReset();
  }
  mockedPicker.requestCameraPermissionsAsync.mockReset();
  mockedPicker.launchCameraAsync.mockReset();
  mockedPicker.launchImageLibraryAsync.mockReset();
  // `useMe` tắt khi `signedOut` nên cần phiên `signedIn` (spec §5 "Quy ước chung").
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  mockedGetMe.mockResolvedValue(ME_DEMO);
});

afterEach(cleanupClients);

describe('ScanScreen: thêm vào buổi tập đang dở', () => {
  it('FESCAN-14 khoá mọi nút thêm khi đang chờ, chỉ một request; xong thì hiện "Đã thêm" và mở được buổi', async () => {
    const queryClient = await renderWithScanOk();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    mockedListSessions.mockResolvedValue(page([SESSION_IP]));
    const pending = deferred<SessionExercise>();
    mockedAddSessionExercise.mockReturnValue(pending.promise);

    await fireEvent.press(button(ADD_CHEST));
    await waitFor(() => expect(mockedAddSessionExercise).toHaveBeenCalled());
    await fireEvent.press(button(ADD_CHEST));
    await fireEvent.press(button(ADD_FACE_PULL));

    await waitFor(() => {
      for (const name of ADD_BUTTONS) expect(button(name)).toBeDisabled();
    });
    expect(mockedAddSessionExercise).toHaveBeenCalledTimes(1);
    expect(mockedAddSessionExercise).toHaveBeenCalledWith('ws-1', ADD_BODY(12));
    expect(mockedStartSession).not.toHaveBeenCalled();

    pending.resolve(SE);

    expect(await screen.findByText('Đã thêm Ép ngực với cáp vào buổi tập')).toBeTruthy();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(INVALIDATE_ARG));
    for (const name of ADD_BUTTONS) expect(button(name)).not.toBeDisabled();

    await fireEvent.press(button(OPEN_SESSION));

    expect(mockedRouter.push).toHaveBeenCalledWith('/workout/session/ws-1');
  });

  it('FESCAN-14 chọn ảnh mới hợp lệ thì xoá dòng "Đã thêm" của lần trước (spec §2.2)', async () => {
    await renderWithScanOk();
    mockedListSessions.mockResolvedValue(page([SESSION_IP]));
    mockedAddSessionExercise.mockResolvedValue(SE);
    await fireEvent.press(button(ADD_CHEST));
    await screen.findByText('Đã thêm Ép ngực với cáp vào buổi tập');

    await fireEvent.press(button(LIBRARY));

    await waitFor(() => expect(mockedScan).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(SUGGESTIONS_TITLE)).toBeTruthy();
    expect(await screen.findByText('Ép ngực với cáp')).toBeTruthy();
    expect(screen.queryByText('Đã thêm Ép ngực với cáp vào buổi tập')).toBeNull();
    expect(screen.queryByLabelText(OPEN_SESSION)).toBeNull();
  });
});

describe('ScanScreen: thêm vào buổi tập khi chưa có buổi', () => {
  it('FESCAN-15 tạo buổi "Buổi tập hôm nay", thêm bài rồi mở đúng buổi mới', async () => {
    await renderWithScanOk();
    mockedListSessions.mockResolvedValue(EMPTY_PAGE);
    mockedStartSession.mockResolvedValue(SESSION_NEW);
    mockedAddSessionExercise.mockResolvedValue(SE_TRICEPS);

    await fireEvent.press(button(ADD_TRICEPS));

    expect(await screen.findByText('Đã thêm Kéo cáp tay sau vào buổi tập')).toBeTruthy();
    expect(mockedStartSession).toHaveBeenCalledTimes(1);
    expect(mockedStartSession).toHaveBeenCalledWith({ name: 'Buổi tập hôm nay' });
    expect(mockedAddSessionExercise).toHaveBeenCalledWith('ws-new', ADD_BODY(20));

    await fireEvent.press(button(OPEN_SESSION));

    expect(mockedRouter.push).toHaveBeenCalledWith('/workout/session/ws-new');
  });
});

describe('ScanScreen: thêm vào buổi tập bị lỗi hoặc thiếu quyền', () => {
  it('FESCAN-16 (a) buổi vừa kết thúc: hiện lỗi, bấm lại được; lần sau thêm được Face Pull', async () => {
    const queryClient = await renderWithScanOk();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    mockedListSessions.mockResolvedValue(page([SESSION_IP]));
    mockedAddSessionExercise
      .mockRejectedValueOnce(apiError(409, 'session_not_in_progress'))
      .mockResolvedValueOnce(SE);

    await fireEvent.press(button(ADD_FACE_PULL));

    expect(await screen.findByText(SESSION_ENDED)).toBeTruthy();
    expect(button(ADD_FACE_PULL)).not.toBeDisabled();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(INVALIDATE_ARG));
    expect(screen.queryByLabelText(OPEN_SESSION)).toBeNull();

    await fireEvent.press(button(ADD_FACE_PULL));

    // Tên lấy từ bài người dùng bấm, không từ `SE.exercise.name` ("Ép ngực với cáp").
    expect(await screen.findByText('Đã thêm Face Pull vào buổi tập')).toBeTruthy();
    expect(mockedListSessions).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(SESSION_ENDED)).toBeNull();
  });

  it('FESCAN-16 (b) bài tập không còn trong thư viện: hiện thông điệp theo mã lỗi', async () => {
    await renderWithScanOk();
    mockedListSessions.mockResolvedValue(page([SESSION_IP]));
    mockedAddSessionExercise.mockRejectedValue(apiError(404, 'exercise_not_found'));

    await fireEvent.press(button(ADD_FACE_PULL));

    expect(await screen.findByText(EXERCISE_GONE)).toBeTruthy();
    expect(screen.queryByLabelText(OPEN_SESSION)).toBeNull();
  });

  it('FESCAN-16 (c) lỗi mạng khi thêm vào buổi vừa tạo: hiện "Không kết nối được máy chủ" và vẫn invalidate', async () => {
    const queryClient = await renderWithScanOk();
    const invalidate = jest.spyOn(queryClient, 'invalidateQueries');
    mockedListSessions.mockResolvedValue(EMPTY_PAGE);
    mockedStartSession.mockResolvedValue(SESSION_NEW);
    mockedAddSessionExercise.mockRejectedValue(networkError());

    await fireEvent.press(button(ADD_CHEST));

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith(INVALIDATE_ARG));
    expect(screen.queryByLabelText(OPEN_SESSION)).toBeNull();
  });

  it('FESCAN-16 (d) thiếu workout:manage_own: vẫn có gợi ý, không có nút thêm, không gọi services/workout', async () => {
    mockedGetMe.mockResolvedValue(ME_NOWORK);
    await renderWithScanOk();

    expect(screen.getByText('Ép ngực với cáp')).toBeTruthy();
    expect(screen.queryAllByRole('button', { name: /vào buổi tập$/ })).toHaveLength(0);
    expect(mockedListSessions).not.toHaveBeenCalled();
    expect(mockedStartSession).not.toHaveBeenCalled();
    expect(mockedAddSessionExercise).not.toHaveBeenCalled();
  });
});
