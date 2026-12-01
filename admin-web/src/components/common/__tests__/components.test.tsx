import { DeleteOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { THEME_MODE_STORAGE_KEY, useThemeMode } from '@/app/ThemeModeProvider';
import {
  ConfirmButton,
  DataTable,
  ErrorState,
  PageHeader,
  StatusTag,
  useCursorPagination,
} from '@/components/common';
import { api } from '@/services/api/client';
import { apiError, apiUrl, renderWithProviders, server } from '@/test';
import type { Page } from '@/types/api';

type SampleRow = {
  id: string;
  name: string;
};

const SAMPLE_COLUMNS: ColumnsType<SampleRow> = [
  { title: 'Mã', dataIndex: 'id', key: 'id' },
  { title: 'Tên', dataIndex: 'name', key: 'name' },
];

const PAGE_1_RESPONSE: Page<SampleRow> = {
  data: [
    { id: 'item-1', name: 'Bản ghi 1' },
    { id: 'item-2', name: 'Bản ghi 2' },
  ],
  pagination: { next_cursor: 'cur-2', has_more: true },
};

const PAGE_2_RESPONSE: Page<SampleRow> = {
  data: [{ id: 'item-3', name: 'Bản ghi 3' }],
  pagination: { next_cursor: null, has_more: false },
};

function createDeferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function CursorTableHarness() {
  const { cursor, hasPrev, goNext, goPrev } = useCursorPagination();
  const query = useQuery({
    queryKey: ['test-items', cursor],
    queryFn: async () => {
      const response = await api.get<Page<SampleRow>>('/test-items', {
        params: cursor ? { cursor } : undefined,
      });
      return response.data;
    },
  });

  return (
    <div>
      <output data-testid="current-cursor">{cursor ?? 'null'}</output>
      <DataTable<SampleRow>
        rowKey="id"
        columns={SAMPLE_COLUMNS}
        data={query.data?.data}
        loading={query.isLoading || query.isFetching}
        error={query.error}
        onRetry={() => {
          void query.refetch();
        }}
        hasPrev={hasPrev}
        hasNext={query.data?.pagination.has_more ?? false}
        onPrev={goPrev}
        onNext={() => {
          goNext(query.data?.pagination.next_cursor ?? null);
        }}
      />
    </div>
  );
}

describe('DataTable & useCursorPagination', () => {
  it('ADMC-14 hiển thị đủ 4 trạng thái (loading, lỗi mạng, rỗng, phân trang cursor)', async () => {
    // (a) loading={true}: giữ nguyên khung bảng, nút phân trang bị disabled
    const loadingView = renderWithProviders(
      <DataTable<SampleRow>
        rowKey="id"
        columns={SAMPLE_COLUMNS}
        data={[]}
        loading
        hasPrev
        hasNext
        onPrev={vi.fn()}
        onNext={vi.fn()}
      />,
    );

    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Mã' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tên' })).toBeInTheDocument();
    expect(loadingView.container.querySelector('.ant-spin-spinning')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Trang trước' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Trang sau' })).toBeDisabled();
    loadingView.unmount();

    // (b) error mạng + onRetry: hiện ErrorState, không hiện bảng
    server.use(
      http.get(apiUrl('/network-fail'), () => {
        return HttpResponse.error();
      }),
    );
    let networkError: unknown;
    try {
      await api.get('/network-fail');
    } catch (err) {
      networkError = err;
    }

    const onRetry = vi.fn();
    const errorView = renderWithProviders(
      <DataTable<SampleRow>
        rowKey="id"
        columns={SAMPLE_COLUMNS}
        data={[]}
        error={networkError}
        onRetry={onRetry}
      />,
    );

    expect(screen.queryByRole('table')).toBeNull();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Không kết nối được máy chủ');
    await errorView.user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    errorView.unmount();

    // (c) data=[] + emptyText + emptyAction
    const onCreate = vi.fn();
    const emptyView = renderWithProviders(
      <DataTable<SampleRow>
        rowKey="id"
        columns={SAMPLE_COLUMNS}
        data={[]}
        emptyText="Chưa có bản ghi"
        emptyAction={<Button onClick={onCreate}>Thêm bản ghi</Button>}
      />,
    );

    expect(screen.getByText('Chưa có bản ghi')).toBeInTheDocument();
    await emptyView.user.click(screen.getByRole('button', { name: 'Thêm bản ghi' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    emptyView.unmount();

    // (d) dữ liệu trang 1 -> Trang sau -> trang 2 -> Trang trước (qua MSW)
    const requestedCursors: (string | null)[] = [];
    server.use(
      http.get(apiUrl('/test-items'), ({ request }) => {
        const url = new URL(request.url);
        const cursor = url.searchParams.get('cursor');
        requestedCursors.push(cursor);
        if (cursor === 'cur-2') {
          return HttpResponse.json(PAGE_2_RESPONSE);
        }
        return HttpResponse.json(PAGE_1_RESPONSE);
      }),
    );

    const pagedView = renderWithProviders(<CursorTableHarness />);

    expect(await screen.findByText('Bản ghi 1')).toBeInTheDocument();
    expect(screen.getByText('Bản ghi 2')).toBeInTheDocument();
    expect(screen.getByTestId('current-cursor')).toHaveTextContent('null');
    expect(screen.queryByText(/tổng/i)).toBeNull();
    expect(pagedView.container.querySelector('.ant-pagination')).toBeNull();

    const prevButton = screen.getByRole('button', { name: 'Trang trước' });
    const nextButton = screen.getByRole('button', { name: 'Trang sau' });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await pagedView.user.click(nextButton);

    expect(await screen.findByText('Bản ghi 3')).toBeInTheDocument();
    expect(screen.queryByText('Bản ghi 1')).toBeNull();
    expect(screen.getByTestId('current-cursor')).toHaveTextContent('cur-2');
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    await pagedView.user.click(prevButton);

    expect(await screen.findByText('Bản ghi 1')).toBeInTheDocument();
    expect(screen.getByTestId('current-cursor')).toHaveTextContent('null');
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();
    expect(requestedCursors).toEqual([null, 'cur-2', null]);
  });

  it('ADMC-14 useCursorPagination quản lý chồng cursor, biên và reset đúng', () => {
    const { result } = renderHook(() => useCursorPagination());

    expect(result.current.cursor).toBeNull();
    expect(result.current.hasPrev).toBe(false);

    // Ở trang 1: goPrev và goNext(null) không đổi trạng thái
    act(() => {
      result.current.goPrev();
      result.current.goNext(null);
    });
    expect(result.current.cursor).toBeNull();
    expect(result.current.hasPrev).toBe(false);

    act(() => {
      result.current.goNext('cur-2');
    });
    expect(result.current.cursor).toBe('cur-2');
    expect(result.current.hasPrev).toBe(true);

    act(() => {
      result.current.goNext('cur-3');
    });
    expect(result.current.cursor).toBe('cur-3');
    expect(result.current.hasPrev).toBe(true);

    act(() => {
      result.current.goPrev();
    });
    expect(result.current.cursor).toBe('cur-2');
    expect(result.current.hasPrev).toBe(true);

    act(() => {
      result.current.reset();
    });
    expect(result.current.cursor).toBeNull();
    expect(result.current.hasPrev).toBe(false);
  });
});

describe('ConfirmButton', () => {
  it('ADMC-15 mở hộp xác nhận danger, đóng bằng Huỷ/Esc không gọi onConfirm, xác nhận có loading rồi đóng', async () => {
    const deferred = createDeferred<void>();
    const onConfirm = vi.fn(() => deferred.promise);

    const { user } = renderWithProviders(
      <ConfirmButton
        label="Khoá tài khoản"
        title="Khoá tài khoản demo@smartworkout.local?"
        description="Người này sẽ bị đăng xuất khỏi mọi thiết bị."
        onConfirm={onConfirm}
      />,
    );

    const triggerButton = screen.getByRole('button', { name: 'Khoá tài khoản' });

    // (a) Mở modal -> kiểm tra nội dung, kiểu danger, focus -> bấm Huỷ
    await user.click(triggerButton);
    expect(onConfirm).toHaveBeenCalledTimes(0);

    const dialogA = await screen.findByRole('dialog');
    expect(dialogA).toHaveTextContent('Khoá tài khoản demo@smartworkout.local?');
    expect(dialogA).toHaveTextContent('Người này sẽ bị đăng xuất khỏi mọi thiết bị.');

    const confirmBtnA = within(dialogA).getByRole('button', { name: 'Khoá tài khoản' });
    expect(confirmBtnA).toHaveClass('ant-btn-dangerous');

    await waitFor(() => {
      expect(dialogA.contains(document.activeElement)).toBe(true);
    });

    await user.click(within(dialogA).getByRole('button', { name: 'Huỷ' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(onConfirm).toHaveBeenCalledTimes(0);

    // (b) Mở lại modal -> nhấn phím Escape
    await user.click(triggerButton);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(onConfirm).toHaveBeenCalledTimes(0);

    // (c) Mở lại modal -> bấm xác nhận -> loading/disabled trong lúc chờ -> đóng sau resolve
    await user.click(triggerButton);
    const dialogC = await screen.findByRole('dialog');
    const confirmBtnC = within(dialogC).getByRole('button', { name: 'Khoá tài khoản' });

    await user.click(confirmBtnC);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    await waitFor(() => {
      expect(confirmBtnC).toHaveClass('ant-btn-loading');
      expect(confirmBtnC).toBeDisabled();
    });

    await act(async () => {
      deferred.resolve();
      await deferred.promise;
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('ADMC-15 nút chỉ có icon hỗ trợ aria-label tiếng Việt', async () => {
    const onConfirm = vi.fn();
    const { user } = renderWithProviders(
      <ConfirmButton
        icon={<DeleteOutlined />}
        aria-label="Xoá bài tập"
        title="Xoá bài tập này?"
        description="Thao tác không thể hoàn tác."
        onConfirm={onConfirm}
      />,
    );

    const iconTrigger = screen.getByRole('button', { name: 'Xoá bài tập' });
    await user.click(iconTrigger);
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});

describe('PageHeader, StatusTag & ErrorState', () => {
  it('ADMC-16 PageHeader, StatusTag và ErrorState hiển thị đúng nội dung, nhãn tiếng Việt và retry', async () => {
    // (a) PageHeader có title, breadcrumbs và nút extra
    const headerView = renderWithProviders(
      <PageHeader
        title="Quản lý người dùng"
        breadcrumbs={[{ title: 'Trang chủ', path: '/' }, { title: 'Người dùng' }]}
        extra={<Button type="primary">Thêm người dùng</Button>}
      />,
    );

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Quản lý người dùng');
    expect(headings[0]).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('link', { name: 'Trang chủ' })).toHaveAttribute('href', '/');
    expect(screen.getByText('Người dùng')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thêm người dùng' })).toBeInTheDocument();
    headerView.unmount();

    // (b) StatusTag với 10 trạng thái chuẩn + trạng thái phụ/lạ
    const expectedStatuses: [string, string][] = [
      ['active', 'Hoạt động'],
      ['locked', 'Đã khoá'],
      ['disabled', 'Vô hiệu hoá'],
      ['draft', 'Nháp'],
      ['published', 'Đã xuất bản'],
      ['archived', 'Lưu trữ'],
      ['queued', 'Đang chờ'],
      ['processing', 'Đang xử lý'],
      ['completed', 'Hoàn thành'],
      ['failed', 'Thất bại'],
    ];

    const statusView = renderWithProviders(
      <div>
        {expectedStatuses.map(([status]) => (
          <StatusTag key={status} status={status} />
        ))}
        <StatusTag status="pending_verification" />
        <StatusTag status="cancelled" />
        <StatusTag status="unknown_code" />
      </div>,
    );

    for (const [, label] of expectedStatuses) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getByText('Chờ xác thực')).toBeInTheDocument();
    expect(screen.getByText('Đã huỷ')).toBeInTheDocument();
    expect(screen.getByText('unknown_code')).toBeInTheDocument();

    const activeTag = screen.getByText('Hoạt động').closest('.ant-tag');
    const lockedTag = screen.getByText('Đã khoá').closest('.ant-tag');
    const failedTag = screen.getByText('Thất bại').closest('.ant-tag');
    const processingTag = screen.getByText('Đang xử lý').closest('.ant-tag');
    expect(activeTag).toHaveClass('ant-tag-success');
    expect(lockedTag).toHaveClass('ant-tag-warning');
    expect(failedTag).toHaveClass('ant-tag-error');
    expect(processingTag).toHaveClass('ant-tag-processing');
    expect(activeTag?.className).not.toBe(failedTag?.className);
    statusView.unmount();

    // (c) ErrorState với lỗi API thật qua MSW và nút Thử lại
    server.use(
      http.get(apiUrl('/conflict-check'), () => {
        return HttpResponse.json(
          apiError('conflict', 'Không thể gỡ quản trị viên cuối cùng'),
          { status: 409 },
        );
      }),
    );
    let apiErr: unknown;
    try {
      await api.get('/conflict-check');
    } catch (err) {
      apiErr = err;
    }

    const onRetry = vi.fn();
    const errorView = renderWithProviders(<ErrorState error={apiErr} onRetry={onRetry} />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Không thể gỡ quản trị viên cuối cùng');
    await errorView.user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    errorView.unmount();

    // Không có onRetry -> không hiện nút Thử lại
    renderWithProviders(<ErrorState message="Lỗi tuỳ chỉnh" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Lỗi tuỳ chỉnh');
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

function ThemeModeProbe() {
  const { mode, toggleMode, setMode } = useThemeMode();
  return (
    <div>
      <output data-testid="theme-mode">{mode}</output>
      <Button onClick={toggleMode}>Đổi chế độ</Button>
      <Button onClick={() => setMode('light')}>Chế độ sáng</Button>
    </div>
  );
}

describe('ThemeModeProvider', () => {
  it('mặc định light, đổi sáng/tối và lưu localStorage', async () => {
    const { user } = renderWithProviders(<ThemeModeProbe />);

    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    await user.click(screen.getByRole('button', { name: 'Đổi chế độ' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('dark');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Chế độ sáng' }));
    expect(screen.getByTestId('theme-mode')).toHaveTextContent('light');
    expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBe('light');
  });
});
