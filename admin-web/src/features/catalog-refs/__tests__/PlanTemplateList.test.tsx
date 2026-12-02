/** Kiểm thử trang danh sách giáo án mẫu PlanTemplateListPage và xoá mềm giáo án mẫu (ADMCR-15, ADMCR-16, ADMCR-22). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { message } from 'antd';
import dayjs from 'dayjs';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { PlanTemplateEditorPage } from '../pages/PlanTemplateEditorPage';
import { PlanTemplateListPage } from '../pages/PlanTemplateListPage';
import type { PlanTemplateSummary } from '../types';
import {
  PLAN_ACTIVE_ID,
  PLAN_ACTIVE_SUMMARY,
  PLAN_DRAFT_ID,
  PLAN_DRAFT_SUMMARY,
  page,
} from './fixtures';
import {
  createRequestRecorder,
  lookupHandlers,
  planTemplateHandlers,
  setupCatalogRefsSession,
  type CrudHandlerOverrides,
  type LookupHandlerOverrides,
} from './handlers';

const PLAN_SECOND_PAGE_SUMMARY: PlanTemplateSummary = {
  id: '5eed1000-0000-4000-8000-000000000002',
  name: 'Upper / Lower 4 buổi',
  description: null,
  goal_type_id: null,
  difficulty: null,
  duration_weeks: null,
  day_count: 4,
  status: 'active',
  created_at: '2026-11-19T08:00:00Z',
  updated_at: '2026-11-29T10:00:00Z',
};

function renderPlanTemplateRoutes(initialEntry = '/plan-templates') {
  return renderRouterWithProviders(
    [
      { path: '/plan-templates', element: <PlanTemplateListPage /> },
      { path: '/plan-templates/new', element: <div>Trang tạo giáo án mẫu</div> },
      { path: '/plan-templates/:templateId/edit', element: <PlanTemplateEditorPage /> },
    ],
    { initialEntries: [initialEntry] },
  );
}

function setupPlanListHandlers(
  planOverrides: CrudHandlerOverrides = {},
  lookupOverrides: LookupHandlerOverrides = {},
) {
  setupCatalogRefsSession(EDITOR_ME);
  const recorder = createRequestRecorder();
  const pt = planTemplateHandlers(planOverrides, recorder);
  const lk = lookupHandlers(lookupOverrides, recorder);
  server.use(...pt.handlers, ...lk.handlers);
  return recorder;
}

function countPlanListRequests(recorder: ReturnType<typeof createRequestRecorder>): number {
  return recorder.requests.filter(
    (req) => req.method === 'GET' && req.pathname.endsWith('/plan-templates'),
  ).length;
}

function getLastPlanListRequest(recorder: ReturnType<typeof createRequestRecorder>) {
  return recorder.requests
    .filter((req) => req.method === 'GET' && req.pathname.endsWith('/plan-templates'))
    .at(-1);
}

function getButtonByAriaLabel(root: ParentNode, ariaLabel: string): HTMLButtonElement {
  const btn = root.querySelector<HTMLButtonElement>(`button[aria-label="${ariaLabel}"]`);
  if (!btn) throw new Error(`Không tìm thấy nút aria-label="${ariaLabel}"`);
  return btn;
}

function findOpenDialog(): Promise<HTMLElement> {
  return waitFor(() => {
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    return dialog!;
  });
}

async function selectStatusOption(optionLabel: string): Promise<void> {
  const selectInput = screen.getByLabelText('Trạng thái');
  fireEvent.mouseDown(selectInput);
  const options = await screen.findAllByTitle(optionLabel);
  const target =
    options.find((el) => el.classList.contains('ant-select-item-option')) ??
    options[options.length - 1];
  fireEvent.click(target);
}

describe('PlanTemplateListPage & xoá mềm giáo án mẫu', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-15 (a) hiển thị trạng thái loading khi GET /plan-templates đang treo', async () => {
    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });
    const recorder = setupPlanListHandlers({
      list: async () => {
        await pendingPromise;
        return HttpResponse.json(page([PLAN_ACTIVE_SUMMARY]));
      },
    });

    const view = renderPlanTemplateRoutes('/plan-templates');

    const loadingIndicator =
      view.container.querySelector('[aria-busy="true"]') ??
      view.container.querySelector('.ant-spin');
    expect(loadingIndicator).not.toBeNull();
    expect(view.container.querySelector('table')).not.toBeNull();
    expect(view.container.querySelector('tr[data-row-key]')).toBeNull();

    resolvePending();
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();
    expect(countPlanListRequests(recorder)).toBeGreaterThanOrEqual(1);
  });

  it('ADMCR-15 (b) hiển thị ErrorState có nút Thử lại khi lỗi 500 và tải lại thành công', async () => {
    let attempt = 0;
    setupPlanListHandlers({
      list: () => {
        attempt += 1;
        if (attempt === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ'), { status: 500 });
        }
        return HttpResponse.json(page([PLAN_ACTIVE_SUMMARY]));
      },
    });

    renderPlanTemplateRoutes('/plan-templates');

    const retryBtn = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(attempt).toBe(1);

    fireEvent.click(retryBtn);
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();
    expect(attempt).toBe(2);
  });

  it('ADMCR-15 (c) hiển thị trạng thái rỗng kèm nút Thêm giáo án mẫu', async () => {
    setupPlanListHandlers({
      list: () => HttpResponse.json(page([], null)),
    });

    const { container, router } = renderPlanTemplateRoutes('/plan-templates');

    expect(await screen.findByText('Chưa có giáo án mẫu nào')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();

    const emptySection = container.querySelector('.ant-empty') as HTMLElement | null;
    expect(emptySection).not.toBeNull();
    const emptyAddBtn = await within(emptySection!).findByRole('button', {
      name: 'Thêm giáo án mẫu',
    });
    expect(emptyAddBtn).toBeInTheDocument();
    expect(emptyAddBtn).not.toHaveClass('ant-btn-primary');

    fireEvent.click(emptyAddBtn);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan-templates/new');
    });
  });

  it('ADMCR-15 (d) hiển thị đúng request mặc định, 1 h1, link tên, các cột, StatusTag và không hiện tổng số', async () => {
    const recorder = setupPlanListHandlers({
      list: () => HttpResponse.json(page([PLAN_ACTIVE_SUMMARY, PLAN_SECOND_PAGE_SUMMARY])),
    });

    const { container } = renderPlanTemplateRoutes('/plan-templates');

    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();
    expect(await screen.findByText('Tái cấu trúc cơ thể')).toBeInTheDocument();

    const listReq = getLastPlanListRequest(recorder);
    expect(listReq).toBeDefined();
    expect(listReq!.searchParams.get('status')).toBe('active');
    expect(listReq!.searchParams.get('limit')).toBe('20');
    expect(listReq!.searchParams.has('cursor')).toBe(false);
    expect(recorder.count('GET', '/body/goal-types')).toBeGreaterThanOrEqual(1);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Giáo án mẫu');

    expect(screen.getByRole('columnheader', { name: 'Tên' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Mục tiêu' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Độ khó' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Số buổi' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Số tuần' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Trạng thái' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cập nhật' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toBeInTheDocument();

    const activeRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${PLAN_ACTIVE_ID}"]`,
    );
    expect(activeRow).not.toBeNull();
    const nameLink = within(activeRow!).getByRole('link', { name: PLAN_ACTIVE_SUMMARY.name });
    expect(nameLink).toHaveAttribute('href', `/plan-templates/${PLAN_ACTIVE_ID}/edit`);

    const cells = within(activeRow!).getAllByRole('cell');
    expect(within(cells[1]).getByText('Tái cấu trúc cơ thể')).toBeInTheDocument();
    expect(within(cells[2]).getByText('Cơ bản')).toBeInTheDocument();
    expect(within(cells[3]).getByText('2')).toBeInTheDocument();
    expect(within(cells[4]).getByText('8')).toBeInTheDocument();
    const statusTag = cells[5].querySelector('.ant-tag');
    expect(statusTag).not.toBeNull();
    expect(statusTag).toHaveTextContent('Đang áp dụng');
    expect(
      within(cells[6]).getByText(dayjs(PLAN_ACTIVE_SUMMARY.updated_at).format('DD/MM/YYYY HH:mm')),
    ).toBeInTheDocument();

    expect(
      getButtonByAriaLabel(activeRow!, `Sửa giáo án mẫu ${PLAN_ACTIVE_SUMMARY.name}`),
    ).toBeInTheDocument();
    expect(
      getButtonByAriaLabel(activeRow!, `Xoá giáo án mẫu ${PLAN_ACTIVE_SUMMARY.name}`),
    ).toBeInTheDocument();

    // Kiểm tra hàng có goal_type_id/difficulty/duration_weeks = null hiển thị "—"
    const nullMetaRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${PLAN_SECOND_PAGE_SUMMARY.id}"]`,
    );
    expect(nullMetaRow).not.toBeNull();
    const nullCells = within(nullMetaRow!).getAllByRole('cell');
    expect(within(nullCells[1]).getByText('—')).toBeInTheDocument();
    expect(within(nullCells[2]).getByText('—')).toBeInTheDocument();
    expect(within(nullCells[3]).getByText('4')).toBeInTheDocument();
    expect(within(nullCells[4]).getByText('—')).toBeInTheDocument();

    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(container.querySelector('.ant-pagination')).toBeNull();
  });

  it('ADMCR-16 (a) chọn lọc trạng thái Nháp đồng bộ URL, reset cursor và hiển thị StatusTag Nháp', async () => {
    const recorder = setupPlanListHandlers({
      list: ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('status') === 'draft') {
          return HttpResponse.json(page([PLAN_DRAFT_SUMMARY], null));
        }
        if (params.get('cursor') === 'cur-pt-2') {
          return HttpResponse.json(page([PLAN_SECOND_PAGE_SUMMARY], null));
        }
        return HttpResponse.json(page([PLAN_ACTIVE_SUMMARY], 'cur-pt-2'));
      },
    });

    const { container, router } = renderPlanTemplateRoutes('/plan-templates');
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();

    // Sang trang 2 trước để xác nhận đổi trạng thái sẽ reset cursor
    fireEvent.click(screen.getByRole('button', { name: /Trang sau/ }));
    expect(await screen.findByText(PLAN_SECOND_PAGE_SUMMARY.name)).toBeInTheDocument();

    const countBeforeFilter = countPlanListRequests(recorder);
    await selectStatusOption('Nháp');

    await waitFor(() => {
      const urlParams = new URLSearchParams(router.state.location.search);
      expect(urlParams.get('status')).toBe('draft');
      expect(countPlanListRequests(recorder)).toBeGreaterThan(countBeforeFilter);
    });

    const draftReq = getLastPlanListRequest(recorder);
    expect(draftReq!.searchParams.get('status')).toBe('draft');
    expect(draftReq!.searchParams.get('limit')).toBe('20');
    expect(draftReq!.searchParams.has('cursor')).toBe(false);

    expect(await screen.findByText(PLAN_DRAFT_SUMMARY.name)).toBeInTheDocument();
    const draftRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${PLAN_DRAFT_ID}"]`,
    );
    expect(draftRow).not.toBeNull();
    const statusTag = draftRow!.querySelector('.ant-tag');
    expect(statusTag).not.toBeNull();
    expect(statusTag).toHaveTextContent('Nháp');
  });

  it('ADMCR-16 (b) mở URL với status=xyz rơi về active và Select hiển thị Đang áp dụng', async () => {
    const recorder = setupPlanListHandlers();

    const { container } = renderPlanTemplateRoutes('/plan-templates?status=xyz');
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();

    const listReq = getLastPlanListRequest(recorder);
    expect(listReq).toBeDefined();
    expect(listReq!.searchParams.get('status')).toBe('active');
    expect(listReq!.searchParams.get('limit')).toBe('20');
    expect(listReq!.searchParams.has('cursor')).toBe(false);

    const searchRegion = container.querySelector('[role="search"]');
    expect(searchRegion).not.toBeNull();
    expect(within(searchRegion as HTMLElement).getByText('Đang áp dụng')).toBeInTheDocument();
  });

  it('ADMCR-16 (c) phân trang cursor Trang sau gửi cursor kèm status hiện tại và Trang trước bỏ cursor', async () => {
    const recorder = setupPlanListHandlers({
      list: ({ request }) => {
        const params = new URL(request.url).searchParams;
        if (params.get('cursor') === 'cur-pt-2') {
          return HttpResponse.json(page([PLAN_SECOND_PAGE_SUMMARY], null));
        }
        return HttpResponse.json(page([PLAN_ACTIVE_SUMMARY], 'cur-pt-2'));
      },
    });

    renderPlanTemplateRoutes('/plan-templates?status=active');
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();

    const prevBtn = screen.getByRole('button', { name: /Trang trước/ });
    const nextBtn = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    fireEvent.click(nextBtn);
    expect(await screen.findByText(PLAN_SECOND_PAGE_SUMMARY.name)).toBeInTheDocument();
    expect(screen.queryByText(PLAN_ACTIVE_SUMMARY.name)).toBeNull();
    expect(prevBtn).toBeEnabled();
    expect(nextBtn).toBeDisabled();

    const page2Req = getLastPlanListRequest(recorder);
    expect(page2Req!.searchParams.get('cursor')).toBe('cur-pt-2');
    expect(page2Req!.searchParams.get('status')).toBe('active');
    expect(page2Req!.searchParams.get('limit')).toBe('20');

    const countBeforePrev = countPlanListRequests(recorder);
    fireEvent.click(prevBtn);
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();
    await waitFor(() => {
      expect(countPlanListRequests(recorder)).toBeGreaterThan(countBeforePrev);
      expect(prevBtn).toBeDisabled();
      expect(nextBtn).toBeEnabled();
    });

    const page1Req = getLastPlanListRequest(recorder);
    expect(page1Req!.searchParams.get('status')).toBe('active');
    expect(page1Req!.searchParams.has('cursor')).toBe(false);
  });

  it('ADMCR-22 (a) xoá mềm giáo án mẫu ở danh sách: Escape không gọi API, xác nhận gọi DELETE 1 lần và tải lại bảng', async () => {
    const recorder = setupPlanListHandlers();

    const { container, user } = renderPlanTemplateRoutes('/plan-templates?status=draft');
    expect(await screen.findByText(PLAN_DRAFT_SUMMARY.name)).toBeInTheDocument();

    const deleteBtn = getButtonByAriaLabel(
      container,
      `Xoá giáo án mẫu ${PLAN_DRAFT_SUMMARY.name}`,
    );
    fireEvent.click(deleteBtn);

    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(0);
    const confirmDialog = await screen.findByRole('dialog');
    expect(confirmDialog).toHaveTextContent(PLAN_DRAFT_SUMMARY.name);
    expect(confirmDialog).toHaveTextContent('ẩn khỏi danh sách giáo án mẫu của người dùng');

    // Nhấn Escape -> đóng hộp xác nhận, không gọi API
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(0);

    // Mở lại và xác nhận -> DELETE gọi đúng 1 lần, message.success, bảng tải lại
    const listCountBeforeDelete = countPlanListRequests(recorder);
    fireEvent.click(deleteBtn);
    const dialog2 = await screen.findByRole('dialog');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText(/Đã xoá giáo án mẫu/)).toBeInTheDocument();
    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(1);
    await waitFor(() => {
      expect(countPlanListRequests(recorder)).toBeGreaterThan(listCountBeforeDelete);
    });
  });

  it('ADMCR-22 (b) xoá mềm giáo án mẫu ở trang sửa: Escape không gọi API, xác nhận hiện message.success và về /plan-templates', async () => {
    const recorder = setupPlanListHandlers();

    const { container, router, user } = renderPlanTemplateRoutes(
      `/plan-templates/${PLAN_DRAFT_ID}/edit`,
    );
    await screen.findByLabelText('Tên');

    const deleteTrigger = container.querySelector<HTMLButtonElement>('button.ant-btn-dangerous');
    expect(deleteTrigger).not.toBeNull();
    expect(deleteTrigger).toHaveTextContent('Xoá');
    fireEvent.click(deleteTrigger!);

    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(0);
    const confirmDialog = await findOpenDialog();
    expect(confirmDialog).toHaveTextContent(PLAN_DRAFT_SUMMARY.name);
    expect(confirmDialog).toHaveTextContent('ẩn khỏi danh sách giáo án mẫu của người dùng');

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });
    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(0);

    fireEvent.click(deleteTrigger!);
    const dialog2 = await findOpenDialog();
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText(/Đã xoá giáo án mẫu/)).toBeInTheDocument();
    expect(recorder.count('DELETE', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(1);
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan-templates');
    });
  });

  it('xử lý lỗi 404 not_found khi xoá ở danh sách và lỗi 403 permission_denied khi tải danh sách', async () => {
    const recorder = setupPlanListHandlers({
      remove: () =>
        HttpResponse.json(apiError('not_found', 'Không tìm thấy giáo án mẫu'), { status: 404 }),
    });

    const view404 = renderPlanTemplateRoutes('/plan-templates?status=draft');
    expect(await screen.findByText(PLAN_DRAFT_SUMMARY.name)).toBeInTheDocument();

    const listCountBefore = countPlanListRequests(recorder);
    fireEvent.click(
      getButtonByAriaLabel(view404.container, `Xoá giáo án mẫu ${PLAN_DRAFT_SUMMARY.name}`),
    );
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText('Giáo án mẫu không còn tồn tại')).toBeInTheDocument();
    await waitFor(() => {
      expect(countPlanListRequests(recorder)).toBeGreaterThan(listCountBefore);
    });
    view404.unmount();

    setupPlanListHandlers({
      list: () =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền plan_template:manage'), {
          status: 403,
        }),
    });

    renderPlanTemplateRoutes('/plan-templates');
    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('bấm nút Sửa giáo án mẫu ở dòng điều hướng tới trang chỉnh sửa', async () => {
    setupPlanListHandlers();

    const { container, router } = renderPlanTemplateRoutes('/plan-templates');
    expect(await screen.findByText(PLAN_ACTIVE_SUMMARY.name)).toBeInTheDocument();

    fireEvent.click(
      getButtonByAriaLabel(container, `Sửa giáo án mẫu ${PLAN_ACTIVE_SUMMARY.name}`),
    );

    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/plan-templates/${PLAN_ACTIVE_ID}/edit`);
    });
  });
});
