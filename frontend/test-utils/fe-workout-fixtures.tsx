/**
 * Dữ liệu giả và helper dùng chung cho test của `fe-workout` (spec fe-workout §5 "Quy ước chung", "Dữ liệu giả";
 * seed `05_plan_templates.sql`, `02_reference.sql`, `03_exercises.sql`). UUID là chuỗi tuỳ ý trong test; ID bài tập
 * là số giả, riêng `26` = `barbell-bench-press` như ví dụ schema.
 * Đặt ngoài `__tests__/` vì `testMatch` coi mọi file trong đó là bộ test (jest.config.js là file core).
 * File test màn PHẢI tự gọi `jest.mock('@/services/auth')`, `jest.mock('@/services/workout')`, mock `expo-router`
 * và `react-native-body-highlighter`. Mọi giá trị theo persona seed, không phải người dùng thật.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render } from '@testing-library/react-native';
import type { AxiosError } from 'axios';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import type { ApiErrorDetail } from '@/services/api/errors';
import { useActiveWorkout } from '@/store/active-workout';
import { useSession } from '@/store/session';
import type { Me } from '@/types/auth';

import { apiError as dashboardApiError } from './fe-dashboard-fixtures';

export { deferred, flushPromises, networkError, neverResolves, page } from './fe-dashboard-fixtures';
export * from './fe-workout-plan-data';
export * from './fe-workout-session-data';

// --- Thời điểm (spec §5) ---
/** Thứ Năm 26/11/2026 09:00 giờ máy. */
export const NOW = new Date(2026, 10, 26, 9, 0);
/** Mốc UTC cố định cho FEWO-23 (không phụ thuộc múi giờ máy). */
export const NOW_Z = new Date('2026-11-26T03:00:00Z');

// Timer thật để React Query và testing-library chạy như thường; chỉ `Date` bị giả.
const REAL_TIMER_APIS = [
  'hrtime',
  'nextTick',
  'performance',
  'queueMicrotask',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'requestIdleCallback',
  'cancelIdleCallback',
  'setImmediate',
  'clearImmediate',
  'setInterval',
  'clearInterval',
  'setTimeout',
  'clearTimeout',
] as const;

/** Đứng yên đồng hồ tại `now` (spec §5: thời điểm NOW). Gọi `jest.useRealTimers()` trong `afterEach`. */
export function fakeDateOnly(now: Date): void {
  jest.useFakeTimers({ doNotFake: [...REAL_TIMER_APIS] });
  jest.setSystemTime(now);
}

// --- /auth/me ---
export const DEMO_ME: Me = {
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
    'report:export_own',
    'ai:use',
  ],
};

export const OTHER_ME: Me = { ...DEMO_ME, unit_system: 'imperial' };

export const EDITOR_ME: Me = {
  ...DEMO_ME,
  id: '5eed0000-0000-4000-8000-000000000002',
  email: 'editor@smartworkout.local',
  display_name: 'Biên tập',
  full_name: null,
  roles: ['content_editor'],
  permissions: ['exercise:read', 'plan_template:read', 'plan_template:manage', 'media:upload'],
};

/** `me` demo bỏ một quyền (FEWO-05 d, FEWO-11 d). */
export function meWithout(permission: string, me: Me = DEMO_ME): Me {
  return { ...me, permissions: me.permissions.filter((item) => item !== permission) };
}

export const SESSION_USER = {
  id: DEMO_ME.id,
  email: DEMO_ME.email,
  display_name: DEMO_ME.display_name,
  roles: DEMO_ME.roles,
};

// --- Lỗi API (Claude_api_respone.md §3) ---
/**
 * Thứ tự tham số theo spec fe-workout §5: `(status, code, message, details)`. Không truyền `message` thì server
 * trả thông điệp khác thông điệp màn hiện, để chứng minh màn rẽ nhánh theo `code`.
 */
export function apiError(status: number, code: string, message?: string, details: ApiErrorDetail[] = []): AxiosError {
  return dashboardApiError(status, code, details, message);
}

// --- Trạng thái store ---
/** Đăng nhập giả và xoá buổi tập trong bộ nhớ trước mỗi test (spec §5). */
export function resetWorkoutState(): void {
  useSession.setState({ status: 'signedIn', user: SESSION_USER });
  useActiveWorkout.getState().reset();
}

// --- Render ---
const queryClients: QueryClient[] = [];

type RenderResult = Awaited<ReturnType<typeof render>>;
export type WorkoutRender = RenderResult & { client: QueryClient };

/**
 * Bọc `QueryClientProvider` với `retry: false` (spec §5). Trả kết quả render kèm `client` để spy
 * `invalidateQueries`; `rerender` bọc lại cùng client để giữ cache như khi màn render lại.
 */
export async function renderWithClient(ui: ReactElement): Promise<WorkoutRender> {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClients.push(client);
  const wrap = (element: ReactElement) => <QueryClientProvider client={client}>{element}</QueryClientProvider>;
  const result = await render(wrap(ui));
  return { ...result, client, rerender: (element: ReactElement) => result.rerender(wrap(element)) };
}

// `DetailSheet` đọc `useSafeAreaInsets`; trong app, expo-router đã bọc `SafeAreaProvider` ở gốc.
const SAFE_AREA_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** Bọc `SafeAreaProvider` cho màn dùng `DetailSheet` (chi tiết giáo án). */
export function withSafeArea(ui: ReactElement): ReactElement {
  return <SafeAreaProvider initialMetrics={SAFE_AREA_METRICS}>{ui}</SafeAreaProvider>;
}

/** Gỡ màn rồi xoá cache: nếu không, timer `gcTime` của React Query giữ tiến trình jest không thoát. */
export async function cleanupClients(): Promise<void> {
  await cleanup();
  for (const client of queryClients.splice(0)) client.clear();
}
