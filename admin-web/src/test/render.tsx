/** Helper render test bọc QueryClientProvider, ThemeModeProvider và Router. File core. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderOptions } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App as AntdApp, ConfigProvider } from 'antd';
import type { ReactElement } from 'react';
import {
  createMemoryRouter,
  MemoryRouter,
  RouterProvider,
  type RouteObject,
} from 'react-router';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import type { ThemeMode } from '@/styles/theme';

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
}

export type RenderWithProvidersOptions = Omit<RenderOptions, 'wrapper'> & {
  route?: string;
  initialEntries?: string[];
  queryClient?: QueryClient;
  initialThemeMode?: ThemeMode;
};

export function renderWithProviders(
  ui: ReactElement,
  options: RenderWithProvidersOptions = {},
) {
  const {
    route = '/',
    initialEntries,
    queryClient = createTestQueryClient(),
    initialThemeMode,
    ...renderOptions
  } = options;
  const entries = initialEntries ?? [route];
  const user = userEvent.setup({ delay: null });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ThemeModeProvider initialMode={initialThemeMode}>
        <ConfigProvider theme={{ token: { motion: false } }}>
          <AntdApp component={false}>
            <MemoryRouter initialEntries={entries}>{ui}</MemoryRouter>
          </AntdApp>
        </ConfigProvider>
      </ThemeModeProvider>
    </QueryClientProvider>,
    renderOptions,
  );

  return { ...view, queryClient, user };
}

export type RenderRouterOptions = Omit<RenderOptions, 'wrapper'> & {
  initialEntries?: string[];
  queryClient?: QueryClient;
  initialThemeMode?: ThemeMode;
};

export function renderRouterWithProviders(
  routes: RouteObject[],
  options: RenderRouterOptions = {},
) {
  const {
    initialEntries = ['/'],
    queryClient = createTestQueryClient(),
    initialThemeMode,
    ...renderOptions
  } = options;
  const router = createMemoryRouter(routes, { initialEntries });
  const user = userEvent.setup({ delay: null });

  const view = render(
    <QueryClientProvider client={queryClient}>
      <ThemeModeProvider initialMode={initialThemeMode}>
        <ConfigProvider theme={{ token: { motion: false } }}>
          <AntdApp component={false}>
            <RouterProvider router={router} />
          </AntdApp>
        </ConfigProvider>
      </ThemeModeProvider>
    </QueryClientProvider>,
    renderOptions,
  );

  return { ...view, queryClient, router, user };
}
