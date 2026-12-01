/** Kiểm thử trang Nhóm cơ dạng cây và Drawer tạo/sửa nhóm cơ (ADMCR-10 .. ADMCR-14). */
import { screen, waitFor, within } from '@testing-library/react';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { MuscleGroupListPage } from '../pages/MuscleGroupListPage';
import {
  BACK_MUSCLE_ADMIN,
  BACK_MUSCLE_NODE,
  CHEST_MUSCLE_NODE,
  LATS_MUSCLE_ADMIN,
  LATS_MUSCLE_NODE,
  MUSCLE_GROUP_TREE_FIXTURE,
  UPPER_BACK_MUSCLE_NODE,
  page,
} from './fixtures';
import {
  createRequestRecorder,
  muscleGroupHandlers,
  setupCatalogRefsSession,
} from './handlers';

function renderMuscleGroupsRoute(initialEntry = '/muscle-groups') {
  return renderRouterWithProviders(
    [{ path: '/muscle-groups', element: <MuscleGroupListPage /> }],
    { initialEntries: [initialEntry] },
  );
}

function countMuscleGroupListRequests(recorder: ReturnType<typeof createRequestRecorder>): number {
  return recorder.requests.filter(
    (req) => req.method === 'GET' && req.pathname.endsWith('/muscle-groups'),
  ).length;
}

type TestUser = ReturnType<typeof renderRouterWithProviders>['user'];

async function pasteInto(user: TestUser, input: HTMLElement, value: string): Promise<void> {
  await user.click(input);
  await user.paste(value);
}

describe('MuscleGroupListPage & MuscleGroupFormDrawer', () => {
  it('ADMCR-10 hiển thị cây nhóm cơ, đủ 4 trạng thái (loading, 500 + Thử lại, rỗng, cây) và không phân trang', async () => {
    setupCatalogRefsSession(EDITOR_ME);

    // (a) Trạng thái đang tải khi MSW treo GET /muscle-groups
    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });
    const recorderA = createRequestRecorder();
    const { handlers: pendingHandlers } = muscleGroupHandlers(
      {
        list: async () => {
          await pendingPromise;
          return HttpResponse.json(page(MUSCLE_GROUP_TREE_FIXTURE));
        },
      },
      recorderA,
    );
    server.use(...pendingHandlers);

    const view = renderMuscleGroupsRoute();
    const loadingIndicator =
      view.container.querySelector('[aria-busy="true"]') ??
      view.container.querySelector('.ant-spin');
    expect(loadingIndicator).not.toBeNull();
    expect(view.container.querySelector('table')).not.toBeNull();
    expect(view.container.querySelector('tr[data-row-key]')).toBeNull();

    // (d) Hoàn tất tải → kiểm request không có limit/cursor, 1 h1, cột, cây và mở rộng
    resolvePending();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    const firstListReq = recorderA.last('GET', '/muscle-groups');
    expect(firstListReq).toBeDefined();
    expect(firstListReq!.searchParams.has('limit')).toBe(false);
    expect(firstListReq!.searchParams.has('cursor')).toBe(false);

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Nhóm cơ');

    expect(screen.getByRole('columnheader', { name: 'Mã' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tên' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Vùng cơ thể' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Khoá heatmap' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Phục hồi' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thứ tự' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toBeInTheDocument();

    // Hàng "Lưng" có "Thân trên", "48 giờ"
    const backRow = view.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${BACK_MUSCLE_NODE.id}"]`,
    );
    expect(backRow).not.toBeNull();
    expect(within(backRow!).getByText('back')).toBeInTheDocument();
    expect(within(backRow!).getByText('Thân trên')).toBeInTheDocument();
    expect(within(backRow!).getByText('48 giờ')).toBeInTheDocument();

    // Hàng "Ngực" không có nút mở rộng (Ant Table chỉ đặt placeholder ant-table-row-expand-icon-spaced)
    const chestRow = view.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${CHEST_MUSCLE_NODE.id}"]`,
    );
    expect(chestRow).not.toBeNull();
    expect(
      chestRow!.querySelector(
        'button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
      ),
    ).toBeNull();

    // Mở rộng hàng "Lưng" → thấy "Lưng xô" (khoá "lats", "60 giờ", cột vùng "—") và "Lưng giữa"
    const backExpandBtn = backRow!.querySelector<HTMLButtonElement>(
      'button.ant-table-row-expand-icon:not(.ant-table-row-expand-icon-spaced)',
    );
    expect(backExpandBtn).not.toBeNull();
    await view.user.click(backExpandBtn!);

    expect(await screen.findByText('Lưng xô')).toBeInTheDocument();
    expect(screen.getByText('Lưng giữa')).toBeInTheDocument();

    const latsRow = view.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${LATS_MUSCLE_NODE.id}"]`,
    );
    expect(latsRow).not.toBeNull();
    const latsCells = within(latsRow!).getAllByRole('cell');
    expect(within(latsCells[2]).getByText('—')).toBeInTheDocument();
    expect(within(latsCells[3]).getByText('lats')).toBeInTheDocument();
    expect(within(latsCells[4]).getByText('60 giờ')).toBeInTheDocument();

    // Không có nút phân trang cursor
    expect(screen.queryByRole('button', { name: /Trang trước/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Trang sau/ })).toBeNull();
    expect(view.container.querySelector('.ant-pagination')).toBeNull();
    view.unmount();

    // (b) Lỗi 500 -> ErrorState có "Thử lại" -> bấm thì hiện dữ liệu
    let listAttempt = 0;
    const { handlers: retryHandlers } = muscleGroupHandlers({
      list: () => {
        listAttempt += 1;
        if (listAttempt === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi hệ thống'), { status: 500 });
        }
        return HttpResponse.json(page(MUSCLE_GROUP_TREE_FIXTURE));
      },
    });
    server.use(...retryHandlers);

    const errorView = renderMuscleGroupsRoute();
    const retryBtn = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(listAttempt).toBe(1);

    await errorView.user.click(retryBtn);
    expect(await screen.findByText('Lưng')).toBeInTheDocument();
    expect(listAttempt).toBe(2);
    errorView.unmount();

    // (c) Trạng thái rỗng: "Chưa có nhóm cơ nào"
    const { handlers: emptyHandlers } = muscleGroupHandlers({
      list: () => HttpResponse.json(page([], null)),
    });
    server.use(...emptyHandlers);

    const emptyView = renderMuscleGroupsRoute();
    expect(await screen.findByText('Chưa có nhóm cơ nào')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    emptyView.unmount();
  });

  it('ADMCR-11 (a) tạo nhóm cơ gốc với giá trị mặc định Giờ phục hồi 48, Thứ tự 0', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        create: async ({ request }) => {
          const payload = (await request.clone().json()) as Record<string, unknown>;
          return HttpResponse.json(
            {
              ...BACK_MUSCLE_ADMIN,
              id: 99,
              code: String(payload.code),
              name: String(payload.name),
            },
            { status: 201, headers: { Location: '/api/v1/muscle-groups/99' } },
          );
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();
    const initialListCount = countMuscleGroupListRequests(recorder);

    // Mở Drawer tạo mới: kiểm mặc định Giờ phục hồi 48, Thứ tự 0
    await user.click(await screen.findByRole('button', { name: /Thêm nhóm cơ/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Thêm nhóm cơ')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Giờ phục hồi')).toHaveValue('48');
    expect(within(dialog).getByLabelText('Thứ tự hiển thị')).toHaveValue('0');
    expect(within(dialog).getByRole('button', { name: 'Lưu' })).toBeEnabled();

    await user.click(within(dialog).getByLabelText('Nhóm gốc'));
    await pasteInto(user, within(dialog).getByLabelText('Mã'), 'test_neck_root');
    await pasteInto(user, within(dialog).getByLabelText('Tên'), 'Cổ');
    await user.click(within(dialog).getByLabelText('Vùng cơ thể'));
    await user.click(await screen.findByTitle('Thân trên'));

    const recoveryInput = within(dialog).getByLabelText('Giờ phục hồi');
    await user.clear(recoveryInput);
    await user.type(recoveryInput, '36');

    const orderInput = within(dialog).getByLabelText('Thứ tự hiển thị');
    await user.clear(orderInput);
    await user.type(orderInput, '10');

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Đã thêm nhóm cơ/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(countMuscleGroupListRequests(recorder)).toBeGreaterThan(initialListCount);
    });

    expect(recorder.count('POST', '/muscle-groups')).toBe(1);
    const postRootReq = recorder.last('POST', '/muscle-groups');
    expect(postRootReq!.body).toEqual({
      code: 'test_neck_root',
      name: 'Cổ',
      body_region_id: 1,
      base_recovery_hours: 36,
      display_order: 10,
    });
    expect(postRootReq!.body).not.toHaveProperty('parent_id');
  });

  it('ADMCR-11 (b) tạo nhóm cơ con ẩn Vùng cơ thể, gửi parent_id và khoá heatmap', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        create: async ({ request }) => {
          const payload = (await request.clone().json()) as Record<string, unknown>;
          return HttpResponse.json(
            {
              ...BACK_MUSCLE_ADMIN,
              id: 99,
              code: String(payload.code),
              name: String(payload.name),
            },
            { status: 201, headers: { Location: '/api/v1/muscle-groups/99' } },
          );
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();
    const initialListCount = countMuscleGroupListRequests(recorder);

    await user.click(await screen.findByRole('button', { name: /Thêm nhóm cơ/ }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByLabelText('Nhóm con'));

    expect(within(dialog).queryByLabelText('Vùng cơ thể')).toBeNull();
    expect(within(dialog).getByLabelText('Nhóm cha')).toBeInTheDocument();

    await pasteInto(user, within(dialog).getByLabelText('Mã'), 'test_neck_front');
    await pasteInto(user, within(dialog).getByLabelText('Tên'), 'Cơ cổ trước');
    await user.click(within(dialog).getByLabelText('Nhóm cha'));
    await user.click(await screen.findByTitle('Lưng'));
    await pasteInto(user, within(dialog).getByLabelText('Khoá vùng heatmap'), 'test_neck_front');

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Đã thêm nhóm cơ "Cơ cổ trước"/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(countMuscleGroupListRequests(recorder)).toBeGreaterThan(initialListCount);
    });

    expect(recorder.count('POST', '/muscle-groups')).toBe(1);
    const postChildReq = recorder.last('POST', '/muscle-groups');
    expect(postChildReq!.body).toEqual({
      code: 'test_neck_front',
      name: 'Cơ cổ trước',
      parent_id: 2,
      heatmap_region_key: 'test_neck_front',
      base_recovery_hours: 48,
      display_order: 0,
    });
    expect(postChildReq!.body).not.toHaveProperty('body_region_id');
  });

  it('ADMCR-11 (c) giờ phục hồi ngoài 12–168 báo lỗi và không gửi request', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers({}, recorder);
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Thêm nhóm cơ/ }));
    const dialog = await screen.findByRole('dialog');
    await pasteInto(user, within(dialog).getByLabelText('Mã'), 'test_bad_recovery');
    await pasteInto(user, within(dialog).getByLabelText('Tên'), 'Cơ thử nghiệm');
    await user.click(within(dialog).getByLabelText('Vùng cơ thể'));
    await user.click(await screen.findByTitle('Thân trên'));

    const recoveryInput = within(dialog).getByLabelText('Giờ phục hồi');
    await user.clear(recoveryInput);
    await user.type(recoveryInput, '6');

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(dialog).findByText(/12.*168/)).toBeInTheDocument();
    expect(recorder.count('POST', '/muscle-groups')).toBe(0);
  });

  it('ADMCR-12 (a) sửa nhóm cơ đổi loại nút sang Nhóm gốc gửi đủ cặp parent_id và body_region_id', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        update: () =>
          HttpResponse.json({
            ...LATS_MUSCLE_ADMIN,
            parent_id: null,
            body_region: { id: 1, code: 'upper_body', name: 'Thân trên' },
          }),
      },
      recorder,
    );
    server.use(...handlers);

    const view = renderMuscleGroupsRoute();
    const { user } = view;
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    // Mở rộng "Lưng" để thấy "Lưng xô"
    const backRow = view.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${BACK_MUSCLE_NODE.id}"]`,
    );
    await user.click(backRow!.querySelector<HTMLButtonElement>('button.ant-table-row-expand-icon')!);
    expect(await screen.findByText('Lưng xô')).toBeInTheDocument();

    // Sửa "Lưng xô" (id=7) → chuyển sang "Nhóm gốc", chọn "Thân trên", Lưu
    await user.click(await screen.findByRole('button', { name: 'Sửa nhóm cơ Lưng xô' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sửa nhóm cơ')).toBeInTheDocument();

    await waitFor(() => {
      expect(within(dialog).getByLabelText('Tên')).toHaveValue('Lưng xô');
    });
    expect(recorder.count('GET', '/muscle-groups/7')).toBe(1);

    await user.click(within(dialog).getByLabelText('Nhóm gốc'));
    expect(within(dialog).queryByLabelText('Nhóm cha')).toBeNull();
    await user.click(within(dialog).getByLabelText('Vùng cơ thể'));
    await user.click(await screen.findByTitle('Thân trên'));

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Đã cập nhật nhóm cơ/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    expect(recorder.count('PATCH', '/muscle-groups/7')).toBe(1);
    const patchReq = recorder.last('PATCH', '/muscle-groups/7');
    expect(patchReq!.body).toEqual({
      parent_id: null,
      body_region_id: 1,
    });
    expect(patchReq!.body).not.toHaveProperty('code');
    expect(patchReq!.body).not.toHaveProperty('name');
  });

  it('ADMCR-12 (b) sửa nhóm cơ loại chính nó cùng hậu duệ khỏi danh sách Nhóm cha', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers({}, recorder);
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    // Sửa "Lưng" (id=2) → chuyển sang "Nhóm con", mở danh sách Nhóm cha
    await user.click(await screen.findByRole('button', { name: 'Sửa nhóm cơ Lưng' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(dialog).getByLabelText('Tên')).toHaveValue('Lưng');
    });
    expect(recorder.count('GET', '/muscle-groups/2')).toBe(1);

    await user.click(within(dialog).getByLabelText('Nhóm con'));
    await user.click(within(dialog).getByLabelText('Nhóm cha'));

    await screen.findByTitle('Ngực');
    const dropdown = document.querySelector<HTMLElement>(
      '.ant-select-dropdown:not(.ant-select-dropdown-hidden)',
    );
    expect(dropdown).not.toBeNull();
    const optionTexts = Array.from(
      dropdown!.querySelectorAll<HTMLElement>('.ant-select-item-option'),
    ).map((option) => option.textContent?.trim());

    expect(optionTexts).toContain('Ngực');
    expect(optionTexts).not.toContain('Lưng');
    expect(optionTexts).not.toContain('Lưng xô');
    expect(optionTexts).not.toContain(UPPER_BACK_MUSCLE_NODE.name);
  });

  it('ADMCR-13 (a) xử lý lỗi form nhóm cơ 422 validation_error dưới ô Nhóm cha', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        update: () =>
          HttpResponse.json(
            apiError('validation_error', 'Dữ liệu không hợp lệ', [
              { field: 'parent_id', message: 'Không được tạo chu trình', code: 'value_error' },
            ]),
            { status: 422 },
          ),
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    // PATCH /muscle-groups/2 trả 422 validation_error cho parent_id
    await user.click(await screen.findByRole('button', { name: 'Sửa nhóm cơ Lưng' }));
    const editDialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(within(editDialog).getByLabelText('Tên')).toHaveValue('Lưng');
    });

    await user.click(within(editDialog).getByLabelText('Nhóm con'));
    await user.click(within(editDialog).getByLabelText('Nhóm cha'));
    await user.click(await screen.findByTitle('Ngực'));
    await user.click(within(editDialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(editDialog).findByText('Không được tạo chu trình')).toBeInTheDocument();
    expect(within(editDialog).getByLabelText('Tên')).toHaveValue('Lưng');
    expect(within(editDialog).getByLabelText('Nhóm con')).toBeChecked();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/Đã cập nhật nhóm cơ/)).toBeNull();

    // Đóng Drawer (có thay đổi chưa lưu nên hỏi xác nhận)
    await user.click(within(editDialog).getByRole('button', { name: 'Huỷ' }));
    await user.click(await screen.findByRole('button', { name: 'Bỏ thay đổi' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });

  it('ADMCR-13 (b) xử lý lỗi form nhóm cơ 409 conflict hiện Alert', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        create: () =>
          HttpResponse.json(apiError('conflict', 'Trùng mã nhóm cơ hoặc khoá heatmap'), {
            status: 409,
          }),
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Lưng')).toBeInTheDocument();

    // POST /muscle-groups trả 409 conflict -> Alert role="alert", Drawer vẫn mở, không message.success
    await user.click(await screen.findByRole('button', { name: /Thêm nhóm cơ/ }));
    const createDialog = await screen.findByRole('dialog');
    await pasteInto(user, within(createDialog).getByLabelText('Mã'), 'back');
    await pasteInto(user, within(createDialog).getByLabelText('Tên'), 'Lưng trùng');
    await user.click(within(createDialog).getByLabelText('Vùng cơ thể'));
    await user.click(await screen.findByTitle('Thân trên'));
    await user.click(within(createDialog).getByRole('button', { name: 'Lưu' }));

    const conflictAlert = await within(createDialog).findByRole('alert');
    expect(conflictAlert).toHaveTextContent('Mã nhóm cơ hoặc khoá vùng heatmap đã tồn tại');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/Đã thêm nhóm cơ/)).toBeNull();
  });

  it('ADMCR-14 xoá cứng nhóm cơ có xác nhận (Escape huỷ, 204 thành công) và 409 nêu đủ 4 nguồn tham chiếu', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        remove: ({ params }) => {
          if (Number(params.id) === BACK_MUSCLE_NODE.id) {
            return HttpResponse.json(apiError('conflict', 'Nhóm cơ đang được tham chiếu'), {
              status: 409,
            });
          }
          return new HttpResponse(null, { status: 204 });
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Ngực')).toBeInTheDocument();

    // (a) Xoá "Ngực": mở hộp xác nhận -> Escape (0 DELETE) -> mở lại và xác nhận (204)
    const deleteChestBtn = await screen.findByRole('button', { name: 'Xoá nhóm cơ Ngực' });
    await user.click(deleteChestBtn);

    expect(recorder.count('DELETE', '/muscle-groups/1')).toBe(0);
    const confirmDialog1 = await screen.findByRole('dialog');
    expect(confirmDialog1).toHaveTextContent('Ngực');
    expect(confirmDialog1).toHaveTextContent(/xoá vĩnh viễn/i);

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(recorder.count('DELETE', '/muscle-groups/1')).toBe(0);

    const listCountBeforeDelete = countMuscleGroupListRequests(recorder);
    await user.click(deleteChestBtn);
    const confirmDialog2 = await screen.findByRole('dialog');
    await user.click(within(confirmDialog2).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText(/Đã xoá nhóm cơ "Ngực"/)).toBeInTheDocument();
    expect(recorder.count('DELETE', '/muscle-groups/1')).toBe(1);
    await waitFor(() => {
      expect(countMuscleGroupListRequests(recorder)).toBeGreaterThan(listCountBeforeDelete);
    });

    // (b) Xoá "Lưng" -> 409 conflict: Alert role="alert" nêu đủ 4 nguồn tham chiếu, hàng "Lưng" vẫn còn
    const deleteBackBtn = await screen.findByRole('button', { name: 'Xoá nhóm cơ Lưng' });
    await user.click(deleteBackBtn);
    const confirmDialog3 = await screen.findByRole('dialog');
    expect(confirmDialog3).toHaveTextContent('Lưng');
    expect(confirmDialog3).toHaveTextContent(/xoá vĩnh viễn/i);
    await user.click(within(confirmDialog3).getByRole('button', { name: 'Xoá' }));

    const conflictAlert = await screen.findByRole('alert');
    expect(conflictAlert).toHaveTextContent('Không thể xoá nhóm cơ Lưng');
    expect(conflictAlert).toHaveTextContent('nhóm cơ con');
    expect(conflictAlert).toHaveTextContent('bài tập');
    expect(conflictAlert).toHaveTextContent('dự đoán phục hồi');
    expect(conflictAlert).toHaveTextContent('báo cáo đau cơ');
    expect(screen.getByText('Lưng')).toBeInTheDocument();
    expect(screen.queryByText(/Đã xoá nhóm cơ "Lưng"/)).toBeNull();
  });

  it('hiển thị trang không có quyền khi GET /muscle-groups trả 403 permission_denied', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = muscleGroupHandlers({
      list: () =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền muscle_group:manage'), {
          status: 403,
        }),
    });
    server.use(...handlers);

    renderMuscleGroupsRoute();
    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('xử lý 404 not_found khi mở sửa nhóm cơ đã bị xoá: hiện thông báo, đóng Drawer và tải lại cây', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = muscleGroupHandlers(
      {
        detail: () =>
          HttpResponse.json(apiError('not_found', 'Không tìm thấy nhóm cơ'), { status: 404 }),
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderMuscleGroupsRoute();
    expect(await screen.findByText('Ngực')).toBeInTheDocument();
    const listBeforeEdit = countMuscleGroupListRequests(recorder);

    await user.click(await screen.findByRole('button', { name: 'Sửa nhóm cơ Ngực' }));
    expect(await screen.findByText('Nhóm cơ không còn tồn tại')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(countMuscleGroupListRequests(recorder)).toBeGreaterThan(listBeforeEdit);
    });
  });
});
