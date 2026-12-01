/** Kiểm thử registry feature catalog-refs, RBAC route/sidebar, rời trang chưa lưu, 403 API và trợ năng (ADMCR-02, 03, 21, 23, 24). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { message } from 'antd';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { features } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import type { MeResponse } from '@/types/auth';
import {
  BACK_MUSCLE_NODE,
  PLAN_DRAFT_DETAIL,
  PLAN_DRAFT_ID,
} from './fixtures';
import {
  createCatalogRefsHandlers,
  createRequestRecorder,
  setupCatalogRefsSession,
} from './handlers';

const EQUIPMENT_ONLY_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: ['equipment:read', 'equipment:manage', 'exercise:read'],
};

const WITHOUT_EQUIPMENT_MANAGE_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: EDITOR_ME.permissions.filter((p) => p !== 'equipment:manage'),
};

const WITHOUT_MUSCLE_GROUP_MANAGE_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: EDITOR_ME.permissions.filter((p) => p !== 'muscle_group:manage'),
};

const WITHOUT_PLAN_TEMPLATE_MANAGE_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: EDITOR_ME.permissions.filter((p) => p !== 'plan_template:manage'),
};

const PERMISSION_DENIED_TEXT = 'Bạn không có quyền thực hiện thao tác này';
const FORBIDDEN_HEADING = 'Không có quyền truy cập';

function createUser() {
  return userEvent.setup({
    delay: null,
    pointerEventsCheck: PointerEventsCheckLevel.Never,
  });
}

function createCatalogApiTracker() {
  const urls: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    const isTracked =
      pathname === '/api/v1/equipment' ||
      pathname.startsWith('/api/v1/equipment/') ||
      pathname === '/api/v1/muscle-groups' ||
      pathname.startsWith('/api/v1/muscle-groups/') ||
      pathname === '/api/v1/plan-templates' ||
      pathname.startsWith('/api/v1/plan-templates/');
    if (isTracked) {
      urls.push(request.url);
    }
  };
  server.events.on('request:start', listener);
  return {
    urls,
    stop: () => {
      server.events.removeListener('request:start', listener);
    },
  };
}

function assertSingleH1(expectedName: string): HTMLElement {
  const headings = Array.from(document.querySelectorAll<HTMLElement>('h1'));
  expect(headings).toHaveLength(1);
  expect(headings[0]).toHaveTextContent(expectedName);
  return headings[0];
}

function getSidebarNav(): HTMLElement {
  const nav = document.querySelector<HTMLElement>('nav[aria-label="Điều hướng chính"]');
  expect(nav).not.toBeNull();
  return nav!;
}

function getPlanTemplateBreadcrumbLink(): HTMLElement {
  const breadcrumb = document.querySelector<HTMLElement>('#main-content .ant-breadcrumb');
  expect(breadcrumb).not.toBeNull();
  return within(breadcrumb!).getByRole('link', { name: 'Giáo án mẫu' });
}

async function waitForVisibleDialog(): Promise<HTMLElement> {
  let found: HTMLElement | null = null;
  await waitFor(() => {
    found = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(found).not.toBeNull();
  });
  return found!;
}

async function assertDialogFocusAndEscapeClose(
  user: ReturnType<typeof createUser>,
  triggerButton: HTMLElement,
): Promise<void> {
  await user.click(triggerButton);
  const dialog = await waitForVisibleDialog();
  await waitFor(() => {
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
  await user.keyboard('{Escape}');
  await waitFor(() => {
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
}

describe('Registry feature catalog-refs và sidebar theo quyền (ADMCR-02)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-02 (a) features thật chứa đúng 1 phần tử catalog-refs với 3 mục menu thuộc nhóm Danh mục', () => {
    const matches = features.filter((feature) => feature.key === 'catalog-refs');
    expect(matches).toHaveLength(1);

    const catalogFeature = matches[0];
    expect(catalogFeature.permission).toBeUndefined();
    expect(Array.isArray(catalogFeature.menu)).toBe(true);

    const menus = Array.isArray(catalogFeature.menu) ? catalogFeature.menu : [catalogFeature.menu];
    expect(
      menus.map(({ key, label, path, permission, group }) => ({
        key,
        label,
        path,
        permission,
        group,
      })),
    ).toEqual([
      {
        key: 'equipment',
        label: 'Thiết bị',
        path: '/equipment',
        permission: 'equipment:manage',
        group: 'Danh mục',
      },
      {
        key: 'muscle-groups',
        label: 'Nhóm cơ',
        path: '/muscle-groups',
        permission: 'muscle_group:manage',
        group: 'Danh mục',
      },
      {
        key: 'plan-templates',
        label: 'Giáo án mẫu',
        path: '/plan-templates',
        permission: 'plan_template:manage',
        group: 'Danh mục',
      },
    ]);

    expect(
      catalogFeature.routes.map(({ path, permission }) => ({ path, permission })),
    ).toEqual([
      { path: '/equipment', permission: 'equipment:manage' },
      { path: '/muscle-groups', permission: 'muscle_group:manage' },
      { path: '/plan-templates', permission: 'plan_template:manage' },
      { path: '/plan-templates/new', permission: 'plan_template:manage' },
      { path: '/plan-templates/:templateId/edit', permission: 'plan_template:manage' },
    ]);
  });

  it('ADMCR-02 (b) render buildAppRoutes tại /equipment với EDITOR_ME hiện nhóm Danh mục gồm Thiết bị, Nhóm cơ, Giáo án mẫu', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/equipment'] });

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    assertSingleH1('Thiết bị');

    const sidebar = getSidebarNav();
    expect(within(sidebar).getByText('Danh mục')).toBeInTheDocument();
    expect(within(sidebar).getByText('Thiết bị')).toBeInTheDocument();
    expect(within(sidebar).getByText('Nhóm cơ')).toBeInTheDocument();
    expect(within(sidebar).getByText('Giáo án mẫu')).toBeInTheDocument();
  });

  it('ADMCR-02 (c) persona chỉ có equipment:read, equipment:manage, exercise:read thấy Thiết bị và ẩn Nhóm cơ, Giáo án mẫu', async () => {
    setupCatalogRefsSession(EQUIPMENT_ONLY_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/equipment'] });

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    assertSingleH1('Thiết bị');

    const sidebar = getSidebarNav();
    expect(within(sidebar).getByText('Danh mục')).toBeInTheDocument();
    expect(within(sidebar).getByText('Thiết bị')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Nhóm cơ')).toBeNull();
    expect(within(sidebar).queryByText('Giáo án mẫu')).toBeNull();
  });
});

describe('Chặn route theo quyền (ADMCR-03)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-03 (a) persona thiếu equipment:manage mở /equipment hiện 403 và gửi 0 request tới API danh mục', async () => {
    setupCatalogRefsSession(WITHOUT_EQUIPMENT_MANAGE_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const tracker = createCatalogApiTracker();
    try {
      renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/equipment'] });

      expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
      assertSingleH1(FORBIDDEN_HEADING);
      expect(tracker.urls).toHaveLength(0);
    } finally {
      tracker.stop();
    }
  });

  it('ADMCR-03 (b) persona thiếu muscle_group:manage mở /muscle-groups hiện 403 và gửi 0 request tới API danh mục', async () => {
    setupCatalogRefsSession(WITHOUT_MUSCLE_GROUP_MANAGE_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const tracker = createCatalogApiTracker();
    try {
      renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/muscle-groups'] });

      expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
      assertSingleH1(FORBIDDEN_HEADING);
      expect(tracker.urls).toHaveLength(0);
    } finally {
      tracker.stop();
    }
  });

  it('ADMCR-03 (c) persona thiếu plan_template:manage mở các route giáo án mẫu hiện 403 và gửi 0 request tới API danh mục', async () => {
    setupCatalogRefsSession(WITHOUT_PLAN_TEMPLATE_MANAGE_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const tracker = createCatalogApiTracker();
    const blockedPaths = [
      '/plan-templates',
      '/plan-templates/new',
      `/plan-templates/${PLAN_DRAFT_ID}/edit`,
    ];

    try {
      for (const path of blockedPaths) {
        const view = renderRouterWithProviders(buildAppRoutes(), { initialEntries: [path] });
        expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
        assertSingleH1(FORBIDDEN_HEADING);
        expect(tracker.urls).toHaveLength(0);
        view.unmount();
      }
    } finally {
      tracker.stop();
    }
  });
});

describe('Hỏi xác nhận khi rời trang chỉnh sửa giáo án mẫu chưa lưu (ADMCR-21)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-21 (a) chưa sửa gì, bấm breadcrumb Giáo án mẫu chuyển thẳng tới /plan-templates không có modal', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: [`/plan-templates/${PLAN_DRAFT_ID}/edit`],
    });

    await screen.findByLabelText('Tên');
    assertSingleH1(PLAN_DRAFT_DETAIL.name);

    await user.click(getPlanTemplateBreadcrumbLink());

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan-templates');
    });
    expect(await screen.findByText('Full Body cho người mới')).toBeInTheDocument();
    assertSingleH1('Giáo án mẫu');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });

  it('ADMCR-21 (b) sửa Tên, bấm breadcrumb hiện modal; Ở lại giữ URL & giá trị, thử lại bấm Rời đi tới /plan-templates', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    const editPath = `/plan-templates/${PLAN_DRAFT_ID}/edit`;
    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: [editPath],
    });

    const nameInput = await screen.findByLabelText('Tên');
    assertSingleH1(PLAN_DRAFT_DETAIL.name);

    const editedName = 'Giáo án đang chỉnh sửa chưa lưu';
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste(editedName);
    expect(nameInput).toHaveValue(editedName);

    await user.click(getPlanTemplateBreadcrumbLink());

    const firstDialog = await waitForVisibleDialog();
    expect(within(firstDialog).getByText('Rời khỏi trang chưa lưu?')).toBeInTheDocument();
    await user.click(within(firstDialog).getByRole('button', { name: 'Ở lại' }));

    await waitFor(() => {
      expect(document.querySelector('[role="dialog"]')).toBeNull();
    });
    expect(router.state.location.pathname).toBe(editPath);
    expect(screen.getByLabelText('Tên')).toHaveValue(editedName);

    await user.click(getPlanTemplateBreadcrumbLink());
    const secondDialog = await waitForVisibleDialog();
    expect(within(secondDialog).getByText('Rời khỏi trang chưa lưu?')).toBeInTheDocument();
    await user.click(within(secondDialog).getByRole('button', { name: 'Rời đi' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan-templates');
    });
    expect(await screen.findByText('Full Body cho người mới')).toBeInTheDocument();
    assertSingleH1('Giáo án mẫu');
  });

  it('ADMCR-21 (c) sửa Tên, Lưu thay đổi thành công rồi bấm breadcrumb rời thẳng không hỏi', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const savedName = 'Giáo án mẫu đã lưu mới';
    const recorder = createRequestRecorder();
    const { handlers } = createCatalogRefsHandlers({
      recorder,
      planTemplates: {
        update: () => HttpResponse.json({ ...PLAN_DRAFT_DETAIL, name: savedName }),
      },
    });
    server.use(...handlers);

    const user = createUser();
    const { container, router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: [`/plan-templates/${PLAN_DRAFT_ID}/edit`],
    });

    const nameInput = await screen.findByLabelText('Tên');
    assertSingleH1(PLAN_DRAFT_DETAIL.name);

    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste(savedName);

    const submitButton = container.querySelector<HTMLButtonElement>('button[type="submit"]');
    expect(submitButton).not.toBeNull();
    expect(submitButton).toHaveTextContent('Lưu thay đổi');
    await user.click(submitButton!);

    await waitFor(() => {
      expect(recorder.count('PATCH', '/plan-templates/')).toBe(1);
    });
    expect(
      await screen.findByText(`Đã lưu thay đổi giáo án mẫu "${savedName}"`),
    ).toBeInTheDocument();

    await user.click(getPlanTemplateBreadcrumbLink());

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/plan-templates');
    });
    expect(await screen.findByText('Full Body cho người mới')).toBeInTheDocument();
    assertSingleH1('Giáo án mẫu');
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
});

describe('Xử lý 403 permission_denied từ API danh sách (ADMCR-23)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-23 (equipment) GET /equipment trả 403 permission_denied hiện thông báo không có quyền và không có nút Thử lại', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers({
      equipment: {
        list: () =>
          HttpResponse.json(apiError('permission_denied', 'Không có quyền truy cập'), {
            status: 403,
          }),
      },
    });
    server.use(...handlers);

    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/equipment'] });

    expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('ADMCR-23 (muscle-groups) GET /muscle-groups trả 403 permission_denied hiện thông báo không có quyền và không có nút Thử lại', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers({
      muscleGroups: {
        list: () =>
          HttpResponse.json(apiError('permission_denied', 'Không có quyền truy cập'), {
            status: 403,
          }),
      },
    });
    server.use(...handlers);

    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/muscle-groups'] });

    expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('ADMCR-23 (plan-templates) GET /plan-templates trả 403 permission_denied hiện thông báo không có quyền và không có nút Thử lại', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers({
      planTemplates: {
        list: () =>
          HttpResponse.json(apiError('permission_denied', 'Không có quyền truy cập'), {
            status: 403,
          }),
      },
    });
    server.use(...handlers);

    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/plan-templates'] });

    expect(await screen.findByText(PERMISSION_DENIED_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});

describe('Trợ năng kiểm được bằng máy theo §10.1 (ADMCR-24)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-24 (equipment) trang /equipment có đúng 1 h1, nút icon có aria-label, hộp xác nhận xoá nhận focus và đóng bằng Escape', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/equipment'],
    });

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    assertSingleH1('Thiết bị');

    const table = container.querySelector<HTMLElement>('table')!;
    expect(
      within(table).getByRole('button', { name: 'Sửa thiết bị Máy kéo cáp đôi' }),
    ).toBeInTheDocument();
    const deleteBtn = within(table).getByRole('button', { name: 'Xoá thiết bị Máy kéo cáp đôi' });
    expect(deleteBtn).toBeInTheDocument();

    await assertDialogFocusAndEscapeClose(user, deleteBtn);
  });

  it('ADMCR-24 (drawer) Drawer thiết bị nhận focus khi mở và đóng được bằng Escape khi chưa có thay đổi', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    renderRouterWithProviders(buildAppRoutes(), { initialEntries: ['/equipment'] });

    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    const addButton = screen.getByText('Thêm thiết bị').closest('button')!;
    expect(addButton).not.toBeNull();

    await assertDialogFocusAndEscapeClose(user, addButton);
  });

  it('ADMCR-24 (muscle-groups) trang /muscle-groups mở rộng Lưng có đúng 1 h1 và nút icon Sửa/Xoá nhóm cơ Lưng xô', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/muscle-groups'],
    });

    expect(await screen.findByText('Lưng')).toBeInTheDocument();
    assertSingleH1('Nhóm cơ');

    const backRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${BACK_MUSCLE_NODE.id}"]`,
    );
    expect(backRow).not.toBeNull();
    const expandBtn = backRow!.querySelector<HTMLButtonElement>(
      'button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
    );
    expect(expandBtn).not.toBeNull();
    await user.click(expandBtn!);

    expect(await screen.findByText('Lưng xô')).toBeInTheDocument();
    const table = container.querySelector<HTMLElement>('table')!;
    expect(within(table).getByRole('button', { name: 'Sửa nhóm cơ Lưng xô' })).toBeInTheDocument();
    expect(within(table).getByRole('button', { name: 'Xoá nhóm cơ Lưng xô' })).toBeInTheDocument();
  });

  it('ADMCR-24 (plan-templates) trang /plan-templates có đúng 1 h1 và nút icon Sửa/Xoá giáo án mẫu', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/plan-templates'],
    });

    expect(await screen.findByText('Full Body cho người mới')).toBeInTheDocument();
    assertSingleH1('Giáo án mẫu');

    const table = container.querySelector<HTMLElement>('table')!;
    expect(
      within(table).getByRole('button', { name: 'Sửa giáo án mẫu Full Body cho người mới' }),
    ).toBeInTheDocument();
    expect(
      within(table).getByRole('button', { name: 'Xoá giáo án mẫu Full Body cho người mới' }),
    ).toBeInTheDocument();
  });

  it('ADMCR-24 (plan-templates-new) trang /plan-templates/new có 2 buổi với đúng 1 h1 và nút icon buổi/bài có aria-label', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = createCatalogRefsHandlers();
    server.use(...handlers);

    const user = createUser();
    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/plan-templates/new'],
    });

    await screen.findByLabelText('Tên');
    assertSingleH1('Thêm giáo án mẫu');

    const addDayBtn = screen.getByText('Thêm buổi').closest('button')!;
    await user.click(addDayBtn);

    let day2Section: HTMLElement | null = null;
    await waitFor(() => {
      day2Section = container.querySelector<HTMLElement>('section[aria-label="Buổi 2"]');
      expect(day2Section).not.toBeNull();
    });

    const day2Header = day2Section!.querySelector<HTMLElement>('.ant-card-head')!;
    expect(within(day2Header).getByRole('button', { name: 'Xoá buổi 2' })).toBeInTheDocument();
    expect(
      within(day2Header).getByRole('button', { name: 'Chuyển buổi 2 lên' }),
    ).toBeInTheDocument();

    const day1Ex1 = container.querySelector<HTMLElement>(
      '[role="group"][aria-label="Bài 1 của buổi 1"]',
    )!;
    expect(day1Ex1).not.toBeNull();
    const day1Ex1Header = day1Ex1.querySelector<HTMLElement>('.ant-card-head')!;
    expect(
      within(day1Ex1Header).getByRole('button', { name: 'Xoá bài 1 của buổi 1' }),
    ).toBeInTheDocument();
  });
});
