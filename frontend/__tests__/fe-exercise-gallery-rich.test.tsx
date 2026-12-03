import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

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
import { getMedia } from '@/services/exercise-wiki';
import type { ExerciseMedia, MediaFile } from '@/types/exercise-wiki';

import {
  apiError,
  cleanupClients,
  flushPromises,
  G,
  G_URL,
  LOCAL_T,
  MEDIA_G,
  MEDIA_T,
  renderWithClient,
  T,
} from '../test-utils/exercise-wiki-fixtures';

jest.mock('@/services/exercise-wiki');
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

const mockedGetMedia = jest.mocked(getMedia);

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
