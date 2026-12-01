/** Gốc ứng dụng quản trị: dayjs vi, QueryClientProvider, ThemeModeProvider (bọc ConfigProvider vi_VN) và RouterProvider. File core. */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router';
import { createAppRouter } from '@/app/router';
import { ThemeModeProvider } from '@/app/ThemeModeProvider';
import { setSessionExpiredHandler } from '@/services/api/client';

dayjs.locale('vi');

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: false,
    },
  },
});

export function App() {
  const [router] = useState(() => createAppRouter());

  useEffect(() => {
    setSessionExpiredHandler(() => {
      queryClient.clear();
      void router.navigate('/login', { replace: true });
    });

    return () => {
      setSessionExpiredHandler(() => undefined);
    };
  }, [router]);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeModeProvider>
        <RouterProvider router={router} />
      </ThemeModeProvider>
    </QueryClientProvider>
  );
}

export default App;
