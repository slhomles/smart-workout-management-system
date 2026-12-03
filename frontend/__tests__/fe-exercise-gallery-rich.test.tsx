import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import {
  MistakesSection,
  MuscleSection,
  StepsSection,
} from '@/screens/exercise-wiki/DetailSections';
import ExerciseDetailScreen from '@/screens/exercise-wiki/ExerciseDetailScreen';
import { ExerciseMediaGallery } from '@/screens/exercise-wiki/ExerciseMediaGallery';
import {
  ExerciseSpecBadges,
  type SpecBadgeSource,
} from '@/screens/exercise-wiki/ExerciseSpecBadges';
import {
  buildExerciseGallery,
  formatActivationPct,
  formatAiMode,
  formatCategory,
  formatForceType,
  formatLaterality,
  formatMechanic,
  formatMetValue,
} from '@/screens/exercise-wiki/media-gallery';
import { pickHeroMedia } from '@/screens/exercise-wiki/wiki-utils';
import { getMe } from '@/services/auth';
import { getExercise, getMedia, listAlternatives } from '@/services/exercise-wiki';
import { useSession } from '@/store/session';
import { palettes, radius } from '@/styles/theme';
import type {
  ExerciseDetail,
  ExerciseInstruction,
  ExerciseMedia,
  ExerciseMistake,
  ExerciseMuscle,
  MediaFile,
} from '@/types/exercise-wiki';

import {
  ALT_BARBELL_ROW,
  ALT_SEATED_CABLE_ROW,
  ALTERNATIVES_DUMBBELL_ROW,
  apiError,
  cleanupClients,
  DUMBBELL_ROW_DETAIL,
  flushPromises,
  G,
  G_URL,
  LAT_PULLDOWN_DETAIL,
  LOCAL_T,
  MEDIA_G,
  MEDIA_T,
  mediaById,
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
  useLocalSearchParams: jest.fn(() => ({ slug: 'barbell-back-squat' })),
  Redirect: () => null,
}));
// `Image` giả hiện URL nguồn trong testID để test đọc được ảnh nào được tải (như fe-exercise-wiki-detail.test.tsx).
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

const ID_THUMB = '00000000-0000-4000-8000-000000000001';
const ID_IMG_0 = '00000000-0000-4000-8000-000000000002';
const ID_IMG_1 = '00000000-0000-4000-8000-000000000003';
const ID_GIF_1 = '00000000-0000-4000-8000-000000000004';
const ID_GIF_2 = '00000000-0000-4000-8000-000000000005';
const ID_VIDEO = '00000000-0000-4000-8000-000000000006';
const ID_THUMB_2 = '00000000-0000-4000-8000-000000000007';

function media(
  overrides: Partial<ExerciseMedia> & Pick<ExerciseMedia, 'media_id' | 'media_role'>,
): ExerciseMedia {
  return {
    is_primary: false,
    display_order: 0,
    caption: null,
    mime_type: 'image/jpeg',
    width_px: null,
    height_px: null,
    duration_ms: null,
    ...overrides,
  };
}

describe('buildExerciseGallery (spec fe-exercise-gallery-rich §2.2)', () => {
  it('FEGAL-01 bài đủ 4 media [thumbnail, image-0, image-1, gif] trả 3 slide đúng thứ tự và loại thumbnail', () => {
    const input: ExerciseMedia[] = [
      media({ media_id: ID_THUMB, media_role: 'thumbnail', is_primary: true, display_order: 0 }),
      media({ media_id: ID_IMG_0, media_role: 'image', display_order: 0 }),
      media({ media_id: ID_IMG_1, media_role: 'image', display_order: 1 }),
      media({
        media_id: ID_GIF_1,
        media_role: 'gif',
        is_primary: true,
        display_order: 2,
        mime_type: 'image/gif',
        duration_ms: 3500,
      }),
    ];

    expect(buildExerciseGallery(input)).toEqual([
      { media_id: ID_GIF_1, role: 'gif', label: 'Ảnh động' },
      { media_id: ID_IMG_0, role: 'image', label: 'Người thật 1' },
      { media_id: ID_IMG_1, role: 'image', label: 'Người thật 2' },
    ]);
  });

  it('FEGAL-01 sắp nhiều gif (primary trước) và ảnh ngược display_order, không đổi mảng gốc', () => {
    const input: ExerciseMedia[] = [
      media({ media_id: ID_IMG_1, media_role: 'image', display_order: 2 }),
      media({ media_id: ID_GIF_2, media_role: 'gif', is_primary: false, display_order: 0, mime_type: 'image/gif' }),
      media({ media_id: ID_IMG_0, media_role: 'image', display_order: 1 }),
      media({ media_id: ID_GIF_1, media_role: 'gif', is_primary: true, display_order: 5, mime_type: 'image/gif' }),
    ];
    const originalIds = input.map((item) => item.media_id);

    expect(buildExerciseGallery(input)).toEqual([
      { media_id: ID_GIF_1, role: 'gif', label: 'Ảnh động 1' },
      { media_id: ID_GIF_2, role: 'gif', label: 'Ảnh động 2' },
      { media_id: ID_IMG_0, role: 'image', label: 'Người thật 1' },
      { media_id: ID_IMG_1, role: 'image', label: 'Người thật 2' },
    ]);
    expect(input.map((item) => item.media_id)).toEqual(originalIds);
  });

  it('FEGAL-01 bài chỉ có image và thumbnail thì loại thumbnail, giữ thứ tự ổn định khi display_order bằng nhau', () => {
    const input: ExerciseMedia[] = [
      media({ media_id: ID_THUMB, media_role: 'thumbnail', is_primary: true, display_order: 0 }),
      media({ media_id: ID_IMG_1, media_role: 'image', display_order: 1 }),
      media({ media_id: ID_IMG_0, media_role: 'image', display_order: 1 }),
    ];

    expect(buildExerciseGallery(input)).toEqual([
      { media_id: ID_IMG_1, role: 'image', label: 'Người thật 1' },
      { media_id: ID_IMG_0, role: 'image', label: 'Người thật 2' },
    ]);
  });

  it('FEGAL-02 dùng caption tuỳ chỉnh (trim khoảng trắng) và fallback khi caption chỉ có khoảng trắng', () => {
    const input: ExerciseMedia[] = [
      media({ media_id: ID_GIF_1, media_role: 'gif', is_primary: true, caption: '   ', mime_type: 'image/gif' }),
      media({ media_id: ID_IMG_0, media_role: 'image', display_order: 0, caption: 'Tư thế hạ người' }),
      media({ media_id: ID_IMG_1, media_role: 'image', display_order: 1, caption: '  Đứng thẳng đầu hiệp  ' }),
    ];

    expect(buildExerciseGallery(input)).toEqual([
      { media_id: ID_GIF_1, role: 'gif', label: 'Ảnh động' },
      { media_id: ID_IMG_0, role: 'image', label: 'Tư thế hạ người' },
      { media_id: ID_IMG_1, role: 'image', label: 'Đứng thẳng đầu hiệp' },
    ]);
  });

  it('FEGAL-03 bài chỉ có thumbnail trả 1 slide Ảnh minh hoạ và ưu tiên primary trước', () => {
    const single: ExerciseMedia[] = [
      media({ media_id: ID_THUMB, media_role: 'thumbnail', is_primary: true, display_order: 0 }),
    ];
    expect(buildExerciseGallery(single)).toEqual([
      { media_id: ID_THUMB, role: 'thumbnail', label: 'Ảnh minh hoạ' },
    ]);

    const multiple: ExerciseMedia[] = [
      media({ media_id: ID_THUMB_2, media_role: 'thumbnail', is_primary: false, display_order: 0, caption: '  ' }),
      media({ media_id: ID_THUMB, media_role: 'thumbnail', is_primary: true, display_order: 2, caption: 'Góc nghiêng' }),
    ];
    expect(buildExerciseGallery(multiple)).toEqual([
      { media_id: ID_THUMB, role: 'thumbnail', label: 'Góc nghiêng' },
      { media_id: ID_THUMB_2, role: 'thumbnail', label: 'Ảnh minh hoạ' },
    ]);
  });

  it('FEGAL-04 bài chỉ có video hoặc mảng rỗng trả [], và loại video khi đi cùng gif', () => {
    const videoItem = media({ media_id: ID_VIDEO, media_role: 'video', mime_type: 'video/mp4' });
    const gifItem = media({ media_id: ID_GIF_1, media_role: 'gif', is_primary: true, mime_type: 'image/gif' });

    expect(buildExerciseGallery([])).toEqual([]);
    expect(buildExerciseGallery([videoItem])).toEqual([]);
    expect(buildExerciseGallery([videoItem, gifItem])).toEqual([
      { media_id: ID_GIF_1, role: 'gif', label: 'Ảnh động' },
    ]);
  });
});

describe('hàm định dạng thông số kỹ thuật (spec fe-exercise-gallery-rich §2.4)', () => {
  it('formatCategory ánh xạ đủ enum DB, tên trong spec §2.4 và giữ nguyên giá trị lạ', () => {
    expect(formatCategory('strength')).toBe('Sức mạnh');
    expect(formatCategory('cardio')).toBe('Cardio');
    expect(formatCategory('stretching')).toBe('Giãn cơ');
    expect(formatCategory('plyometric')).toBe('Bật nhảy');
    expect(formatCategory('mobility')).toBe('Linh hoạt');
    expect(formatCategory('flexibility')).toBe('Giãn cơ');
    expect(formatCategory('plyometrics')).toBe('Bật nhảy');
    expect(formatCategory('warmup')).toBe('Khởi động');
    expect(formatCategory('olympic_lifting')).toBe('olympic_lifting');
    expect(formatCategory('')).toBe('');
  });

  it('formatCategory an toàn với các khoá thuộc Object.prototype', () => {
    expect(formatCategory('toString')).toBe('toString');
    expect(formatCategory('constructor')).toBe('constructor');
    expect(formatCategory('__proto__')).toBe('__proto__');
  });

  it('formatMechanic trả nhãn tiếng Việt hoặc null', () => {
    expect(formatMechanic('compound')).toBe('Đa khớp');
    expect(formatMechanic('isolation')).toBe('Cô lập');
    expect(formatMechanic(null)).toBeNull();
  });

  it('formatForceType trả nhãn tiếng Việt hoặc null', () => {
    expect(formatForceType('push')).toBe('Đẩy');
    expect(formatForceType('pull')).toBe('Kéo');
    expect(formatForceType('static')).toBe('Giữ tĩnh');
    expect(formatForceType(null)).toBeNull();
  });

  it('formatLaterality trả Từng bên hoặc Hai bên', () => {
    expect(formatLaterality(true)).toBe('Từng bên');
    expect(formatLaterality(false)).toBe('Hai bên');
  });

  it('formatMetValue luôn có đúng 1 chữ số thập phân kiểu vi-VN hoặc null', () => {
    expect(formatMetValue(null)).toBeNull();
    expect(formatMetValue(5)).toBe('MET 5,0');
    expect(formatMetValue(3.5)).toBe('MET 3,5');
    expect(formatMetValue(8)).toBe('MET 8,0');
    expect(formatMetValue(0)).toBe('MET 0,0');
  });

  it('formatAiMode trả AI · Giữ tĩnh cho isometric và AI · Đếm rep cho reps hoặc undefined', () => {
    expect(formatAiMode('isometric')).toBe('AI · Giữ tĩnh');
    expect(formatAiMode('reps')).toBe('AI · Đếm rep');
    expect(formatAiMode(undefined)).toBe('AI · Đếm rep');
  });

  it('formatActivationPct định dạng phần trăm làm tròn nguyên không lỗi dấu phẩy động', () => {
    expect(formatActivationPct(1)).toBe('100%');
    expect(formatActivationPct(0.6)).toBe('60%');
    expect(formatActivationPct(0.4)).toBe('40%');
    expect(formatActivationPct(0)).toBe('0%');
    expect(formatActivationPct(0.667)).toBe('67%');
  });
});

function specSource(overrides: Partial<SpecBadgeSource> = {}): SpecBadgeSource {
  return {
    slug: 'barbell-back-squat',
    category: 'strength',
    mechanic: 'compound',
    force_type: 'push',
    is_unilateral: false,
    met_value: 5.0,
    supports_ai_tracking: true,
    ...overrides,
  };
}

describe('ExerciseSpecBadges (spec fe-exercise-gallery-rich §2.4)', () => {
  it('FEGAL-09 bài barbell-back-squat hiển thị đủ 6 nhãn thông số đúng thứ tự và chip AI Đếm rep', async () => {
    await render(<ExerciseSpecBadges detail={specSource()} />);

    expect(screen.getByTestId('exercise-spec-badges')).toBeTruthy();
    expect(screen.getByText('Sức mạnh')).toBeTruthy();
    expect(screen.getByText('Đa khớp')).toBeTruthy();
    expect(screen.getByText('Đẩy')).toBeTruthy();
    expect(screen.getByText('Hai bên')).toBeTruthy();
    expect(screen.getByText('MET 5,0')).toBeTruthy();
    expect(screen.getByText('AI · Đếm rep')).toBeTruthy();
    expect(screen.queryByText('AI · Giữ tĩnh')).toBeNull();

    const badges = screen.getAllByTestId(/^spec-badge-/);
    expect(badges).toHaveLength(6);
    expect(badges.map((node) => node.props.testID)).toEqual([
      'spec-badge-category',
      'spec-badge-mechanic',
      'spec-badge-force',
      'spec-badge-laterality',
      'spec-badge-met',
      'spec-badge-ai',
    ]);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('FEGAL-10 bài dumbbell-row hiển thị Từng bên và ẩn gọn các mục null không in null hay undefined', async () => {
    await render(
      <ExerciseSpecBadges
        detail={specSource({
          slug: 'dumbbell-row',
          is_unilateral: true,
          mechanic: null,
          force_type: null,
          met_value: null,
        })}
      />,
    );

    expect(screen.getByText('Từng bên')).toBeTruthy();
    expect(screen.getByText('Sức mạnh')).toBeTruthy();
    expect(screen.getByText('AI · Đếm rep')).toBeTruthy();
    expect(screen.queryByText(/null|undefined/i)).toBeNull();
    expect(screen.queryByText(/^MET/)).toBeNull();
    expect(screen.queryByText('Đa khớp')).toBeNull();
    expect(screen.queryByText('Cô lập')).toBeNull();
    expect(screen.queryByText('Đẩy')).toBeNull();
    expect(screen.queryByText('Kéo')).toBeNull();

    const badges = screen.getAllByTestId(/^spec-badge-/);
    expect(badges.map((node) => node.props.testID)).toEqual([
      'spec-badge-category',
      'spec-badge-laterality',
      'spec-badge-ai',
    ]);
  });

  it('FEGAL-11 bài plank có mode isometric hiển thị nhãn AI Giữ tĩnh', async () => {
    await render(
      <ExerciseSpecBadges
        detail={specSource({
          slug: 'plank',
          force_type: 'static',
          mechanic: 'isolation',
          supports_ai_tracking: true,
        })}
      />,
    );

    expect(screen.getByText('AI · Giữ tĩnh')).toBeTruthy();
    expect(screen.queryByText('AI · Đếm rep')).toBeNull();
    expect(screen.getByText('Cô lập')).toBeTruthy();
    expect(screen.getByText('Giữ tĩnh')).toBeTruthy();
  });

  it('ẩn chip AI khi supports_ai_tracking là true nhưng slug không có luật tư thế', async () => {
    await render(
      <ExerciseSpecBadges
        detail={specSource({
          slug: 'jumping-jack',
          supports_ai_tracking: true,
        })}
      />,
    );

    expect(screen.queryByTestId('spec-badge-ai')).toBeNull();
    expect(screen.queryByText(/^AI/)).toBeNull();
    expect(screen.getAllByTestId(/^spec-badge-/)).toHaveLength(5);
  });

  it('ẩn chip AI khi supports_ai_tracking là false dù slug có luật tư thế', async () => {
    await render(
      <ExerciseSpecBadges
        detail={specSource({
          slug: 'barbell-back-squat',
          supports_ai_tracking: false,
        })}
      />,
    );

    expect(screen.queryByTestId('spec-badge-ai')).toBeNull();
    expect(screen.queryByText(/^AI/)).toBeNull();
    expect(screen.getAllByTestId(/^spec-badge-/)).toHaveLength(5);
  });

  it('hiển thị đúng category stretching và fallback an toàn cho category ngoài bảng', async () => {
    const { rerender } = await render(
      <ExerciseSpecBadges detail={specSource({ category: 'stretching', supports_ai_tracking: false })} />,
    );
    expect(screen.getByText('Giãn cơ')).toBeTruthy();

    await rerender(
      <ExerciseSpecBadges
        detail={specSource({
          category: 'olympic_lifting' as SpecBadgeSource['category'],
          supports_ai_tracking: false,
        })}
      />,
    );
    expect(screen.getByText('olympic_lifting')).toBeTruthy();
  });
});

const URL_IMG_0 = 'https://s3.test/catalog/exercises/dumbbell-row/image-0.jpg?X-Amz-Signature=fake';
const URL_IMG_1 = 'https://s3.test/catalog/exercises/dumbbell-row/image-1.jpg?X-Amz-Signature=fake';

const MEDIA_IMG_0: MediaFile = {
  ...MEDIA_G,
  id: ID_IMG_0,
  mime_type: 'image/jpeg',
  duration_ms: null,
  url: URL_IMG_0,
};

const MEDIA_IMG_1: MediaFile = {
  ...MEDIA_G,
  id: ID_IMG_1,
  mime_type: 'image/jpeg',
  duration_ms: null,
  url: URL_IMG_1,
};

async function galleryMedia(mediaId: string): Promise<MediaFile> {
  if (mediaId === G) return MEDIA_G;
  if (mediaId === T) return MEDIA_T;
  if (mediaId === ID_IMG_0) return MEDIA_IMG_0;
  if (mediaId === ID_IMG_1) return MEDIA_IMG_1;
  throw apiError(404, 'not_found');
}

const THUMB_MEDIA = media({ media_id: T, media_role: 'thumbnail', is_primary: true, display_order: 0 });
const GIF_MEDIA = media({
  media_id: G,
  media_role: 'gif',
  is_primary: true,
  display_order: 1,
  mime_type: 'image/gif',
  duration_ms: 4310,
});
const IMG_0_MEDIA = media({ media_id: ID_IMG_0, media_role: 'image', display_order: 2 });
const IMG_1_MEDIA = media({ media_id: ID_IMG_1, media_role: 'image', display_order: 3 });

const FOUR_MEDIA: ExerciseMedia[] = [THUMB_MEDIA, GIF_MEDIA, IMG_0_MEDIA, IMG_1_MEDIA];

describe('ExerciseMediaGallery (spec fe-exercise-gallery-rich §2.3)', () => {
  beforeEach(() => {
    mockedGetMedia.mockReset();
    mockedGetMedia.mockImplementation(galleryMedia);
  });

  afterEach(cleanupClients);

  it('FEGAL-05 mở bài có 4 media chỉ tải lười GIF đầu, hiện chỉ báo 1 / 3, đủ 3 tab và nút trước/sau', async () => {
    await renderWithClient(<ExerciseMediaGallery media={FOUR_MEDIA} />);

    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    await flushPromises();

    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith(G);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(T);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(ID_IMG_0);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(ID_IMG_1);

    expect(screen.getByText('1 / 3')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ảnh động' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Người thật 1' })).not.toBeSelected();
    expect(screen.getByRole('button', { name: 'Người thật 2' })).not.toBeSelected();
    expect(screen.getByRole('button', { name: 'Ảnh trước' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ảnh sau' })).toBeTruthy();
  });

  it('FEGAL-06 bấm tab Người thật 1 rồi Người thật 2 tải đúng ảnh và cập nhật chỉ báo 2 / 3, 3 / 3', async () => {
    await renderWithClient(<ExerciseMediaGallery media={FOUR_MEDIA} />);
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 1' }));
    expect(await screen.findByTestId('image:' + URL_IMG_0)).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();
    expect(screen.queryByTestId('image:' + G_URL)).toBeNull();
    expect(screen.getByRole('button', { name: 'Người thật 1' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Ảnh động' })).not.toBeSelected();

    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 2' }));
    expect(await screen.findByTestId('image:' + URL_IMG_1)).toBeTruthy();
    expect(screen.getByText('3 / 3')).toBeTruthy();
    expect(screen.queryByTestId('image:' + URL_IMG_0)).toBeNull();
    expect(screen.getByRole('button', { name: 'Người thật 2' })).toBeSelected();

    expect(mockedGetMedia.mock.calls.map(([id]) => id)).toEqual([G, ID_IMG_0, ID_IMG_1]);
  });

  it('FEGAL-07 bấm Ảnh sau quay vòng 1 → 2 → 3 → 1, bấm Ảnh trước 1 → 3 và tái dùng cache', async () => {
    await renderWithClient(<ExerciseMediaGallery media={FOUR_MEDIA} />);
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh sau' }));
    expect(await screen.findByTestId('image:' + URL_IMG_0)).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh sau' }));
    expect(await screen.findByTestId('image:' + URL_IMG_1)).toBeTruthy();
    expect(screen.getByText('3 / 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh sau' }));
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh trước' }));
    expect(await screen.findByTestId('image:' + URL_IMG_1)).toBeTruthy();
    expect(screen.getByText('3 / 3')).toBeTruthy();

    await flushPromises();
    expect(mockedGetMedia.mock.calls.filter(([id]) => id === G)).toHaveLength(1);
    expect(mockedGetMedia.mock.calls.map(([id]) => id)).toEqual([G, ID_IMG_0, ID_IMG_1]);
  });

  it('FEGAL-08 bài chỉ có 1 slide (thumbnail + gif) ẩn nút trước/sau, thanh tab và chỉ báo', async () => {
    const singleSlideMedia: ExerciseMedia[] = [THUMB_MEDIA, GIF_MEDIA];
    await renderWithClient(<ExerciseMediaGallery media={singleSlideMedia} />);

    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    await flushPromises();

    expect(screen.getAllByTestId('media-thumb')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Ảnh trước' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ảnh sau' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ảnh động' })).toBeNull();
    expect(screen.queryByTestId('gallery-tabs')).toBeNull();
    expect(screen.queryByText(/\d+ \/ \d+/)).toBeNull();

    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith(G);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(T);
  });

  it('mảng media rỗng không gọi getMedia, hiện Chưa có ảnh và ẩn toàn bộ điều khiển', async () => {
    await renderWithClient(<ExerciseMediaGallery media={[]} />);
    await flushPromises();

    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Chưa có ảnh')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Ảnh trước' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ảnh sau' })).toBeNull();
    expect(screen.queryByTestId('gallery-tabs')).toBeNull();
    expect(screen.queryByText(/\d+ \/ \d+/)).toBeNull();
  });

  it('ảnh người thật lỗi 404 hiện Chưa có ảnh không hiện nút Thử lại và vẫn chuyển về slide trước được', async () => {
    mockedGetMedia.mockImplementation(async (mediaId) => {
      if (mediaId === ID_IMG_0) throw apiError(404, 'not_found');
      return galleryMedia(mediaId);
    });

    await renderWithClient(<ExerciseMediaGallery media={FOUR_MEDIA} />);
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 1' }));
    await waitFor(() => expect(mockedGetMedia).toHaveBeenCalledWith(ID_IMG_0));
    expect(await screen.findByLabelText('Chưa có ảnh')).toBeTruthy();
    expect(screen.queryByText(/Thử lại/)).toBeNull();
    expect(screen.getByText('2 / 3')).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Ảnh trước' }));
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();
  });

  it('bài chỉ có thumbnail gọi getMedia(thumbnail), hiện ảnh local và ẩn điều khiển', async () => {
    await renderWithClient(<ExerciseMediaGallery media={[THUMB_MEDIA]} />);

    expect(await screen.findByTestId('image:' + LOCAL_T)).toBeTruthy();
    await flushPromises();

    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith(T);
    expect(screen.queryByRole('button', { name: 'Ảnh trước' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ảnh sau' })).toBeNull();
    expect(screen.queryByTestId('gallery-tabs')).toBeNull();
  });

  it('kẹp lại chỉ số slide về 0 khi danh sách media rút ngắn hơn chỉ số đang xem', async () => {
    const client = await renderWithClient(<ExerciseMediaGallery media={FOUR_MEDIA} />);
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();

    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 2' }));
    expect(await screen.findByTestId('image:' + URL_IMG_1)).toBeTruthy();
    expect(screen.getByText('3 / 3')).toBeTruthy();

    await screen.rerender(
      <QueryClientProvider client={client}>
        <ExerciseMediaGallery media={[THUMB_MEDIA, GIF_MEDIA]} />
      </QueryClientProvider>,
    );
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    expect(screen.queryByTestId('gallery-tabs')).toBeNull();
  });
});

function muscle(
  overrides: Partial<ExerciseMuscle> & Pick<ExerciseMuscle, 'muscle_group_id' | 'code' | 'name' | 'role' | 'activation_ratio'>,
): ExerciseMuscle {
  return {
    name_en: null,
    ...overrides,
  };
}

function mistakeItem(
  overrides: Partial<ExerciseMistake> & Pick<ExerciseMistake, 'id' | 'code' | 'title'>,
): ExerciseMistake {
  return {
    description: null,
    correction_cue: null,
    at_risk_joint: null,
    is_ai_detectable: false,
    display_order: overrides.id,
    ...overrides,
  };
}

describe('DetailSections: thanh kích hoạt cơ và thẻ bước/lỗi (spec fe-exercise-gallery-rich §2.1)', () => {
  it('FEGAL-12 MuscleSection giữ nguyên dòng Cơ chính/Cơ phụ và hiện nhãn phần trăm kèm thanh kích hoạt trực quan', async () => {
    const muscles: ExerciseMuscle[] = [
      muscle({ muscle_group_id: 16, code: 'lats', name: 'Lưng xô', role: 'primary', activation_ratio: 1.0 }),
      muscle({ muscle_group_id: 17, code: 'upper_back', name: 'Lưng giữa', role: 'secondary', activation_ratio: 0.6 }),
    ];

    await render(<MuscleSection muscles={muscles} />);

    expect(screen.getByRole('header', { name: 'Nhóm cơ' })).toBeTruthy();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.getByText('Cơ phụ: Lưng giữa')).toBeTruthy();
    expect(screen.queryByText(/Cơ ổn định/)).toBeNull();

    expect(screen.getByText('Lưng xô')).toBeTruthy();
    expect(screen.getByText('Lưng giữa')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByText('60%')).toBeTruthy();

    const bars = screen.getAllByRole('progressbar');
    expect(bars).toHaveLength(2);

    const primaryBar = screen.getByTestId('muscle-activation-bar-16');
    const secondaryBar = screen.getByTestId('muscle-activation-bar-17');
    expect(primaryBar.props.accessibilityRole).toBe('progressbar');
    expect(primaryBar.props.accessibilityLabel).toBe('Lưng xô');
    expect(primaryBar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });
    expect(secondaryBar.props.accessibilityRole).toBe('progressbar');
    expect(secondaryBar.props.accessibilityLabel).toBe('Lưng giữa');
    expect(secondaryBar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 60 });

    const primaryFillStyle = StyleSheet.flatten(screen.getByTestId('muscle-activation-fill-16').props.style);
    const secondaryFillStyle = StyleSheet.flatten(screen.getByTestId('muscle-activation-fill-17').props.style);
    expect(primaryFillStyle.width).toBe('100%');
    expect(secondaryFillStyle.width).toBe('60%');
    expect(primaryFillStyle.backgroundColor).toBe(palettes.dark.primary);
    expect(secondaryFillStyle.backgroundColor).toBe(palettes.dark.textMuted);
    expect(primaryFillStyle.backgroundColor).not.toBe(secondaryFillStyle.backgroundColor);
  });

  it('MuscleSection với mảng muscles rỗng không render thanh kích hoạt hay dòng vai trò nào', async () => {
    await render(<MuscleSection muscles={[]} />);

    expect(screen.getByRole('header', { name: 'Nhóm cơ' })).toBeTruthy();
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0);
    expect(screen.queryByTestId(/^muscle-activation-bar-/)).toBeNull();
    expect(screen.queryByText(/Cơ chính|Cơ phụ|Cơ ổn định/)).toBeNull();
  });

  it('MuscleSection kẹp chiều rộng thanh kích hoạt về 100% và 0% khi activation_ratio vượt biên', async () => {
    const muscles: ExerciseMuscle[] = [
      muscle({ muscle_group_id: 21, code: 'quads', name: 'Đùi trước', role: 'primary', activation_ratio: 1.4 }),
      muscle({ muscle_group_id: 22, code: 'core', name: 'Cơ lõi', role: 'stabilizer', activation_ratio: -0.25 }),
    ];

    await render(<MuscleSection muscles={muscles} />);

    expect(screen.getByText('Cơ chính: Đùi trước')).toBeTruthy();
    expect(screen.getByText('Cơ ổn định: Cơ lõi')).toBeTruthy();

    const overBar = screen.getByTestId('muscle-activation-bar-21');
    const underBar = screen.getByTestId('muscle-activation-bar-22');
    expect(overBar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });
    expect(underBar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 0 });

    expect(StyleSheet.flatten(screen.getByTestId('muscle-activation-fill-21').props.style).width).toBe('100%');
    expect(StyleSheet.flatten(screen.getByTestId('muscle-activation-fill-22').props.style).width).toBe('0%');
  });

  it('StepsSection giữ nguyên định dạng số thứ tự bước và bọc mỗi bước trong thẻ viền mảnh', async () => {
    const instructions: ExerciseInstruction[] = [
      { step_no: 1, content: 'Đứng rộng bằng vai, siết bụng.' },
      { step_no: 2, content: 'Hạ hông xuống song song sàn.' },
    ];

    await render(<StepsSection instructions={instructions} />);

    expect(screen.getByRole('header', { name: 'Các bước thực hiện' })).toBeTruthy();
    const shownSteps = screen.getAllByText(/^\d\. /).map((node) => node.props.children);
    expect(shownSteps).toEqual(['1. Đứng rộng bằng vai, siết bụng.', '2. Hạ hông xuống song song sàn.']);

    const firstCard = screen.getByTestId('step-card-1');
    const secondCard = screen.getByTestId('step-card-2');
    expect(within(firstCard).getByText('1. Đứng rộng bằng vai, siết bụng.')).toBeTruthy();
    expect(within(secondCard).getByText('2. Hạ hông xuống song song sàn.')).toBeTruthy();

    const cardStyle = StyleSheet.flatten(firstCard.props.style);
    expect(cardStyle.backgroundColor).toBe(palettes.dark.surfaceElevated);
    expect(cardStyle.borderColor).toBe(palettes.dark.border);
    expect(cardStyle.borderWidth).toBe(StyleSheet.hairlineWidth);
    expect(cardStyle.borderRadius).toBe(radius.card);
  });

  it('MistakesSection bọc mỗi lỗi trong thẻ viền mảnh và ẩn hoàn toàn khi danh sách lỗi rỗng', async () => {
    const mistakes: ExerciseMistake[] = [
      mistakeItem({
        id: 1,
        code: 'ROUNDED_BACK',
        title: 'Cong lưng',
        description: 'Lưng cong khi nâng.',
        correction_cue: 'Ưỡn ngực, giữ lưng thẳng.',
      }),
    ];

    const { rerender } = await render(<MistakesSection mistakes={mistakes} />);

    expect(screen.getByRole('header', { name: 'Lỗi thường gặp' })).toBeTruthy();
    const card = screen.getByTestId('mistake-card-1');
    expect(within(card).getByText('Cong lưng')).toBeTruthy();
    expect(within(card).getByText('Lưng cong khi nâng.')).toBeTruthy();
    expect(within(card).getByText('Cách sửa: Ưỡn ngực, giữ lưng thẳng.')).toBeTruthy();

    const cardStyle = StyleSheet.flatten(card.props.style);
    expect(cardStyle.backgroundColor).toBe(palettes.dark.surfaceElevated);
    expect(cardStyle.borderColor).toBe(palettes.dark.border);
    expect(cardStyle.borderWidth).toBe(StyleSheet.hairlineWidth);
    expect(cardStyle.borderRadius).toBe(radius.card);

    await rerender(<MistakesSection mistakes={[]} />);
    expect(screen.queryByRole('header', { name: 'Lỗi thường gặp' })).toBeNull();
    expect(screen.queryByTestId('mistake-card-1')).toBeNull();
  });
});

const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const ID_BENCH_GIF = '00000000-0000-4000-8000-000000000011';
const ID_BENCH_IMG = '00000000-0000-4000-8000-000000000012';
const URL_BENCH_GIF = 'https://s3.test/catalog/exercises/bench-press/demo.gif?X-Amz-Signature=fake';
const URL_BENCH_IMG = 'https://s3.test/catalog/exercises/bench-press/image-0.jpg?X-Amz-Signature=fake';

const MEDIA_BENCH_GIF: MediaFile = {
  ...MEDIA_G,
  id: ID_BENCH_GIF,
  url: URL_BENCH_GIF,
};

const MEDIA_BENCH_IMG: MediaFile = {
  ...MEDIA_IMG_0,
  id: ID_BENCH_IMG,
  url: URL_BENCH_IMG,
};

async function detailMedia(mediaId: string): Promise<MediaFile> {
  if (mediaId === ID_BENCH_GIF) return MEDIA_BENCH_GIF;
  if (mediaId === ID_BENCH_IMG) return MEDIA_BENCH_IMG;
  return galleryMedia(mediaId);
}

const BARBELL_SQUAT_DETAIL: ExerciseDetail = {
  id: 1,
  slug: 'barbell-back-squat',
  name: 'Squat gánh tạ sau',
  name_en: 'Barbell Back Squat',
  description: 'Đặt thanh tạ trên vai sau, hạ hông sâu rồi đạp đứng lên.',
  category: 'strength',
  mechanic: 'compound',
  force_type: 'push',
  is_unilateral: false,
  met_value: 5.0,
  supports_ai_tracking: true,
  difficulty: { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  muscles: [
    muscle({ muscle_group_id: 31, code: 'quads', name: 'Đùi trước', role: 'primary', activation_ratio: 1.0 }),
    muscle({ muscle_group_id: 32, code: 'glutes', name: 'Mông', role: 'secondary', activation_ratio: 0.6 }),
  ],
  equipment: [{ equipment_id: 1, code: 'barbell', name: 'Tạ đòn', name_en: null, is_optional: false }],
  instructions: [
    { step_no: 1, content: 'Đứng rộng bằng vai, siết chặt cơ lõi trước khi hạ người.' },
    { step_no: 2, content: 'Hạ hông xuống song song sàn rồi đạp mạnh gót chân đứng lên.' },
  ],
  mistakes: [
    mistakeItem({
      id: 11,
      code: 'KNEE_VALGUS',
      title: 'Gối chụm vào trong',
      description: 'Đầu gối đổ vào trong khi đẩy tạ lên.',
      correction_cue: 'Mở gối theo hướng mũi chân.',
    }),
  ],
  media: [THUMB_MEDIA, IMG_0_MEDIA, IMG_1_MEDIA, GIF_MEDIA],
};

const BENCH_PRESS_DETAIL: ExerciseDetail = {
  ...BARBELL_SQUAT_DETAIL,
  id: 2,
  slug: 'bench-press',
  name: 'Đẩy ngực tạ đòn',
  name_en: 'Barbell Bench Press',
  media: [
    media({ media_id: ID_BENCH_GIF, media_role: 'gif', is_primary: true, display_order: 0, mime_type: 'image/gif' }),
    media({ media_id: ID_BENCH_IMG, media_role: 'image', display_order: 1 }),
  ],
};

async function renderDetailScreen() {
  return renderWithClient(
    <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
      <ExerciseDetailScreen />
    </SafeAreaProvider>,
  );
}

describe('ExerciseDetailScreen: tích hợp đầy đủ và tương thích ngược (spec fe-exercise-gallery-rich §2.1, §3)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    for (const mock of [mockedGetMe, mockedGetExercise, mockedListAlternatives, mockedGetMedia]) mock.mockReset();
    useSession.setState({ status: 'signedIn', user: WIKI_SESSION_USER });
    mockedParams.mockReturnValue({ slug: 'barbell-back-squat' });
    mockedGetMe.mockResolvedValue(WIKI_ME);
    mockedGetExercise.mockResolvedValue(BARBELL_SQUAT_DETAIL);
    mockedListAlternatives.mockResolvedValue(page([ALT_BARBELL_ROW, ALT_SEATED_CABLE_ROW]));
    mockedGetMedia.mockImplementation(detailMedia);
  });

  afterEach(cleanupClients);

  it('FEGAL-13 hiển thị đồng thời gallery (chuyển ảnh người thật), thông số kỹ thuật, thanh kích hoạt cơ, bước và lỗi sai', async () => {
    await renderDetailScreen();

    expect(await screen.findByText('Squat gánh tạ sau')).toBeTruthy();
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    await flushPromises();

    // Gallery ban đầu chỉ gọi getMedia(G), không gọi thumbnail/image-0/image-1.
    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith(G);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(T);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(ID_IMG_0);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(ID_IMG_1);
    expect(screen.getByText('1 / 3')).toBeTruthy();

    // Chuyển sang ảnh người thật 1.
    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 1' }));
    expect(await screen.findByTestId('image:' + URL_IMG_0)).toBeTruthy();
    expect(mockedGetMedia).toHaveBeenCalledWith(ID_IMG_0);
    expect(screen.getByText('2 / 3')).toBeTruthy();

    // Khối thông số kỹ thuật ExerciseSpecBadges.
    const specContainer = screen.getByTestId('exercise-spec-badges');
    for (const label of ['Sức mạnh', 'Đa khớp', 'Đẩy', 'Hai bên', 'MET 5,0', 'AI · Đếm rep']) {
      expect(within(specContainer).getByText(label)).toBeTruthy();
    }

    // Nút "Tập với AI" điều hướng đúng slug.
    await fireEvent.press(screen.getByRole('button', { name: 'Tập với AI' }));
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/ai-trainer/barbell-back-squat');

    // MuscleSection giữ dòng cũ + nhãn % + thanh progressbar.
    expect(screen.getByText('Cơ chính: Đùi trước')).toBeTruthy();
    expect(screen.getByText('Cơ phụ: Mông')).toBeTruthy();
    expect(screen.getByText('100%')).toBeTruthy();
    expect(screen.getByText('60%')).toBeTruthy();
    expect(screen.getAllByRole('progressbar')).toHaveLength(2);

    // Các bước thực hiện và lỗi sai trong thẻ viền mảnh.
    expect(within(screen.getByTestId('step-card-1')).getByText('1. Đứng rộng bằng vai, siết chặt cơ lõi trước khi hạ người.')).toBeTruthy();
    expect(within(screen.getByTestId('step-card-2')).getByText('2. Hạ hông xuống song song sàn rồi đạp mạnh gót chân đứng lên.')).toBeTruthy();
    const mistakeCard = screen.getByTestId('mistake-card-11');
    expect(within(mistakeCard).getByText('Gối chụm vào trong')).toBeTruthy();
    expect(within(mistakeCard).getByText('Cách sửa: Mở gối theo hướng mũi chân.')).toBeTruthy();
  });

  it('đổi sang bài khác tự reset gallery về slide 1 và tải ảnh đầu của bài mới (spec §6)', async () => {
    const client = await renderDetailScreen();
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    expect(screen.getByText('1 / 3')).toBeTruthy();

    // Chuyển bài A sang slide 2 ('2 / 3').
    await fireEvent.press(screen.getByRole('button', { name: 'Người thật 1' }));
    expect(await screen.findByTestId('image:' + URL_IMG_0)).toBeTruthy();
    expect(screen.getByText('2 / 3')).toBeTruthy();

    // Đổi sang bài B (id & slug khác, có 2 slide) → phải reset về '1 / 2' thay vì giữ index 1 ('2 / 2').
    mockedParams.mockReturnValue({ slug: 'bench-press' });
    mockedGetExercise.mockResolvedValue(BENCH_PRESS_DETAIL);
    await screen.rerender(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
          <ExerciseDetailScreen />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Đẩy ngực tạ đòn')).toBeTruthy();
    expect(await screen.findByTestId('image:' + URL_BENCH_GIF)).toBeTruthy();
    expect(screen.getByText('1 / 2')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ảnh động' })).toBeSelected();
    expect(mockedGetMedia).toHaveBeenCalledWith(ID_BENCH_GIF);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(ID_BENCH_IMG);
  });

  it('FEGAL-14 giữ tương thích ngược pickHeroMedia và hợp đồng ExerciseDetailScreen với fixture cũ', async () => {
    // 1. pickHeroMedia giữ hành vi chọn GIF trước thumbnail, fallback về thumbnail và trả null khi rỗng.
    expect(pickHeroMedia([THUMB_MEDIA, GIF_MEDIA])).toEqual(GIF_MEDIA);
    expect(pickHeroMedia([THUMB_MEDIA])).toEqual(THUMB_MEDIA);
    expect(pickHeroMedia([])).toBeNull();

    // 2. Fixture DUMBBELL_ROW_DETAIL ([thumbnail, gif]): tải mỗi GIF, ẩn điều khiển gallery, giữ nguyên hợp đồng cũ.
    mockedParams.mockReturnValue({ slug: 'dumbbell-row' });
    mockedGetExercise.mockResolvedValue(DUMBBELL_ROW_DETAIL);
    mockedListAlternatives.mockResolvedValue(ALTERNATIVES_DUMBBELL_ROW);
    mockedGetMedia.mockImplementation(mediaById);

    const client = await renderDetailScreen();
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeTruthy();
    expect(await screen.findByTestId('image:' + G_URL)).toBeTruthy();
    await flushPromises();

    expect(mockedGetMedia).toHaveBeenCalledTimes(1);
    expect(mockedGetMedia).toHaveBeenCalledWith(G);
    expect(mockedGetMedia).not.toHaveBeenCalledWith(T);
    expect(screen.queryByTestId('gallery-tabs')).toBeNull();
    expect(screen.queryByLabelText('Ảnh sau')).toBeNull();
    expect(screen.queryByLabelText('Ảnh trước')).toBeNull();
    expect(screen.getByText('Cơ chính: Lưng xô')).toBeTruthy();
    expect(screen.getAllByText(/^\d\. /)).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Tập với AI' })).toBeTruthy();
    expect(screen.getAllByLabelText('Quay lại')).toHaveLength(1);

    // 3. Fixture LAT_PULLDOWN_DETAIL (media rỗng, supports_ai_tracking false): không gọi getMedia, hiện "Chưa có ảnh".
    mockedGetMedia.mockClear();
    mockedParams.mockReturnValue({ slug: 'lat-pulldown' });
    mockedGetExercise.mockResolvedValue(LAT_PULLDOWN_DETAIL);
    mockedListAlternatives.mockResolvedValue(page([ALT_BARBELL_ROW, ALT_SEATED_CABLE_ROW]));

    await screen.rerender(
      <QueryClientProvider client={client}>
        <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>
          <ExerciseDetailScreen />
        </SafeAreaProvider>
      </QueryClientProvider>,
    );

    expect(await screen.findByText('Kéo xô máy')).toBeTruthy();
    await flushPromises();
    expect(mockedGetMedia).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Chưa có ảnh')).toBeTruthy();
    expect(screen.queryByText('Tập với AI')).toBeNull();
    expect(screen.getAllByText('Máy kéo xô')).toHaveLength(2);
  });
});
