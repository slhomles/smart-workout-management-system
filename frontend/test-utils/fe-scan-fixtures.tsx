/**
 * Dữ liệu giả và helper dùng chung cho test của `fe-equipment-scanner` (spec fe-equipment-scanner §5
 * "Quy ước chung", "Dữ liệu giả"; seed `01_rbac.sql`, `02_reference.sql`, `03_exercises.sql`). ID danh mục là
 * IDENTITY nên số dưới đây là giá trị giả cố định; UUID buổi tập là chuỗi tuỳ ý trong test.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test (jest.config.js là file core).
 * File test màn PHẢI tự gọi `jest.mock('@/services/auth')`, `jest.mock('@/services/equipment-scanner')`,
 * `jest.mock('@/services/workout')`, mock `expo-router`, `expo-image-picker`, `expo-image`.
 * Mọi giá trị theo persona seed, không phải người dùng thật.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react-native';
import type { AxiosError } from 'axios';
import type { ReactElement } from 'react';

import type { ApiErrorDetail } from '@/services/api/errors';
import type { Me } from '@/types/auth';
import type { EquipmentScan, PickedAsset, ScanUploadFile } from '@/types/equipment-scanner';
import type { Page } from '@/types/page';
import type { SessionExercise, WorkoutSession, WorkoutSessionSummary } from '@/types/workout';

import { apiError as dashboardApiError, page } from './fe-dashboard-fixtures';

export { deferred, networkError } from './fe-dashboard-fixtures';

// --- Lỗi API (Claude_api_respone.md §3) ---
/**
 * `AxiosError` có `response.data.error { code, message, details, request_id }`. Không truyền `message` thì server
 * trả thông điệp khác thông điệp màn hiện, để chứng minh màn rẽ nhánh theo `code`.
 */
export function apiError(status: number, code: string, message?: string, details: ApiErrorDetail[] = []): AxiosError {
  return dashboardApiError(status, code, details, message);
}

// --- /auth/me ---
export const ME_DEMO: Me = {
  id: '5eed0000-0000-4000-8000-000000000003',
  email: 'demo@smartworkout.local',
  status: 'active',
  email_verified_at: '2026-01-05T08:00:00Z',
  display_name: 'An',
  full_name: 'Nguyễn Văn An',
  avatar_media_id: null,
  locale: 'vi-VN',
  timezone: 'Asia/Ho_Chi_Minh',
  unit_system: 'metric',
  roles: ['user'],
  permissions: [
    'exercise:read',
    'equipment:read',
    'muscle_group:read',
    'plan_template:read',
    'workout:manage_own',
    'body_metric:manage_own',
    'ai:use',
  ],
};

function meWithout(permission: string): Me {
  return { ...ME_DEMO, permissions: ME_DEMO.permissions.filter((item) => item !== permission) };
}

export const ME_NOAI: Me = meWithout('ai:use');
export const ME_NOWORK: Me = meWithout('workout:manage_own');

/** Dùng cho `useSession.setState({ status: 'signedIn', user: SESSION_USER })`. */
export const SESSION_USER = {
  id: ME_DEMO.id,
  email: ME_DEMO.email,
  display_name: ME_DEMO.display_name,
  roles: ME_DEMO.roles,
};

// --- Ảnh chọn từ máy ---
/** `width`, `height` có trong `ImagePickerAsset` thật; hàm thuần chỉ đọc 4 field của `PickedAsset`. */
export const ASSET_JPG: PickedAsset & { width: number; height: number } = {
  uri: 'file:///cache/scan.jpg',
  mimeType: 'image/jpeg',
  fileName: 'scan.jpg',
  fileSize: 2000000,
  width: 1200,
  height: 1600,
};

export const FILE_JPG: ScanUploadFile = { uri: 'file:///cache/scan.jpg', name: 'scan.jpg', type: 'image/jpeg' };

// --- /ai/equipment-scans ---
export const SCAN_OK: EquipmentScan = {
  id: '0b7f3c2e-5d1a-4c3b-9e8f-1a2b3c4d5e6f',
  model_name: 'yolov8_cls_gym',
  model_version: '1.0.0',
  latency_ms: 180,
  scanned_at: '2026-11-29T03:20:41Z',
  predicted_equipment_id: 15,
  predicted_equipment_code: 'cable_crossover',
  predicted_equipment_name: 'Máy kéo cáp đôi',
  confidence: 0.9234,
  is_confident: true,
  feedback: null,
  corrected_equipment_id: null,
  resolved_equipment_id: 15,
  predictions: [
    { equipment_id: 15, equipment_code: 'cable_crossover', equipment_name: 'Máy kéo cáp đôi', confidence: 0.9234 },
    { equipment_id: 14, equipment_code: 'lat_pulldown_machine', equipment_name: 'Máy kéo xô', confidence: 0.0512 },
    { equipment_id: 16, equipment_code: 'seated_row_machine', equipment_name: 'Máy kéo cáp ngồi', confidence: 0.0154 },
  ],
  suggested_exercises: [
    { exercise_id: 12, slug: 'cable-chest-fly', exercise_name: 'Ép ngực với cáp', difficulty_rank: 1 },
    { exercise_id: 5, slug: 'face-pull', exercise_name: 'Face Pull', difficulty_rank: 1 },
    { exercise_id: 20, slug: 'cable-triceps-pushdown', exercise_name: 'Kéo cáp tay sau', difficulty_rank: 1 },
  ],
};

export const SCAN_LOW: EquipmentScan = {
  ...SCAN_OK,
  confidence: 0.55,
  is_confident: false,
  predictions: [
    { equipment_id: 15, equipment_code: 'cable_crossover', equipment_name: 'Máy kéo cáp đôi', confidence: 0.55 },
    { equipment_id: 14, equipment_code: 'lat_pulldown_machine', equipment_name: 'Máy kéo xô', confidence: 0.3 },
  ],
  suggested_exercises: [],
};

export const SCAN_NONE: EquipmentScan = {
  ...SCAN_OK,
  predicted_equipment_id: null,
  predicted_equipment_code: null,
  predicted_equipment_name: null,
  confidence: null,
  resolved_equipment_id: null,
  is_confident: false,
  predictions: [],
  suggested_exercises: [],
};

export const SCAN_NOSUG: EquipmentScan = { ...SCAN_OK, suggested_exercises: [] };

// --- /workout-sessions ---
export const SESSION_IP: WorkoutSessionSummary = {
  id: 'ws-1',
  name: 'Đẩy ngực tối thứ Ba',
  status: 'in_progress',
  started_at: '2026-11-29T02:00:00Z',
  ended_at: null,
  duration_minutes: null,
  exercise_count: 0,
  completed_set_count: 0,
  total_reps: 0,
  total_volume_kg: 0,
  est_calories_kcal: null,
};

export const SESSION_NEW: WorkoutSession = {
  ...SESSION_IP,
  id: 'ws-new',
  name: 'Buổi tập hôm nay',
  session_rpe: null,
  notes: null,
  exercises: [],
};

export const SE: SessionExercise = {
  id: 'se-1',
  exercise: { id: 12, slug: 'cable-chest-fly', name: 'Ép ngực với cáp', supports_ai_tracking: false },
  order_no: 1,
  added_via: 'equipment_scan',
  notes: null,
  sets: [],
};

export const EMPTY_PAGE: Page<never> = page<never>([]);

// --- Render ---
const queryClients: QueryClient[] = [];

type RenderResult = Awaited<ReturnType<typeof render>>;
export type ScanRender = RenderResult & { queryClient: QueryClient };

/**
 * Bọc `QueryClientProvider` với `retry: false` cho cả query lẫn mutation (spec §5). Trả kèm `queryClient`
 * để spy `invalidateQueries`.
 */
export async function renderWithClient(ui: ReactElement): Promise<ScanRender> {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClients.push(queryClient);
  const result = await render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
  return { ...result, queryClient };
}

/** Gỡ màn rồi xoá cache: nếu không, timer `gcTime` của React Query giữ tiến trình jest không thoát. */
export async function cleanupClients(): Promise<void> {
  await cleanup();
  for (const client of queryClients.splice(0)) client.clear();
}
