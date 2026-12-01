/** Kiểm thử trang Thiết bị và Drawer tạo/sửa thiết bị (ADMCR-04 .. ADMCR-09). */
import { screen, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { EquipmentListPage } from '../pages/EquipmentListPage';
import {
  AB_WHEEL_EQUIPMENT,
  CABLE_CROSSOVER_EQUIPMENT,
  EQUIPMENT_FIXTURES,
  page,
} from './fixtures';
import {
  createRequestRecorder,
  equipmentHandlers,
  setupCatalogRefsSession,
} from './handlers';

function renderEquipmentRoute(initialEntry = '/equipment') {
  return renderRouterWithProviders(
    [{ path: '/equipment', element: <EquipmentListPage /> }],
    { initialEntries: [initialEntry] },
  );
}

function countEquipmentListRequests(recorder: ReturnType<typeof createRequestRecorder>): number {
  return recorder.requests.filter(
    (req) => req.method === 'GET' && req.pathname.endsWith('/equipment'),
  ).length;
}

describe('EquipmentListPage & EquipmentFormDrawer', () => {
  it('ADMCR-04 hiển thị đủ 4 trạng thái (loading, lỗi 500 + Thử lại, rỗng, dữ liệu) và đúng cột bảng', async () => {
    setupCatalogRefsSession(EDITOR_ME);

    // (a) Trạng thái đang tải khi MSW treo GET /equipment
    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });
    const recorderA = createRequestRecorder();
    const { handlers: pendingHandlers } = equipmentHandlers(
      {
        list: async () => {
          await pendingPromise;
          return HttpResponse.json(page(EQUIPMENT_FIXTURES));
        },
      },
      recorderA,
    );
    server.use(...pendingHandlers);

    const view = renderEquipmentRoute();
    const loadingIndicator =
      view.container.querySelector('[aria-busy="true"]') ??
      view.container.querySelector('.ant-spin');
    expect(loadingIndicator).not.toBeNull();
    expect(view.container.querySelector('table')).not.toBeNull();
    expect(view.container.querySelector('tr[data-row-key]')).toBeNull();

    // (d) Hoàn tất tải → kiểm request params, 1 h1, cột, tag aliases, ngày, không tổng số
    resolvePending();
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();

    const firstListReq = recorderA.last('GET', '/equipment');
    expect(firstListReq).toBeDefined();
    expect(firstListReq!.searchParams.get('include_aliases')).toBe('true');
    expect(firstListReq!.searchParams.get('limit')).toBe('20');

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Thiết bị');

    expect(screen.getByRole('columnheader', { name: 'Mã' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tên' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Nhóm thiết bị' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Từ đồng nghĩa' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Nhãn AI' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cập nhật' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toBeInTheDocument();

    const cableRow = view.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${CABLE_CROSSOVER_EQUIPMENT.id}"]`,
    );
    expect(cableRow).not.toBeNull();
    const cableCells = within(cableRow!).getAllByRole('cell');
    expect(within(cableRow!).getByText('cable_crossover')).toBeInTheDocument();
    expect(within(cableRow!).getByText('Máy kéo cáp đôi')).toBeInTheDocument();
    expect(within(cableRow!).getByText('Hệ thống cáp')).toBeInTheDocument();
    // Cột Từ đồng nghĩa (index 3) chứa "máy cáp", "tạ cáp"
    expect(within(cableCells[3]).getByText('máy cáp')).toBeInTheDocument();
    expect(within(cableCells[3]).getByText('tạ cáp')).toBeInTheDocument();
    // Cột Nhãn AI (index 4) chứa "cable_crossover_machine"
    expect(within(cableCells[4]).getByText('cable_crossover_machine')).toBeInTheDocument();
    // Ngày định dạng DD/MM/YYYY HH:mm
    expect(
      within(cableRow!).getByText(
        dayjs(CABLE_CROSSOVER_EQUIPMENT.updated_at).format('DD/MM/YYYY HH:mm'),
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(view.container.querySelector('.ant-pagination')).toBeNull();
    view.unmount();

    // (b) Lỗi 500 internal_error -> ErrorState (role="alert") + nút "Thử lại" -> lần 2 trả 200
    let listAttempt = 0;
    const { handlers: retryHandlers } = equipmentHandlers({
      list: () => {
        listAttempt += 1;
        if (listAttempt === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi hệ thống'), { status: 500 });
        }
        return HttpResponse.json(page(EQUIPMENT_FIXTURES));
      },
    });
    server.use(...retryHandlers);

    const errorView = renderEquipmentRoute();
    const retryBtn = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(listAttempt).toBe(1);

    await errorView.user.click(retryBtn);
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    expect(listAttempt).toBe(2);
    errorView.unmount();

    // (c) Trạng thái rỗng: "Chưa có thiết bị nào" kèm nút "Thêm thiết bị"
    const { handlers: emptyHandlers } = equipmentHandlers({
      list: () => HttpResponse.json(page([], null)),
    });
    server.use(...emptyHandlers);

    const emptyView = renderEquipmentRoute();
    expect(await screen.findByText('Chưa có thiết bị nào')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    const emptySection = emptyView.container.querySelector('.ant-empty') as HTMLElement;
    expect(emptySection).not.toBeNull();
    const emptyAddBtn = await within(emptySection).findByRole('button', { name: 'Thêm thiết bị' });
    expect(emptyAddBtn).toBeInTheDocument();
    expect(emptyAddBtn).not.toHaveClass('ant-btn-primary');
  });

  it('ADMCR-05 phân trang cursor Trang sau/Trang trước và lọc nhóm thiết bị đồng bộ URL', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = equipmentHandlers(
      {
        list: ({ request }) => {
          const params = new URL(request.url).searchParams;
          if (params.get('category_id') === '3') {
            return HttpResponse.json(page([CABLE_CROSSOVER_EQUIPMENT], null));
          }
          if (params.get('cursor') === 'cur-eq-2') {
            return HttpResponse.json(page([AB_WHEEL_EQUIPMENT], null));
          }
          return HttpResponse.json(page([CABLE_CROSSOVER_EQUIPMENT], 'cur-eq-2'));
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { router, user } = renderEquipmentRoute('/equipment');
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();

    const prevBtn = screen.getByRole('button', { name: /Trang trước/ });
    const nextBtn = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    // Bấm "Trang sau"
    await user.click(nextBtn);
    expect(await screen.findByText('Con lăn tập bụng')).toBeInTheDocument();
    expect(screen.queryByText('Máy kéo cáp đôi')).toBeNull();
    expect(prevBtn).toBeEnabled();
    expect(nextBtn).toBeDisabled();

    const page2Req = recorder.last('GET', '/equipment');
    expect(page2Req!.searchParams.get('cursor')).toBe('cur-eq-2');
    expect(page2Req!.searchParams.get('include_aliases')).toBe('true');
    expect(page2Req!.searchParams.get('limit')).toBe('20');

    // Bấm "Trang trước"
    await user.click(prevBtn);
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    expect(prevBtn).toBeDisabled();
    expect(nextBtn).toBeEnabled();

    const backToPage1Req = recorder.last('GET', '/equipment');
    expect(backToPage1Req!.searchParams.has('cursor')).toBe(false);

    // Chuyển lại trang 2 trước khi lọc để đảm bảo chọn nhóm cũng reset cursor
    await user.click(nextBtn);
    expect(await screen.findByText('Con lăn tập bụng')).toBeInTheDocument();

    // Chọn bộ lọc "Nhóm thiết bị" = "Hệ thống cáp" (id = 3)
    const countBeforeFilter = recorder.count('GET', '/equipment');
    await user.click(screen.getByLabelText('Nhóm thiết bị'));
    const cableOption = await screen.findByTitle('Hệ thống cáp');
    await user.click(cableOption);

    await waitFor(() => {
      const urlParams = new URLSearchParams(router.state.location.search);
      expect(urlParams.get('category_id')).toBe('3');
      expect(recorder.count('GET', '/equipment')).toBeGreaterThan(countBeforeFilter);
    });

    const filteredReq = recorder.last('GET', '/equipment');
    expect(filteredReq!.searchParams.get('category_id')).toBe('3');
    expect(filteredReq!.searchParams.get('include_aliases')).toBe('true');
    expect(filteredReq!.searchParams.has('cursor')).toBe(false);
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
  });

  it('ADMCR-06 tạo thiết bị trong Drawer: kiểm bắt buộc, chặn gửi đúp khi POST đang treo và gửi đúng body', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    let resolvePost!: () => void;
    const postPromise = new Promise<void>((resolve) => {
      resolvePost = resolve;
    });

    const recorder = createRequestRecorder();
    const { handlers } = equipmentHandlers(
      {
        create: async ({ request }) => {
          const payload = (await request.clone().json()) as Record<string, unknown>;
          await postPromise;
          return HttpResponse.json(
            {
              ...CABLE_CROSSOVER_EQUIPMENT,
              id: 99,
              code: String(payload.code),
              name: String(payload.name),
            },
            { status: 201, headers: { Location: '/api/v1/equipment/99' } },
          );
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderEquipmentRoute();
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();
    const initialListCount = recorder.count('GET', '/equipment');

    const addBtn = await screen.findByRole('button', { name: /Thêm thiết bị/ });
    await user.click(addBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Thêm thiết bị')).toBeInTheDocument();
    const saveBtn = within(dialog).getByRole('button', { name: 'Lưu' });
    expect(saveBtn).toBeEnabled();

    // (a) Bấm Lưu khi form trống -> lỗi dưới Mã, Tên, Nhóm thiết bị; 0 request POST
    await user.click(saveBtn);
    expect(await within(dialog).findByText('Vui lòng nhập mã thiết bị')).toBeInTheDocument();
    expect(within(dialog).getByText('Vui lòng nhập tên thiết bị')).toBeInTheDocument();
    expect(within(dialog).getByText('Vui lòng chọn nhóm thiết bị')).toBeInTheDocument();
    expect(recorder.count('POST', '/equipment')).toBe(0);

    // (b) Nhập dữ liệu hợp lệ và bấm Lưu 2 lần khi POST đang treo
    await user.type(within(dialog).getByLabelText('Mã'), 'test_belt_squat');
    await user.type(within(dialog).getByLabelText('Tên'), '  Máy Squat Đai  ');
    await user.type(within(dialog).getByLabelText('Tên tiếng Anh'), 'Belt Squat');

    await user.click(within(dialog).getByLabelText('Nhóm thiết bị'));
    const machineOption = await screen.findByTitle('Máy tập');
    await user.click(machineOption);

    const synonymsInput = within(dialog).getByLabelText('Từ đồng nghĩa');
    await user.type(synonymsInput, 'Máy squat đai{Enter}');

    const aiLabelsInput = within(dialog).getByLabelText('Nhãn AI');
    await user.type(aiLabelsInput, 'belt_squat_machine{Enter}');

    // Bấm Lưu 2 lần liên tiếp khi POST đang treo
    await user.click(saveBtn);
    await user.click(saveBtn);

    await waitFor(() => {
      expect(recorder.count('POST', '/equipment')).toBe(1);
    });

    resolvePost();

    // Sau 201: message.success, Drawer đóng, GET /equipment được gọi lại
    expect(await screen.findByText(/Đã thêm thiết bị/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(recorder.count('GET', '/equipment')).toBeGreaterThan(initialListCount);
    });

    expect(recorder.count('POST', '/equipment')).toBe(1);
    const postReq = recorder.last('POST', '/equipment');
    expect(postReq!.body).toEqual({
      code: 'test_belt_squat',
      name: 'Máy Squat Đai',
      name_en: 'Belt Squat',
      category_id: 2,
      aliases: [
        { alias: 'máy squat đai', alias_type: 'synonym' },
        { alias: 'belt_squat_machine', alias_type: 'ai_label' },
      ],
    });
    expect(postReq!.body).not.toHaveProperty('image_media_id');
  });

  it('ADMCR-07 sửa thiết bị: gọi GET chi tiết, nạp đúng giá trị và PATCH chỉ gửi field đã đổi', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const recorder = createRequestRecorder();
    const { handlers } = equipmentHandlers({}, recorder);
    server.use(...handlers);

    const { user } = renderEquipmentRoute();
    expect(await screen.findByText('Máy kéo cáp đôi')).toBeInTheDocument();

    const editBtn = await screen.findByRole('button', {
      name: 'Sửa thiết bị Máy kéo cáp đôi',
    });
    await user.click(editBtn);

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Sửa thiết bị')).toBeInTheDocument();

    const nameInput = await within(dialog).findByLabelText('Tên');
    await waitFor(() => {
      expect(nameInput).toHaveValue('Máy kéo cáp đôi');
    });

    expect(recorder.count('GET', '/equipment/9')).toBe(1);
    expect(within(dialog).getByText('máy cáp')).toBeInTheDocument();
    expect(within(dialog).getByText('tạ cáp')).toBeInTheDocument();
    expect(within(dialog).getByText('cable_crossover_machine')).toBeInTheDocument();

    // Đổi Tên và thêm từ đồng nghĩa "cáp đôi"
    await user.clear(nameInput);
    await user.type(nameInput, 'Máy kéo cáp đôi (sửa)');

    const synonymsInput = within(dialog).getByLabelText('Từ đồng nghĩa');
    await user.type(synonymsInput, 'cáp đôi{Enter}');

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText(/Đã cập nhật thiết bị/)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    expect(recorder.count('PATCH', '/equipment/9')).toBe(1);
    const patchReq = recorder.last('PATCH', '/equipment/9');
    expect(patchReq!.body).toEqual({
      name: 'Máy kéo cáp đôi (sửa)',
      aliases: [
        { alias: 'máy cáp', alias_type: 'synonym' },
        { alias: 'tạ cáp', alias_type: 'synonym' },
        { alias: 'cáp đôi', alias_type: 'synonym' },
        { alias: 'cable_crossover_machine', alias_type: 'ai_label' },
      ],
    });
    expect(Object.keys(patchReq!.body as Record<string, unknown>).sort()).toEqual([
      'aliases',
      'name',
    ]);
  });

  it('ADMCR-08 xử lý lỗi form thiết bị: 422 validation_error đổ đúng ô, 409 conflict hiện Alert, 404 khi mở sửa', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    let postCall = 0;
    const recorder = createRequestRecorder();
    const { handlers } = equipmentHandlers(
      {
        create: () => {
          postCall += 1;
          if (postCall === 1) {
            return HttpResponse.json(
              apiError('validation_error', 'Dữ liệu không hợp lệ', [
                { field: 'code', message: 'Mã không đúng định dạng', code: 'value_error' },
                { field: 'aliases', message: 'Không được trùng alias', code: 'value_error' },
              ]),
              { status: 422 },
            );
          }
          return HttpResponse.json(apiError('conflict', 'Trùng mã thiết bị'), { status: 409 });
        },
        detail: ({ params }) => {
          if (Number(params.id) === AB_WHEEL_EQUIPMENT.id) {
            return HttpResponse.json(apiError('not_found', 'Không tìm thấy thiết bị'), {
              status: 404,
            });
          }
          return HttpResponse.json(CABLE_CROSSOVER_EQUIPMENT);
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderEquipmentRoute();
    expect(await screen.findByText('Con lăn tập bụng')).toBeInTheDocument();

    // (a) 422 validation_error
    await user.click(await screen.findByRole('button', { name: /Thêm thiết bị/ }));
    const dialog = await screen.findByRole('dialog');
    const codeInput = within(dialog).getByLabelText('Mã');
    const nameInput = within(dialog).getByLabelText('Tên');

    await user.type(codeInput, 'test_eq');
    await user.type(nameInput, 'Thiết bị thử');
    await user.click(within(dialog).getByLabelText('Nhóm thiết bị'));
    await user.click(await screen.findByTitle('Máy tập'));

    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));

    expect(await within(dialog).findByText('Mã không đúng định dạng')).toBeInTheDocument();
    expect(within(dialog).getByText('Không được trùng alias')).toBeInTheDocument();
    expect(codeInput).toHaveValue('test_eq');
    expect(nameInput).toHaveValue('Thiết bị thử');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    // (b) 409 conflict -> Alert role="alert", Drawer vẫn mở, không có message.success
    await user.click(within(dialog).getByRole('button', { name: 'Lưu' }));
    const conflictAlert = await within(dialog).findByRole('alert');
    expect(conflictAlert).toHaveTextContent('đã được dùng cho thiết bị khác');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByText(/Đã thêm thiết bị/)).toBeNull();

    // Đóng Drawer (đã sửa form nên hỏi xác nhận đóng)
    await user.click(within(dialog).getByRole('button', { name: 'Huỷ' }));
    const discardBtn = await screen.findByRole('button', { name: 'Bỏ thay đổi' });
    await user.click(discardBtn);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    // (c) Bấm sửa ab_wheel, GET /equipment/27 trả 404 not_found -> thông báo, Drawer đóng, refetch list
    const listCountBeforeEdit = countEquipmentListRequests(recorder);
    const editAbWheelBtn = await screen.findByRole('button', {
      name: 'Sửa thiết bị Con lăn tập bụng',
    });
    await user.click(editAbWheelBtn);

    expect(await screen.findByText('Thiết bị không còn tồn tại')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(countEquipmentListRequests(recorder)).toBeGreaterThan(listCountBeforeEdit);
    });
  });

  it('ADMCR-09 xoá mềm thiết bị có xác nhận: Escape huỷ, xác nhận gọi DELETE 204, và xử lý 404', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    let deleteAttempt = 0;
    const recorder = createRequestRecorder();
    const { handlers } = equipmentHandlers(
      {
        remove: () => {
          deleteAttempt += 1;
          if (deleteAttempt === 1) {
            return new HttpResponse(null, { status: 204 });
          }
          return HttpResponse.json(apiError('not_found', 'Không tìm thấy thiết bị'), {
            status: 404,
          });
        },
      },
      recorder,
    );
    server.use(...handlers);

    const { user } = renderEquipmentRoute();
    expect(await screen.findByText('Con lăn tập bụng')).toBeInTheDocument();

    const deleteBtn = await screen.findByRole('button', {
      name: 'Xoá thiết bị Con lăn tập bụng',
    });
    await user.click(deleteBtn);

    // Chưa gọi DELETE khi mới bấm nút; hộp xác nhận nêu tên + hậu quả
    expect(recorder.count('DELETE', '/equipment/27')).toBe(0);
    const confirmDialog = await screen.findByRole('dialog');
    expect(confirmDialog).toHaveTextContent('Con lăn tập bụng');
    expect(confirmDialog).toHaveTextContent(/ẩn khỏi Wiki|xoá mềm/i);

    // (a) Nhấn Escape -> đóng hộp thoại, 0 request DELETE
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(recorder.count('DELETE', '/equipment/27')).toBe(0);

    // (b) Mở lại và xác nhận -> DELETE /equipment/27 gọi đúng 1 lần, message.success, refetch bảng
    const listBeforeDelete = recorder.count('GET', '/equipment');
    await user.click(deleteBtn);
    const dialog2 = await screen.findByRole('dialog');
    await user.click(within(dialog2).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText(/Đã xoá thiết bị/)).toBeInTheDocument();
    expect(recorder.count('DELETE', '/equipment/27')).toBe(1);
    await waitFor(() => {
      expect(recorder.count('GET', '/equipment')).toBeGreaterThan(listBeforeDelete);
    });

    // (c) Lặp lại khi DELETE trả 404 not_found -> hiện "Thiết bị không còn tồn tại" và tải lại bảng
    const listBefore404 = recorder.count('GET', '/equipment');
    await user.click(deleteBtn);
    const dialog3 = await screen.findByRole('dialog');
    await user.click(within(dialog3).getByRole('button', { name: 'Xoá' }));

    expect(await screen.findByText('Thiết bị không còn tồn tại')).toBeInTheDocument();
    await waitFor(() => {
      expect(recorder.count('GET', '/equipment')).toBeGreaterThan(listBefore404);
    });
  });

  it('hiển thị trang không có quyền khi GET /equipment trả 403 permission_denied', async () => {
    setupCatalogRefsSession(EDITOR_ME);
    const { handlers } = equipmentHandlers({
      list: () =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền equipment:manage'), {
          status: 403,
        }),
    });
    server.use(...handlers);

    renderEquipmentRoute();
    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });
});
