// Thiết lập chung cho Vitest (admin-web-standards.md §7). File core.
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import axios from 'axios';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { clearSession } from '@/services/api/session';
import { server } from './server';

// Tăng thời gian chờ mặc định cho findBy*/waitFor để tránh flaky khi máy tải cao.
configure({ asyncUtilTimeout: 10000 });

// jsdom 28 dùng dispatcher undici riêng cho XMLHttpRequest (bỏ qua interceptor XHR/http của MSW);
// ép Axios dùng adapter fetch trong test để mọi lời gọi (kể cả axios trần) đi qua MSW FetchInterceptor.
axios.defaults.adapter = 'fetch';

// Ant Design đọc matchMedia (Grid, responsive); jsdom không có sẵn.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  }),
});

// Ant Design (Table, Layout, Tooltip) dùng ResizeObserver; jsdom không có sẵn.
class ResizeObserverStub implements ResizeObserver {
  observe(): void {
    // Không làm gì trong môi trường jsdom.
  }
  unobserve(): void {
    // Không làm gì trong môi trường jsdom.
  }
  disconnect(): void {
    // Không làm gì trong môi trường jsdom.
  }
}

if (typeof window.ResizeObserver === 'undefined') {
  Object.defineProperty(window, 'ResizeObserver', {
    writable: true,
    value: ResizeObserverStub,
  });
}

beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' });
});

afterEach(() => {
  server.resetHandlers();
  clearSession();
  sessionStorage.clear();
  localStorage.clear();
  cleanup();
});

afterAll(() => {
  server.close();
});
