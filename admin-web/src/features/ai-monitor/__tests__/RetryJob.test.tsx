/** Integration tests cho nút Chạy lại job lỗi, xử lý lỗi API và trợ năng (AIM-16..18, AIM-21). */
import { act, screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import { buildAppRoutes } from '@/app/router';
import { ADMIN_ME, apiError, renderRouterWithProviders, server } from '@/test';
import {
  createJobsHandler,
  createJobsPage,
  createRetryHandler,
  JOB_COMPLETED,
  JOB_FAILED,
  JOB_QUEUED,
  setupAuthenticatedSession,
} from './handlers';

const SUCCESS_MESSAGE = 'Đã đưa job vào hàng đợi để chạy lại';
const HEAVY_TEST_TIMEOUT_MS = 120_000;
const SLOW_WAIT = { timeout: 30_000 } as const;

function renderAiMonitorRoute(initialEntry = '/ai-monitor') {
  return renderRouterWithProviders(buildAppRoutes(), {
    initialEntries: [initialEntry],
  });
}

type TestUser = ReturnType<typeof renderAiMonitorRoute>['user'];

async function pauseAutoRefresh(user: TestUser) {
  await user.click(screen.getByRole('button', { name: 'Tạm dừng tự làm mới' }));
  const resumeButton = await screen.findByRole(
    'button',
    { name: 'Tiếp tục tự làm mới' },
    SLOW_WAIT,
  );
  expect(resumeButton).toHaveAttribute('aria-pressed', 'true');
}

function createDeferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type RetryErrorCase = {
  status: number;
  code: string;
  serverMessage?: string;
  expectedMessage: string;
  shouldRefetch: boolean;
};

async function assertRetryErrorCase({
  status,
  code,
  serverMessage = 'Thông điệp khác từ server để kiểm tra rẽ nhánh theo mã lỗi',
  expectedMessage,
  shouldRefetch,
}: RetryErrorCase) {
  setupAuthenticatedSession(ADMIN_ME);
  let getCount = 0;

  server.use(
    createJobsHandler(() => {
      getCount += 1;
      return HttpResponse.json(createJobsPage([JOB_FAILED]));
    }),
    createRetryHandler(() => HttpResponse.json(apiError(code, serverMessage), { status })),
  );

  const { user } = renderAiMonitorRoute('/ai-monitor');
  const retryButton = await screen.findByRole(
    'button',
    { name: 'Chạy lại job 8f0c2a4e' },
    SLOW_WAIT,
  );
  await pauseAutoRefresh(user);
  const getCountBeforeConfirm = getCount;

  await user.click(retryButton);
  const dialog = await screen.findByRole('dialog', undefined, SLOW_WAIT);
  await user.click(within(dialog).getByRole('button', { name: 'Chạy lại' }));

  expect(await screen.findByText(expectedMessage, undefined, SLOW_WAIT)).toBeInTheDocument();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  }, SLOW_WAIT);

  if (shouldRefetch) {
    await waitFor(() => {
      expect(getCount).toBeGreaterThan(getCountBeforeConfirm);
    }, SLOW_WAIT);
  } else {
    expect(getCount).toBe(getCountBeforeConfirm);
  }

  expect(screen.queryByText(SUCCESS_MESSAGE)).toBeNull();
  expect(screen.getByRole('heading', { level: 1, name: 'Giám sát AI' })).toBeInTheDocument();
  expect(screen.getByText('8f0c2a4e…')).toBeInTheDocument();
}

describe('AiMonitorPage — chạy lại job failed và trợ năng (AIM-16..18, AIM-21)', () => {
  it(
    'AIM-16 (a) chỉ hiện đúng 1 nút Chạy lại ở dòng job failed khi admin có quyền ai_job:retry',
    async () => {
      setupAuthenticatedSession(ADMIN_ME);
      server.use(createJobsHandler(createJobsPage([JOB_FAILED, JOB_COMPLETED, JOB_QUEUED])));

      renderAiMonitorRoute('/ai-monitor');

      expect(await screen.findByText('8f0c2a4e…', undefined, SLOW_WAIT)).toBeInTheDocument();
      expect(screen.getByText('1a2b3c4d…')).toBeInTheDocument();
      expect(screen.getByText('c41d7e2a…')).toBeInTheDocument();

      const retryButtons = await screen.findAllByRole(
        'button',
        { name: /Chạy lại job/ },
        SLOW_WAIT,
      );
      expect(retryButtons).toHaveLength(1);
      expect(retryButtons[0]).toHaveAccessibleName('Chạy lại job 8f0c2a4e');
      expect(retryButtons[0]).toHaveClass('ant-btn-dangerous');
      expect(retryButtons[0]).not.toHaveClass('ant-btn-primary');

      const failedRow = screen.getByText('8f0c2a4e…').closest('tr');
      const completedRow = screen.getByText('1a2b3c4d…').closest('tr');
      const queuedRow = screen.getByText('c41d7e2a…').closest('tr');
      expect(failedRow).not.toBeNull();
      expect(completedRow).not.toBeNull();
      expect(queuedRow).not.toBeNull();

      expect(within(failedRow!).getByRole('button', { name: 'Chạy lại job 8f0c2a4e' })).toBe(
        retryButtons[0],
      );
      expect(within(completedRow!).queryByRole('button', { name: /Chạy lại/ })).toBeNull();
      expect(within(queuedRow!).queryByRole('button', { name: /Chạy lại/ })).toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'AIM-16 (b) ẩn mọi nút Chạy lại nhưng vẫn hiện đủ 3 dòng khi thiếu quyền ai_job:retry',
    async () => {
      const adminReadOnly = {
        ...ADMIN_ME,
        permissions: ADMIN_ME.permissions.filter((perm) => perm !== 'ai_job:retry'),
      };
      setupAuthenticatedSession(adminReadOnly);
      server.use(createJobsHandler(createJobsPage([JOB_FAILED, JOB_COMPLETED, JOB_QUEUED])));

      renderAiMonitorRoute('/ai-monitor');

      expect(await screen.findByText('8f0c2a4e…', undefined, SLOW_WAIT)).toBeInTheDocument();
      expect(screen.getByText('1a2b3c4d…')).toBeInTheDocument();
      expect(screen.getByText('c41d7e2a…')).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: /Chạy lại/ })).toBeNull();
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it('AIM-17 mở hộp xác nhận, Huỷ không gọi POST, xác nhận gửi POST rỗng body, loading rồi báo thành công và tải lại bảng', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const deferred = createDeferred();
    let getCount = 0;
    let currentJobs = [JOB_FAILED];
    const retryCalls: Array<{ jobId: string; body: string }> = [];

    server.use(
      createJobsHandler(() => {
        getCount += 1;
        return HttpResponse.json(createJobsPage(currentJobs));
      }),
      createRetryHandler(async ({ params, request }) => {
        const body = await request.text();
        retryCalls.push({ jobId: String(params.jobId), body });
        await deferred.promise;
        const retriedJob = {
          ...JOB_FAILED,
          status: 'queued' as const,
          started_at: null,
          finished_at: null,
          error_message: null,
        };
        currentJobs = [retriedJob];
        return HttpResponse.json(retriedJob);
      }),
    );

    const { user } = renderAiMonitorRoute('/ai-monitor');
    const retryButton = await screen.findByRole(
      'button',
      { name: 'Chạy lại job 8f0c2a4e' },
      SLOW_WAIT,
    );
    await pauseAutoRefresh(user);

    await user.click(retryButton);
    const firstDialog = await screen.findByRole('dialog', undefined, SLOW_WAIT);
    expect(firstDialog).toHaveTextContent('Chạy lại job video?');
    expect(firstDialog).toHaveTextContent('8f0c2a4e');
    expect(firstDialog).toHaveTextContent('5eed0000');
    expect(firstDialog).toHaveTextContent('1/3');
    expect(firstDialog).toHaveTextContent('quay về hàng đợi');

    await user.click(within(firstDialog).getByRole('button', { name: 'Huỷ' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    }, SLOW_WAIT);
    expect(retryCalls).toHaveLength(0);

    await user.click(retryButton);
    const secondDialog = await screen.findByRole('dialog', undefined, SLOW_WAIT);
    const confirmButton = within(secondDialog).getByRole('button', { name: 'Chạy lại' });
    const getCountBeforeConfirm = getCount;

    await user.click(confirmButton);

    await waitFor(() => {
      expect(retryCalls).toHaveLength(1);
      expect(confirmButton).toBeDisabled();
      expect(confirmButton).toHaveAttribute('aria-busy', 'true');
    }, SLOW_WAIT);
    expect(retryCalls[0]).toEqual({ jobId: JOB_FAILED.id, body: '' });

    await act(async () => {
      deferred.resolve();
      await deferred.promise;
    });

    expect(await screen.findByText(SUCCESS_MESSAGE, undefined, SLOW_WAIT)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    }, SLOW_WAIT);
    await waitFor(() => {
      expect(getCount).toBeGreaterThan(getCountBeforeConfirm);
    }, SLOW_WAIT);
    expect(await screen.findByText('Đang chờ', undefined, SLOW_WAIT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Chạy lại/ })).toBeNull();
  }, HEAVY_TEST_TIMEOUT_MS);

  it(
    'AIM-18 (a) hiện thông báo lỗi conflict và tải lại danh sách khi POST retry trả 409',
    async () => {
      await assertRetryErrorCase({
        status: 409,
        code: 'conflict',
        expectedMessage: 'Job không còn ở trạng thái thất bại nên không chạy lại được',
        shouldRefetch: true,
      });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'AIM-18 (b) hiện thông báo lỗi not_found và tải lại danh sách khi POST retry trả 404',
    async () => {
      await assertRetryErrorCase({
        status: 404,
        code: 'not_found',
        expectedMessage: 'Không tìm thấy job, có thể buổi tập hoặc người dùng đã bị xoá',
        shouldRefetch: true,
      });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'AIM-18 (c) hiện thông báo lỗi permission_denied và không tải lại danh sách khi POST retry trả 403',
    async () => {
      await assertRetryErrorCase({
        status: 403,
        code: 'permission_denied',
        expectedMessage: 'Bạn không có quyền thực hiện thao tác này',
        shouldRefetch: false,
      });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'AIM-18 (d) dùng getErrorMessage và không tải lại danh sách khi POST retry trả mã lỗi khác',
    async () => {
      await assertRetryErrorCase({
        status: 500,
        code: 'internal_error',
        serverMessage: 'Máy chủ AI tạm thời gặp sự cố',
        expectedMessage: 'Máy chủ AI tạm thời gặp sự cố',
        shouldRefetch: false,
      });
    },
    HEAVY_TEST_TIMEOUT_MS,
  );

  it(
    'AIM-21 đảm bảo trợ năng: 1 h1, nhãn lọc, nút icon có aria-label, focus trong modal và Esc đóng trả focus về nút mở',
    async () => {
      setupAuthenticatedSession(ADMIN_ME);
      const retrySpy = vi.fn();

      server.use(
        createJobsHandler(createJobsPage([JOB_FAILED])),
        createRetryHandler(() => {
          retrySpy();
          return HttpResponse.json(JOB_FAILED);
        }),
      );

      const { user } = renderAiMonitorRoute('/ai-monitor');
      expect(await screen.findByText('8f0c2a4e…', undefined, SLOW_WAIT)).toBeInTheDocument();

      const headings = screen.getAllByRole('heading', { level: 1 });
      expect(headings).toHaveLength(1);
      expect(headings[0]).toHaveTextContent('Giám sát AI');

      expect(screen.getByLabelText('Trạng thái')).toBeInTheDocument();
      expect(screen.getByLabelText('Khoảng ngày tạo')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Tạm dừng tự làm mới' })).toBeInTheDocument();

      const allButtons = screen.getAllByRole('button');
      for (const button of allButtons) {
        if ((button.textContent?.trim() ?? '').length === 0) {
          const ariaLabel = button.getAttribute('aria-label')?.trim() ?? '';
          expect(ariaLabel.length).toBeGreaterThan(0);
          expect(screen.getByRole('button', { name: ariaLabel })).toBe(button);
        }
      }

      const retryButton = await screen.findByRole(
        'button',
        { name: 'Chạy lại job 8f0c2a4e' },
        SLOW_WAIT,
      );
      await user.click(retryButton);

      const dialog = await screen.findByRole('dialog', undefined, SLOW_WAIT);
      await waitFor(() => {
        expect(dialog.contains(document.activeElement)).toBe(true);
      }, SLOW_WAIT);

      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).toBeNull();
      }, SLOW_WAIT);
      expect(retrySpy).toHaveBeenCalledTimes(0);

      await waitFor(() => {
        expect(retryButton).toHaveFocus();
      }, SLOW_WAIT);
    },
    HEAVY_TEST_TIMEOUT_MS,
  );
});
