/** Kiểm thử registry feature exercises, RBAC route/nút, chặn rời trang chưa lưu và trợ năng (ADME-02, 03, 13, 18). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { message } from 'antd';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { features } from '@/app/features';
import { buildAppRoutes } from '@/app/router';
import { ADMIN_ME, apiUrl, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import type { MeResponse } from '@/types/auth';
import {
  createEquipmentHandler,
  createExerciseDetailHandler,
  createExercisesListHandler,
  createMediaContentHandler,
  createMediaMetaHandler,
  createMuscleGroupsHandler,
  createPage,
  createUpdateExerciseHandler,
  DRAFT_EXERCISE_DETAIL,
  DRAFT_EXERCISE_SUMMARY,
  DUMBBELL_ROW_DETAIL,
  DUMBBELL_ROW_MEDIA_META,
  DUMBBELL_ROW_SUMMARY,
  setupExerciseSession,
} from './handlers';

const SYSTEM_REPORT_ONLY_ME: MeResponse = {
  ...ADMIN_ME,
  permissions: ['system_report:read'],
};

const WITHOUT_UPDATE_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: EDITOR_ME.permissions.filter((permission) => permission !== 'exercise:update'),
};

const WITHOUT_CREATE_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: EDITOR_ME.permissions.filter((permission) => permission !== 'exercise:create'),
};

const READ_AND_UPDATE_ONLY_ME: MeResponse = {
  ...EDITOR_ME,
  permissions: ['exercise:read', 'exercise:update'],
};

const EMPTY_SYSTEM_SUMMARY = {
  start_date: '2026-03-01',
  end_date: '2026-03-07',
  timezone: 'UTC',
  generated_at: '2026-11-30T08:00:00Z',
  users: {
    by_status: { pending_verification: 0, active: 1, locked: 0, disabled: 0 },
    total: 1,
    new_total: 0,
  },
  workouts: { completed_sessions_total: 0, total_volume_kg: 0 },
  ai_usage: {
    pose_analyses_total: 0,
    equipment_scans_total: 0,
    video_jobs_total: 0,
    video_jobs_by_status: { queued: 0, processing: 0, completed: 0, failed: 0, cancelled: 0 },
  },
  daily: [],
};

function createUser() {
  return userEvent.setup({
    delay: null,
    pointerEventsCheck: PointerEventsCheckLevel.Never,
  });
}

function setupReferenceAndListHandlers() {
  server.use(
    createMuscleGroupsHandler(),
    createEquipmentHandler(),
    createExercisesListHandler(createPage([DUMBBELL_ROW_SUMMARY, DRAFT_EXERCISE_SUMMARY])),
  );
}

function createExerciseRequestTracker() {
  const urls: string[] = [];
  const listener = ({ request }: { request: Request }) => {
    const { pathname } = new URL(request.url);
    if (pathname === '/api/v1/exercises' || pathname.startsWith('/api/v1/exercises/')) {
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

function assertSinglePageH1(expectedName?: string | RegExp): HTMLElement {
  const headings = screen.getAllByRole('heading', { level: 1 });
  expect(headings).toHaveLength(1);
  if (expectedName !== undefined) {
    expect(headings[0]).toHaveAccessibleName(expectedName);
  }
  return headings[0];
}

function assertIconOnlyButtonsHaveAriaLabel(container: HTMLElement): void {
  const buttons = within(container).getAllByRole('button');
  expect(buttons.length).toBeGreaterThan(0);
  for (const button of buttons) {
    const visibleText = (button.textContent ?? '').trim();
    if (visibleText.length === 0) {
      const ariaLabel = (button.getAttribute('aria-label') ?? '').trim();
      expect(ariaLabel.length).toBeGreaterThan(0);
    }
  }
}

function openEditorTab(tabLabel: string): HTMLElement {
  const tablist = document.querySelector('[role="tablist"]') as HTMLElement | null;
  const tab = tablist
    ? within(tablist).getByRole('tab', { name: tabLabel })
    : screen.getByRole('tab', { name: tabLabel });
  fireEvent.click(tab);
  const panelId = tab.getAttribute('aria-controls');
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) {
    throw new Error(`Không tìm thấy panel của tab "${tabLabel}"`);
  }
  return panel;
}

async function renderEditExerciseForA11y(useBlobMedia = false) {
  setupExerciseSession(EDITOR_ME);
  setupReferenceAndListHandlers();
  server.use(
    createExerciseDetailHandler(DUMBBELL_ROW_DETAIL),
    useBlobMedia
      ? createMediaMetaHandler()
      : createMediaMetaHandler({
          ...DUMBBELL_ROW_MEDIA_META,
          url: 'https://cdn.smartworkout.local/exercises/dumbbell-row/demo.gif',
        }),
    ...(useBlobMedia ? [createMediaContentHandler()] : []),
  );

  const user = createUser();
  renderRouterWithProviders(buildAppRoutes(), {
    initialEntries: ['/exercises/10/edit'],
  });

  await screen.findAllByText(DUMBBELL_ROW_DETAIL.name);
  return user;
}

async function assertDialogFocusAndEscapeClose(
  user: ReturnType<typeof createUser>,
  triggerButton: HTMLElement,
): Promise<void> {
  await user.click(triggerButton);
  const dialog = await screen.findByRole('dialog');
  await waitFor(() => {
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
  await user.keyboard('{Escape}');
  await waitFor(() => {
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
}

describe('Feature exercises — registry, sidebar, điều hướng / và RBAC (ADME-02, ADME-03)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADME-02 (a) EDITOR_ME truy cập / tự chuyển tới /exercises, sidebar hiện Danh mục › Bài tập và ẩn Tổng quan', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceAndListHandlers();

    expect(features.some((feature) => feature.key === 'exercises')).toBe(true);

    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/'],
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Bài tập' })).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises');
    });

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(sidebar).getByText('Danh mục')).toBeInTheDocument();
    expect(within(sidebar).getByText('Bài tập')).toBeInTheDocument();
    expect(within(sidebar).queryByText('Tổng quan')).toBeNull();
  });

  it('ADME-02 (b) phiên chỉ có system_report:read không thấy mục Bài tập trên sidebar', async () => {
    setupExerciseSession(SYSTEM_REPORT_ONLY_ME);
    server.use(
      http.get(apiUrl('/reports/system-summary'), () => HttpResponse.json(EMPTY_SYSTEM_SUMMARY)),
    );

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/'],
    });

    expect(await screen.findByRole('heading', { level: 1, name: 'Tổng quan' })).toBeInTheDocument();
    expect(
      await screen.findByRole('region', { name: 'Chỉ số tổng quan hệ thống' }),
    ).toBeInTheDocument();
    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    expect(within(sidebar).queryByText('Bài tập')).toBeNull();
  });

  it('ADME-03 (a) phiên thiếu exercise:update mở thẳng /exercises và /exercises/10/edit hiện 403 và gửi 0 request tới /exercises', async () => {
    setupExerciseSession(WITHOUT_UPDATE_ME);
    setupReferenceAndListHandlers();
    server.use(createExerciseDetailHandler(DUMBBELL_ROW_DETAIL));

    const tracker = createExerciseRequestTracker();
    try {
      const listView = renderRouterWithProviders(buildAppRoutes(), {
        initialEntries: ['/exercises'],
      });
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
      expect(tracker.urls).toHaveLength(0);
      listView.unmount();

      renderRouterWithProviders(buildAppRoutes(), {
        initialEntries: ['/exercises/10/edit'],
      });
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
      ).toBeInTheDocument();
      expect(screen.getByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
      expect(tracker.urls).toHaveLength(0);
    } finally {
      tracker.stop();
    }
  });

  it('ADME-03 (b) phiên có exercise:update nhưng thiếu exercise:create ẩn nút Thêm bài tập ở /exercises và hiện 403 tại /exercises/new', async () => {
    setupExerciseSession(WITHOUT_CREATE_ME);
    setupReferenceAndListHandlers();

    const listView = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises'],
    });
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thêm bài tập/ })).toBeNull();
    listView.unmount();

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises/new'],
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Không có quyền truy cập' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Bạn không có quyền thực hiện thao tác này')).toBeInTheDocument();
  });

  it('ADME-03 (c) phiên chỉ có exercise:read + exercise:update không thấy nút Xuất bản, Lưu trữ, Xoá ở cả hai trang', async () => {
    setupExerciseSession(READ_AND_UPDATE_ONLY_ME);
    setupReferenceAndListHandlers();
    server.use(createExerciseDetailHandler(DUMBBELL_ROW_DETAIL));

    const listView = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises'],
    });
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(screen.getByText('[TEST] Bài tập nháp')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xuất bản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu trữ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xoá' })).toBeNull();
    listView.unmount();

    renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises/10/edit'],
    });
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Chèo tạ đơn một tay' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Xuất bản' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Lưu trữ' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Xoá' })).toBeNull();
  });
});

describe('ExerciseEditorPage — chặn rời trang khi còn thay đổi chưa lưu (ADME-13)', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADME-13 (a) chưa chỉnh sửa gì: bấm điều hướng sang /exercises chuyển thẳng và không hiện modal xác nhận', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceAndListHandlers();
    server.use(createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL));

    const user = createUser();
    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises/72/edit'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: DRAFT_EXERCISE_DETAIL.name }),
    ).toBeInTheDocument();

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    await user.click(within(sidebar).getByText('Bài tập'));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bài tập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/exercises');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('ADME-13 (b) sửa name rồi rời trang: hiện modal, bấm Ở lại giữ nguyên trang & giá trị, thử rời lại và bấm Rời đi chuyển tới /exercises', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceAndListHandlers();
    server.use(createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL));

    const user = createUser();
    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises/72/edit'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: DRAFT_EXERCISE_DETAIL.name }),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Tên bài tập/);
    const editedName = 'Bài tập nháp đang sửa';
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste(editedName);
    expect(nameInput).toHaveValue(editedName);

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    await user.click(within(sidebar).getByText('Bài tập'));

    const firstDialog = await screen.findByRole('dialog');
    expect(within(firstDialog).getByText(/Rời khỏi trang chưa lưu/i)).toBeInTheDocument();
    await user.click(within(firstDialog).getByRole('button', { name: 'Ở lại' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(router.state.location.pathname).toBe('/exercises/72/edit');
    expect(screen.getByLabelText(/Tên bài tập/)).toHaveValue(editedName);

    await user.click(within(sidebar).getByText('Bài tập'));
    const secondDialog = await screen.findByRole('dialog');
    await user.click(within(secondDialog).getByRole('button', { name: 'Rời đi' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bài tập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/exercises');
  });

  it('ADME-13 (c) sửa name, bấm Lưu thay đổi thành công (200), rồi rời trang đi thẳng không hỏi lại', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceAndListHandlers();
    const savedName = '[TEST] Bài tập nháp đã lưu';
    const patchSpy = vi.fn();

    server.use(
      createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL),
      createUpdateExerciseHandler(() => {
        patchSpy();
        return HttpResponse.json({ ...DRAFT_EXERCISE_DETAIL, name: savedName });
      }),
    );

    const user = createUser();
    const { router } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises/72/edit'],
    });

    expect(
      await screen.findByRole('heading', { level: 1, name: DRAFT_EXERCISE_DETAIL.name }),
    ).toBeInTheDocument();

    const nameInput = screen.getByLabelText(/Tên bài tập/);
    await user.clear(nameInput);
    await user.click(nameInput);
    await user.paste(savedName);

    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalledTimes(1);
    });
    expect(await screen.findByText('Đã lưu thay đổi bài tập')).toBeInTheDocument();

    const sidebar = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    await user.click(within(sidebar).getByText('Bài tập'));

    expect(await screen.findByRole('heading', { level: 1, name: 'Bài tập' })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/exercises');
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Trợ năng kiểm được bằng máy cho /exercises và /exercises/10/edit (ADME-18)', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;

  beforeEach(() => {
    let counter = 0;
    URL.createObjectURL = vi.fn(() => {
      counter += 1;
      return `blob:http://localhost/a11y-preview-${counter}`;
    }) as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    message.destroy();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('ADME-18 (a) trang /exercises có đúng 1 h1, mọi nút icon có aria-label, hộp thoại xác nhận nhận focus và đóng bằng Escape', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceAndListHandlers();

    const user = createUser();
    const { container } = renderRouterWithProviders(buildAppRoutes(), {
      initialEntries: ['/exercises'],
    });

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    assertSinglePageH1('Bài tập');
    assertIconOnlyButtonsHaveAriaLabel(container);

    const deleteButtons = screen.getAllByRole('button', { name: 'Xoá' });
    await assertDialogFocusAndEscapeClose(user, deleteButtons[0]);
  });

  it('ADME-18 (b1) trang /exercises/10/edit có đúng 1 h1 và nút icon ở các tab Nhóm cơ, Thiết bị, Hướng dẫn có aria-label tiếng Việt', async () => {
    await renderEditExerciseForA11y();
    assertSinglePageH1(DUMBBELL_ROW_DETAIL.name);

    const musclesPanel = openEditorTab('Nhóm cơ');
    expect(within(musclesPanel).getByRole('button', { name: 'Xoá nhóm cơ 1' })).toBeInTheDocument();
    expect(within(musclesPanel).getByRole('button', { name: 'Xoá nhóm cơ 2' })).toBeInTheDocument();
    assertIconOnlyButtonsHaveAriaLabel(musclesPanel);

    const equipmentPanel = openEditorTab('Thiết bị');
    expect(
      within(equipmentPanel).getByRole('button', { name: 'Xoá thiết bị 1' }),
    ).toBeInTheDocument();
    assertIconOnlyButtonsHaveAriaLabel(equipmentPanel);

    const instructionsPanel = openEditorTab('Hướng dẫn');
    expect(
      within(instructionsPanel).getByRole('button', { name: 'Di chuyển bước 1 lên' }),
    ).toBeInTheDocument();
    expect(
      within(instructionsPanel).getByRole('button', { name: 'Di chuyển bước 1 xuống' }),
    ).toBeInTheDocument();
    expect(
      within(instructionsPanel).getByRole('button', { name: 'Xoá bước 1' }),
    ).toBeInTheDocument();
    assertIconOnlyButtonsHaveAriaLabel(instructionsPanel);
  });

  it('ADME-18 (b2) trang /exercises/10/edit có nút icon ở các tab Lỗi thường gặp, Bài thay thế có aria-label tiếng Việt', async () => {
    await renderEditExerciseForA11y();

    const mistakesPanel = openEditorTab('Lỗi thường gặp');
    expect(within(mistakesPanel).getByRole('button', { name: 'Xoá lỗi 1' })).toBeInTheDocument();
    assertIconOnlyButtonsHaveAriaLabel(mistakesPanel);

    const alternativesPanel = openEditorTab('Bài thay thế');
    expect(
      within(alternativesPanel).getByRole('button', { name: 'Gỡ bài thay thế Chèo tạ đòn' }),
    ).toBeInTheDocument();
    assertIconOnlyButtonsHaveAriaLabel(alternativesPanel);
  });

  it('ADME-18 (b3) tab Media của /exercises/10/edit có mọi img có alt khác rỗng, nút gỡ có aria-label và dialog nhận focus, đóng bằng Escape', async () => {
    const user = await renderEditExerciseForA11y(true);

    const mediaPanel = openEditorTab('Media');
    const previewImg = await within(mediaPanel).findByRole('img');
    expect((previewImg.getAttribute('alt') ?? '').trim().length).toBeGreaterThan(0);

    const allImages = Array.from(document.querySelectorAll('img'));
    expect(allImages.length).toBeGreaterThan(0);
    for (const img of allImages) {
      expect((img.getAttribute('alt') ?? '').trim().length).toBeGreaterThan(0);
    }

    const removeMediaButton = within(mediaPanel).getByRole('button', {
      name: /Gỡ media Ảnh động GIF/,
    });
    assertIconOnlyButtonsHaveAriaLabel(mediaPanel);
    await assertDialogFocusAndEscapeClose(user, removeMediaButton);
  });
});
