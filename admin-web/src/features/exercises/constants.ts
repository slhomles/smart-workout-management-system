/** Hằng số, danh mục độ khó tĩnh và nhãn tiếng Việt cho feature exercises. */
import type {
  ContentStatus,
  DifficultySchema,
  ExerciseCategory,
  ExerciseEditorTabKey,
  ExerciseUploadMediaRole,
  ForceType,
  JointType,
  MechanicType,
  MediaRole,
  MuscleRole,
} from './types';

export const EXERCISE_LIST_LIMIT = 20;
export const EQUIPMENT_PAGE_LIMIT = 100;
export const MAX_EQUIPMENT_PAGES = 50;
export const MAX_MEDIA_SIZE_BYTES = 10 * 1024 * 1024;
export const SLUG_MAX_LENGTH = 120;

export const ALLOWED_MEDIA_MIME_TYPES: Readonly<Record<ExerciseUploadMediaRole, readonly string[]>> =
  {
    thumbnail: ['image/jpeg', 'image/png', 'image/webp'],
    image: ['image/jpeg', 'image/png', 'image/webp'],
    gif: ['image/gif'],
  };

export const ALLOWED_MEDIA_EXTENSIONS: Readonly<Record<ExerciseUploadMediaRole, readonly string[]>> =
  {
    thumbnail: ['.jpg', '.jpeg', '.png', '.webp'],
    image: ['.jpg', '.jpeg', '.png', '.webp'],
    gif: ['.gif'],
  };

/** Master data độ khó cố định khớp database/postgresql/seeds/02_reference.sql. */
export const DIFFICULTY_LEVELS: readonly DifficultySchema[] = [
  { id: 1, code: 'beginner', name: 'Cơ bản', rank: 1 },
  { id: 2, code: 'intermediate', name: 'Trung cấp', rank: 2 },
  { id: 3, code: 'advanced', name: 'Nâng cao', rank: 3 },
];

export const EXERCISE_EDITOR_TABS = {
  GENERAL: 'general',
  MUSCLES: 'muscles',
  EQUIPMENT: 'equipment',
  INSTRUCTIONS: 'instructions',
  MISTAKES: 'mistakes',
  ALTERNATIVES: 'alternatives',
  MEDIA: 'media',
} as const satisfies Record<string, ExerciseEditorTabKey>;

export const EXERCISE_EDITOR_TAB_LABELS: Readonly<Record<ExerciseEditorTabKey, string>> = {
  general: 'Thông tin chung',
  muscles: 'Nhóm cơ',
  equipment: 'Thiết bị',
  instructions: 'Hướng dẫn',
  mistakes: 'Lỗi thường gặp',
  alternatives: 'Bài thay thế',
  media: 'Media',
};

export const CONTENT_STATUS_LABELS: Readonly<Record<ContentStatus, string>> = {
  published: 'Đã xuất bản',
  draft: 'Nháp',
  archived: 'Lưu trữ',
};

export const CONTENT_STATUS_OPTIONS: ReadonlyArray<{ value: ContentStatus; label: string }> = [
  { value: 'published', label: CONTENT_STATUS_LABELS.published },
  { value: 'draft', label: CONTENT_STATUS_LABELS.draft },
  { value: 'archived', label: CONTENT_STATUS_LABELS.archived },
];

export const EXERCISE_CATEGORY_LABELS: Readonly<Record<ExerciseCategory, string>> = {
  strength: 'Sức mạnh',
  cardio: 'Tim mạch',
  stretching: 'Giãn cơ',
  plyometric: 'Bật nhảy',
  mobility: 'Linh hoạt',
};

export const MECHANIC_TYPE_LABELS: Readonly<Record<MechanicType, string>> = {
  compound: 'Đa khớp',
  isolation: 'Đơn khớp',
};

export const FORCE_TYPE_LABELS: Readonly<Record<ForceType, string>> = {
  push: 'Đẩy',
  pull: 'Kéo',
  static: 'Tĩnh',
};

export const MUSCLE_ROLE_LABELS: Readonly<Record<MuscleRole, string>> = {
  primary: 'Chính',
  secondary: 'Phụ',
  stabilizer: 'Ổn định',
};

export const JOINT_TYPE_LABELS: Readonly<Record<JointType, string>> = {
  neck: 'Cổ',
  shoulder: 'Vai',
  elbow: 'Khuỷu tay',
  wrist: 'Cổ tay',
  spine: 'Cột sống',
  hip: 'Hông',
  knee: 'Đầu gối',
  ankle: 'Cổ chân',
};

export const MEDIA_ROLE_LABELS: Readonly<Record<MediaRole, string>> = {
  thumbnail: 'Ảnh đại diện',
  gif: 'Ảnh động GIF',
  video: 'Video',
  image: 'Ảnh minh hoạ',
};
