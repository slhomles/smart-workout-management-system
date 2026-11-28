import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import ExerciseDetailScreen from '@/screens/exercise-wiki/ExerciseDetailScreen';
import { getMe } from '@/services/auth';
import { getExercise, getMedia, listAlternatives } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import type { ExerciseDetail } from '@/types/exercise-wiki';
import {
  ALT_BARBELL_ROW,
  ALT_SEATED_CABLE_ROW,
  ALTERNATIVES_DUMBBELL_ROW,
  apiError,
  cleanupClients,
  DUMBBELL_ROW_DETAIL,
  flushPromises,
  G,
  LAT_PULLDOWN_DETAIL,
  LOCAL_T,
  mediaById,
  MEDIA_T,
  networkError,
  neverResolves,
  page,
  renderWithClient,
  T,
  WIKI_ME,
  WIKI_SESSION_USER,
} from '../test-utils/exercise-wiki-fixtures';

jest.mock('@/services/auth');
jest.mock('@/services/exercise-wiki');
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({ slug: 'dumbbell-row' })),
  Redirect: () => null,
}));
// `Image` giả hiện URL nguồn trong testID để test đọc được ảnh nào được tải (spec §5 "Quy ước chung").
// Dùng `createElement` vì factory của `jest.mock` không được tham chiếu biến ngoài (kể cả `_jsx`).
jest.mock('expo-image', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    Image: ({ source }: { source: { uri: string } }) => createElement(View, { testID: 'image:' + source.uri }),
  };
});

// Lần render đầu của suite nạp lười module React Native; khi cổng chạy cả suite song song với --coverage,
// test đầu có thể vượt timeout 5s mặc định. jest.config.js là file core nên nâng timeout tại đây.
jest.setTimeout(20_000);

const mockedGetMe = jest.mocked(getMe);
const mockedGetExercise = jest.mocked(getExercise);
const mockedListAlternatives = jest.mocked(listAlternatives);
const mockedGetMedia = jest.mocked(getMedia);
const mockedParams = jest.mocked(useLocalSearchParams);

// Chuỗi kỳ vọng chép nguyên từ spec fe-exercise-wiki §2.4, §5 (không dùng lại hằng của code để bắt lỗi chính tả).
const NETWORK_MESSAGE = 'Không kết nối được máy chủ';
const PERMISSION_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';
const NOT_FOUND_TITLE = 'Không tìm thấy bài tập';
const NOT_FOUND_HINT = 'Bài tập không tồn tại hoặc đã bị gỡ';
const G_IMAGE_ID = 'image:https://s3.test/catalog/exercises/dumbbell-row/demo.gif?X-Amz-Signature=fake';
const DETAIL_SECTIONS = ['Nhóm cơ', 'Thiết bị', 'Các bước thực hiện', 'Lỗi thường gặp', 'Bài tập thay thế'];
const STEPS = [
  '1. Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ.',
  '2. Kéo tạ về phía hông, khuỷu tay sát thân, siết bả vai.',
  '3. Hạ tạ chậm đến khi tay duỗi, giữ lưng không xoay.',
];
const MISTAKE_TEXTS = [
  'Xoay thân khi kéo',
  'Xoay vai/hông để kéo tạ nặng.',
  'Cách sửa: Giữ vai song song sàn, giảm tạ.',
  'Cong lưng',
  'Cách sửa: Ưỡn ngực, giữ lưng thẳng.',
];

const THUMBNAIL_ONLY_DETAIL: ExerciseDetail = {
  ...DUMBBELL_ROW_DETAIL,
  media: DUMBBELL_ROW_DETAIL.media.filter((item) => item.media_id === T),
};

function setRouteSlug(slug: string) {
  mockedParams.mockReturnValue({ slug });
}

/** Chi tiết lat-pulldown; bài thay thế không gồm chính nó để "Kéo xô máy" chỉ là tên bài đang xem. */
function showLatPulldown() {
  setRouteSlug('lat-pulldown');
  mockedGetExercise.mockResolvedValue(LAT_PULLDOWN_DETAIL);
  mockedListAlternatives.mockResolvedValue(page([ALT_BARBELL_ROW, ALT_SEATED_CABLE_ROW]));
}

// `DetailSheet` đọc `useSafeAreaInsets`; trong app, expo-router đã bọc `SafeAreaProvider` ở gốc.
const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderDetail() {
  return renderWithClient(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ExerciseDetailScreen />
    </SafeAreaProvider>,
  );
}

async function pressBack() {
  await fireEvent.press(screen.getByLabelText('Quay lại'));
  expect(router.back).toHaveBeenCalledTimes(1);
}

beforeEach(() => {
  jest.clearAllMocks();
  for (const mock of [mockedGetMe, mockedGetExercise, mockedListAlternatives, mockedGetMedia]) mock.mockReset();
  useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
  setRouteSlug('dumbbell-row');
  mockedGetMe.mockResolvedValue(WIKI_ME);
  mockedGetExercise.mockResolvedValue(DUMBBELL_ROW_DETAIL);
  mockedListAlternatives.mockResolvedValue(ALTERNATIVES_DUMBBELL_ROW);
  mockedGetMedia.mockImplementation(mediaById);
});

afterEach(cleanupClients);

describe('ExerciseDetailScreen: nội dung kỹ thuật', () => {
  it('FEWIKI-12 hiện tên, cấp độ, mô tả, nhóm cơ, thiết bị, các bước và lỗi thường gặp theo thứ tự server', async () => {
    await renderDetail();

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(mockedGetExercise).toHaveBeenCalledWith('dumbbell-row');
    expect(screen.getByText('One-Arm Dumbbell Row')).toBeTruthy();
    expect(screen.getByText('Cơ bản')).toBeTruthy();
    // Bài thay thế (ListItem) cũng có tia sét "Độ khó 1/3", nên khẳng định trong phần giới thiệu của bài.
    expect(within(screen.getByTestId('exercise-intro')).getByLabelText('Độ khó 1/3')).toBeTruthy();
    expect(screen.getByText('Kéo tạ đơn về hông, tay và gối tựa ghế.')).toBeTruthy();

    for (const title of DETAIL_SECTIONS) expect(screen.getByRole('header', { name: title })).toBeTruthy();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.getByText('Cơ phụ: Lưng giữa, Vai sau, Tay trước')).toBeTruthy();
    expect(screen.queryByText(/Cơ ổn định/)).toBeNull();
    expect(screen.getByText('Tạ đơn, Ghế phẳng')).toBeTruthy();

    const shownSteps = screen.getAllByText(/^\d\. /).map((node) => node.props.children);
    expect(shownSteps).toEqual(STEPS);
    for (const text of MISTAKE_TEXTS) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText('Lưng cong khi cúi người.')).toBeTruthy();
  });
});

describe('ExerciseDetailScreen: media chính', () => {
  it('FEWIKI-13 (a) có GIF: chỉ lấy URL của GIF và hiện ảnh đó', async () => {
    await renderDetail();

    await waitFor(() => expect(screen.getByTestId(G_IMAGE_ID)).toBeTruthy());
    expect(mockedGetMedia).toHaveBeenCalledWith(G);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(T);
    expect(screen.queryByLabelText('Chưa có ảnh')).toBeNull();
  });

  it('FEWIKI-13 (b) chỉ có thumbnail: hiện ảnh thumbnail theo URL local', async () => {
    mockedGetExercise.mockResolvedValue(THUMBNAIL_ONLY_DETAIL);
    await renderDetail();

    await waitFor(() => expect(screen.getByTestId('image:' + LOCAL_T)).toBeTruthy());
    expect(mockedGetMedia).toHaveBeenCalledWith(MEDIA_T.id);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(G);
  });

  it('FEWIKI-13 (c) không có media: không gọi getMedia, hiện khối "Chưa có ảnh"', async () => {
    showLatPulldown();
    await renderDetail();

    expect(await screen.findByText('Kéo xô máy')).toBeTruthy();
    expect(mockedGetExercise).toHaveBeenCalledWith('lat-pulldown');
    await flushPromises();
    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Chưa có ảnh')).toBeTruthy();
  });

  it('FEWIKI-13 (d) getMedia(G) lỗi 404: hiện "Chưa có ảnh", không hiện chữ lỗi hay "Thử lại"', async () => {
    mockedGetMedia.mockImplementation(async (mediaId) => {
      if (mediaId === G) throw apiError(404, 'not_found');
      return mediaById(mediaId);
    });
    await renderDetail();

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    await waitFor(() => expect(mockedGetMedia).toHaveBeenCalledWith(G));
    await flushPromises();
    expect(screen.getByLabelText('Chưa có ảnh')).toBeTruthy();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
    expect(screen.queryByText(/Thử lại/)).toBeNull();
    expect(screen.queryByText('Thông điệp server (not_found)')).toBeNull();
  });
});

describe('ExerciseDetailScreen: nút "Tập với AI"', () => {
  it('FEWIKI-14 (a) supports_ai_tracking true: bấm "Tập với AI" mở /ai-trainer/{slug}', async () => {
    await renderDetail();

    const aiButton = await screen.findByRole('button', { name: 'Tập với AI' });
    await fireEvent.press(aiButton);

    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/ai-trainer/dumbbell-row');
  });

  it('FEWIKI-14 (b) supports_ai_tracking false: không có nút "Tập với AI", nội dung vẫn hiện', async () => {
    showLatPulldown();
    await renderDetail();

    expect(await screen.findByText('Kéo xô máy')).toBeTruthy();
    // "Máy kéo xô" là dòng thiết bị và cũng là chip "Thiết bị đang bận" (thiết bị bắt buộc duy nhất).
    expect(screen.getAllByText('Máy kéo xô')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Máy kéo xô' })).toBeTruthy();
    expect(screen.queryByLabelText('Tập với AI')).toBeNull();
    expect(screen.queryByText('Tập với AI')).toBeNull();
  });
});

describe('ExerciseDetailScreen: 4 trạng thái và nút quay lại', () => {
  it('FEWIKI-17 (a) đang tải: hiện "Đang tải...", "Quay lại" gọi router.back()', async () => {
    mockedGetExercise.mockReturnValue(neverResolves<ExerciseDetail>());
    await renderDetail();

    await waitFor(() => expect(mockedGetExercise).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText('Đang tải...')).toBeTruthy();
    await pressBack();
  });

  it('FEWIKI-17 (b) 404 exercise_not_found: trạng thái rỗng, không có "Thử lại"', async () => {
    mockedGetExercise.mockRejectedValue(apiError(404, 'exercise_not_found'));
    await renderDetail();

    expect(await screen.findByText(NOT_FOUND_TITLE)).toBeTruthy();
    expect(screen.getByText(NOT_FOUND_HINT)).toBeTruthy();
    expect(screen.queryByLabelText('Thử lại')).toBeNull();
    expect(screen.queryByText('Thông điệp server (exercise_not_found)')).toBeNull();
    expect(mockedListAlternatives).not.toHaveBeenCalled();
    await pressBack();
  });

  it('FEWIKI-17 (c) lỗi mạng: báo lỗi, "Thử lại" tải lại và hiện chi tiết', async () => {
    mockedGetExercise.mockRejectedValueOnce(networkError()).mockResolvedValueOnce(DUMBBELL_ROW_DETAIL);
    await renderDetail();

    expect(await screen.findByText(NETWORK_MESSAGE)).toBeTruthy();
    await pressBack();

    await fireEvent.press(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(mockedGetExercise).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(NETWORK_MESSAGE)).toBeNull();
  });

  it('FEWIKI-17 (d) 403 permission_denied: hiện thông điệp không có quyền theo mã lỗi', async () => {
    mockedGetExercise.mockRejectedValue(apiError(403, 'permission_denied'));
    await renderDetail();

    expect(await screen.findByText(PERMISSION_MESSAGE)).toBeTruthy();
    expect(screen.queryByText('Thông điệp server (permission_denied)')).toBeNull();
    await pressBack();
  });

  it('FEWIKI-17 (e) có dữ liệu: "Quay lại" trên ảnh gọi router.back()', async () => {
    await renderDetail();

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(screen.getAllByLabelText('Quay lại')).toHaveLength(1);
    await pressBack();
  });
});
