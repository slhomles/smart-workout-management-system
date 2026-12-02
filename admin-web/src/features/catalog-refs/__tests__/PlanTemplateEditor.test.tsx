/** Kiểm thử trang tạo/sửa giáo án mẫu PlanTemplateEditorPage (ADMCR-17 .. ADMCR-20). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { message } from 'antd';
import { HttpResponse } from 'msw';
import { afterEach, describe, expect, it } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { PlanTemplateEditorPage } from '../pages/PlanTemplateEditorPage';
import {
  PLAN_ACTIVE_DETAIL,
  PLAN_ACTIVE_ID,
  PLAN_DRAFT_DETAIL,
  PLAN_DRAFT_ID,
} from './fixtures';
import {
  createRequestRecorder,
  lookupHandlers,
  planTemplateHandlers,
  setupCatalogRefsSession,
} from './handlers';

const CREATED_PLAN_ID = '5eed1000-0000-4000-8000-000000000099';
const MISSING_PLAN_ID = '5eed1000-0000-4000-8000-0000000000ff';

function renderPlanEditorRoutes(initialEntry: string) {
  return renderRouterWithProviders(
    [
      { path: '/plan-templates', element: <div>Danh sách giáo án mẫu</div> },
      { path: '/plan-templates/new', element: <PlanTemplateEditorPage /> },
      { path: '/plan-templates/:templateId/edit', element: <PlanTemplateEditorPage /> },
    ],
    { initialEntries: [initialEntry] },
  );
}

function getDaySection(container: HTMLElement, dayNo: number): HTMLElement {
  const el = container.querySelector<HTMLElement>(`section[aria-label="Buổi ${dayNo}"]`);
  if (!el) throw new Error(`Không tìm thấy khối Buổi ${dayNo}`);
  return el;
}

function getExerciseGroup(daySection: HTMLElement, exNo: number, dayNo: number): HTMLElement {
  const el = daySection.querySelector<HTMLElement>(
    `[role="group"][aria-label="Bài ${exNo} của buổi ${dayNo}"]`,
  );
  if (!el) throw new Error(`Không tìm thấy Bài ${exNo} của buổi ${dayNo}`);
  return el;
}

function getSubmitButton(container: HTMLElement): HTMLButtonElement {
  const btn = container.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!btn) throw new Error('Không tìm thấy nút submit');
  return btn;
}

function getButtonByAriaLabel(root: ParentNode, ariaLabel: string): HTMLButtonElement {
  const btn = root.querySelector<HTMLButtonElement>(`button[aria-label="${ariaLabel}"]`);
  if (!btn) throw new Error(`Không tìm thấy nút aria-label="${ariaLabel}"`);
  return btn;
}

function fillInput(input: HTMLElement, value: string): void {
  fireEvent.change(input, { target: { value } });
}

async function selectAntOption(selectInput: HTMLElement, optionLabel: string): Promise<void> {
  fireEvent.mouseDown(selectInput);
  const options = await screen.findAllByTitle(optionLabel);
  const target =
    options.find((el) => el.classList.contains('ant-select-item-option')) ??
    options[options.length - 1];
  fireEvent.click(target);
}

async function searchAndSelectExercise(
  selectInput: HTMLElement,
  query: string,
  optionLabel: string,
): Promise<void> {
  fireEvent.mouseDown(selectInput);
  fireEvent.change(selectInput, { target: { value: query } });
  const options = await screen.findAllByTitle(optionLabel);
  const target =
    options.find((el) => el.classList.contains('ant-select-item-option')) ??
    options[options.length - 1];
  fireEvent.click(target);
}

function setupDefaultEditorHandlers(
  planOverrides: Parameters<typeof planTemplateHandlers>[0] = {},
  lookupOverrides: Parameters<typeof lookupHandlers>[0] = {},
) {
  setupCatalogRefsSession(EDITOR_ME);
  const recorder = createRequestRecorder();
  const pt = planTemplateHandlers(planOverrides, recorder);
  const lk = lookupHandlers(lookupOverrides, recorder);
  server.use(...pt.handlers, ...lk.handlers);
  return recorder;
}

async function fillMinimalValidCreateForm(container: HTMLElement) {
  fillInput(await screen.findByLabelText('Tên'), 'Giáo án kiểm thử');
  const day1 = getDaySection(container, 1);
  fillInput(within(day1).getByLabelText('Tên buổi'), 'Buổi đầu');
  const ex1 = getExerciseGroup(day1, 1, 1);
  await searchAndSelectExercise(within(ex1).getByLabelText('Bài tập'), 'plank', 'Plank');
  fillInput(within(ex1).getByLabelText('Số hiệp'), '3');
  fillInput(within(ex1).getByLabelText('Thời gian mỗi hiệp'), '45');
}

describe('PlanTemplateEditorPage', () => {
  afterEach(() => {
    message.destroy();
  });

  it('ADMCR-17 (a) hiển thị mặc định trang tạo mới và tìm bài tập debounce với q=chèo, limit=20', async () => {
    const recorder = setupDefaultEditorHandlers();
    const { container } = renderPlanEditorRoutes('/plan-templates/new');

    await screen.findByLabelText('Tên');
    const headings = container.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Thêm giáo án mẫu');

    expect(screen.getByText('Nháp')).toBeInTheDocument();
    const submitBtn = getSubmitButton(container);
    expect(submitBtn).toHaveTextContent('Tạo giáo án mẫu');
    expect(submitBtn).toBeEnabled();

    const day1 = getDaySection(container, 1);
    const ex1 = getExerciseGroup(day1, 1, 1);
    const exerciseInput = within(ex1).getByLabelText('Bài tập');
    fireEvent.mouseDown(exerciseInput);
    fireEvent.change(exerciseInput, { target: { value: 'chèo' } });

    expect(await screen.findByTitle('Chèo tạ đơn một tay')).toBeInTheDocument();

    const searchReq = recorder.requests.find(
      (req) =>
        req.method === 'GET' &&
        req.pathname.endsWith('/exercises') &&
        req.searchParams.get('q') === 'chèo',
    );
    expect(searchReq).toBeDefined();
    expect(searchReq!.searchParams.get('limit')).toBe('20');
  });

  it('ADMCR-17 (b) tạo giáo án mẫu 2 buổi đầy đủ, chặn gửi trùng khi POST treo và điều hướng tới trang sửa', async () => {
    let resolveCreate!: () => void;
    const pendingCreate = new Promise<void>((resolve) => {
      resolveCreate = resolve;
    });

    const createdDetail = {
      ...PLAN_DRAFT_DETAIL,
      id: CREATED_PLAN_ID,
      name: 'Giáo án test 2 buổi',
    };
    const recorder = setupDefaultEditorHandlers({
      create: async () => {
        await pendingCreate;
        return HttpResponse.json(createdDetail, {
          status: 201,
          headers: { Location: `/api/v1/plan-templates/${CREATED_PLAN_ID}` },
        });
      },
      detail: ({ params }) => {
        if (String(params.id) === CREATED_PLAN_ID) {
          return HttpResponse.json(createdDetail);
        }
        return HttpResponse.json(apiError('not_found', 'Không tìm thấy giáo án mẫu'), {
          status: 404,
        });
      },
    });

    const { container, router } = renderPlanEditorRoutes('/plan-templates/new');

    fillInput(await screen.findByLabelText('Tên'), '  Giáo án test 2 buổi  ');
    await selectAntOption(screen.getByLabelText('Mục tiêu'), 'Tăng cơ');
    await selectAntOption(screen.getByLabelText('Độ khó'), 'Cơ bản');
    fillInput(screen.getByLabelText('Số tuần'), '6');

    // Buổi 1: Kéo lưng + Chèo tạ đơn một tay
    const day1 = getDaySection(container, 1);
    fillInput(within(day1).getByLabelText('Tên buổi'), 'Kéo lưng');
    const ex1 = getExerciseGroup(day1, 1, 1);
    await searchAndSelectExercise(
      within(ex1).getByLabelText('Bài tập'),
      'chèo',
      'Chèo tạ đơn một tay',
    );
    fillInput(within(ex1).getByLabelText('Số hiệp'), '3');
    fillInput(within(ex1).getByLabelText('Rep tối thiểu'), '8');
    fillInput(within(ex1).getByLabelText('Rep tối đa'), '10');
    fillInput(within(ex1).getByLabelText('Mức tạ'), '15');
    fillInput(within(ex1).getByLabelText('RPE'), '8');
    fillInput(within(ex1).getByLabelText('Nghỉ'), '90');
    fillInput(within(ex1).getByLabelText('Hạ'), '3');
    fillInput(within(ex1).getByLabelText('Dừng dưới'), '1');
    fillInput(within(ex1).getByLabelText('Đẩy'), '1');
    fillInput(within(ex1).getByLabelText('Dừng trên'), '0');

    // Thêm buổi 2: Core + Plank
    fireEvent.click(screen.getByText('Thêm buổi'));
    await waitFor(() => {
      expect(container.querySelector('section[aria-label="Buổi 2"]')).not.toBeNull();
    });
    const day2 = getDaySection(container, 2);
    fillInput(within(day2).getByLabelText('Tên buổi'), 'Core');
    const ex2 = getExerciseGroup(day2, 1, 2);
    await searchAndSelectExercise(within(ex2).getByLabelText('Bài tập'), 'plank', 'Plank');
    fillInput(within(ex2).getByLabelText('Số hiệp'), '3');
    fillInput(within(ex2).getByLabelText('Thời gian mỗi hiệp'), '45');

    // Bấm gửi 2 lần khi POST đang treo
    const submitBtn = getSubmitButton(container);
    fireEvent.click(submitBtn);
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(recorder.count('POST', '/plan-templates')).toBe(1);
    });

    resolveCreate();

    expect(await screen.findByText(/Đã tạo giáo án mẫu/)).toBeInTheDocument();
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/plan-templates/${CREATED_PLAN_ID}/edit`);
    });

    expect(recorder.count('POST', '/plan-templates')).toBe(1);
    const postReq = recorder.last('POST', '/plan-templates');
    expect(postReq!.body).toEqual({
      name: 'Giáo án test 2 buổi',
      goal_type_id: 2,
      difficulty_level_id: 1,
      duration_weeks: 6,
      status: 'draft',
      days: [
        {
          name: 'Kéo lưng',
          exercises: [
            {
              exercise_id: 10,
              target_sets: 3,
              target_reps_min: 8,
              target_reps_max: 10,
              target_weight_kg: 15,
              target_rpe: 8,
              rest_seconds: 90,
              tempo_eccentric_s: 3,
              tempo_pause_bottom_s: 1,
              tempo_concentric_s: 1,
              tempo_pause_top_s: 0,
            },
          ],
        },
        {
          name: 'Core',
          exercises: [
            {
              exercise_id: 40,
              target_sets: 3,
              target_duration_seconds: 45,
            },
          ],
        },
      ],
    });
    const body = postReq!.body as { days: Array<{ exercises: Array<Record<string, unknown>> }> };
    expect(body.days[0]).not.toHaveProperty('day_no');
    expect(body.days[0].exercises[0]).not.toHaveProperty('order_no');
    expect(body.days[1]).not.toHaveProperty('day_no');
    expect(body.days[1].exercises[0]).not.toHaveProperty('order_no');
  });

  it('ADMCR-18 (a1) báo lỗi phía client khi buổi chưa có bài hoặc bài thiếu cả rep tối thiểu lẫn thời gian', async () => {
    const recorder = setupDefaultEditorHandlers();
    const { container } = renderPlanEditorRoutes('/plan-templates/new');

    fillInput(await screen.findByLabelText('Tên'), 'Giáo án kiểm lỗi');
    const day1 = getDaySection(container, 1);
    fillInput(within(day1).getByLabelText('Tên buổi'), 'Buổi 1');

    // Xoá bài duy nhất -> buổi chưa có bài
    fireEvent.click(getButtonByAriaLabel(day1, 'Xoá bài 1 của buổi 1'));
    fireEvent.click(getSubmitButton(container));

    expect(await within(day1).findByText(/ít nhất 1 bài tập/i)).toBeInTheDocument();
    expect(recorder.count('POST', '/plan-templates')).toBe(0);

    // Thêm bài nhưng không nhập rep tối thiểu lẫn thời gian mỗi hiệp
    fireEvent.click(within(day1).getByText('Thêm bài'));
    await waitFor(() => {
      expect(
        day1.querySelector('[role="group"][aria-label="Bài 1 của buổi 1"]'),
      ).not.toBeNull();
    });
    const ex1 = getExerciseGroup(day1, 1, 1);
    await searchAndSelectExercise(within(ex1).getByLabelText('Bài tập'), 'plank', 'Plank');
    fillInput(within(ex1).getByLabelText('Số hiệp'), '3');
    fireEvent.click(getSubmitButton(container));

    expect(
      await within(ex1).findByText(/Cần nhập rep tối thiểu hoặc thời gian mỗi hiệp/i),
    ).toBeInTheDocument();
    expect(recorder.count('POST', '/plan-templates')).toBe(0);
  });

  it('ADMCR-18 (a2) báo lỗi phía client khi Rep tối đa < Rep tối thiểu hoặc chỉ nhập 2/4 ô tempo', async () => {
    const recorder = setupDefaultEditorHandlers();
    const { container } = renderPlanEditorRoutes('/plan-templates/new');

    fillInput(await screen.findByLabelText('Tên'), 'Giáo án kiểm lỗi 2');
    const day1 = getDaySection(container, 1);
    fillInput(within(day1).getByLabelText('Tên buổi'), 'Buổi 1');
    const ex1 = getExerciseGroup(day1, 1, 1);
    await searchAndSelectExercise(within(ex1).getByLabelText('Bài tập'), 'plank', 'Plank');
    fillInput(within(ex1).getByLabelText('Số hiệp'), '3');

    // Rep tối đa 6 < Rep tối thiểu 8
    fillInput(within(ex1).getByLabelText('Rep tối thiểu'), '8');
    fillInput(within(ex1).getByLabelText('Rep tối đa'), '6');
    fireEvent.click(getSubmitButton(container));

    expect(
      await within(ex1).findByText(/Rep tối đa phải lớn hơn hoặc bằng rep tối thiểu/i),
    ).toBeInTheDocument();
    expect(recorder.count('POST', '/plan-templates')).toBe(0);

    // Sửa Rep tối đa hợp lệ, nhập 2/4 ô tempo
    fillInput(within(ex1).getByLabelText('Rep tối đa'), '10');
    fillInput(within(ex1).getByLabelText('Hạ'), '3');
    fillInput(within(ex1).getByLabelText('Dừng dưới'), '1');
    fireEvent.click(getSubmitButton(container));

    expect(
      await within(ex1).findByText(/Tempo phải nhập đủ cả 4 pha hoặc bỏ trống cả 4/i),
    ).toBeInTheDocument();
    expect(recorder.count('POST', '/plan-templates')).toBe(0);
  });

  it('ADMCR-18 (b) đổ lỗi 422 validation_error days.0.name vào ô Tên buổi của Buổi 1 và giữ nguyên dữ liệu', async () => {
    setupDefaultEditorHandlers({
      create: () =>
        HttpResponse.json(
          apiError('validation_error', 'Dữ liệu không hợp lệ', [
            { field: 'days.0.name', message: 'Tên buổi quá dài', code: 'value_error' },
          ]),
          { status: 422 },
        ),
    });

    const { container, router } = renderPlanEditorRoutes('/plan-templates/new');
    await fillMinimalValidCreateForm(container);
    fireEvent.click(getSubmitButton(container));

    const day1 = getDaySection(container, 1);
    expect(await within(day1).findByText('Tên buổi quá dài')).toBeInTheDocument();
    expect(screen.getByLabelText('Tên')).toHaveValue('Giáo án kiểm thử');
    expect(within(day1).getByLabelText('Tên buổi')).toHaveValue('Buổi đầu');
    expect(router.state.location.pathname).toBe('/plan-templates/new');
  });

  it('ADMCR-18 (c) hiện Alert khi POST trả 404 exercise_not_found và không điều hướng', async () => {
    setupDefaultEditorHandlers({
      create: () =>
        HttpResponse.json(apiError('exercise_not_found', 'Bài tập không tồn tại'), {
          status: 404,
        }),
    });

    const { container, router } = renderPlanEditorRoutes('/plan-templates/new');
    await fillMinimalValidCreateForm(container);
    fireEvent.click(getSubmitButton(container));

    const alert = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[role="alert"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(alert).toHaveTextContent('không tồn tại, chưa xuất bản hoặc đã bị xoá');
    expect(router.state.location.pathname).toBe('/plan-templates/new');
  });

  it('ADMCR-19 (a) mở trang sửa, nạp đúng dữ liệu và PATCH chỉ gửi field đã đổi (không có days)', async () => {
    const updatedDetail = {
      ...PLAN_DRAFT_DETAIL,
      name: 'Mẫu mới kích hoạt',
      status: 'active' as const,
    };
    const recorder = setupDefaultEditorHandlers({
      update: () => HttpResponse.json(updatedDetail),
    });

    const { container } = renderPlanEditorRoutes(`/plan-templates/${PLAN_DRAFT_ID}/edit`);

    await screen.findByLabelText('Tên');
    expect(container.querySelector('h1')).toHaveTextContent(PLAN_DRAFT_DETAIL.name);
    expect(recorder.count('GET', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(1);

    const day1 = getDaySection(container, 1);
    expect(within(day1).getByLabelText('Tên buổi')).toHaveValue('Ngày 1');
    const ex1 = getExerciseGroup(day1, 1, 1);
    expect(within(ex1).getByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(within(ex1).getByLabelText('Số hiệp')).toHaveValue('3');
    expect(within(ex1).getByLabelText('Rep tối thiểu')).toHaveValue('8');
    expect(within(ex1).getByLabelText('Rep tối đa')).toHaveValue('10');
    expect(within(ex1).getByLabelText('Mức tạ')).toHaveValue('15');

    fillInput(screen.getByLabelText('Tên'), 'Mẫu mới kích hoạt');
    await selectAntOption(screen.getByLabelText('Trạng thái'), 'Đang áp dụng');

    fireEvent.click(getSubmitButton(container));

    expect(await screen.findByText(/Đã lưu thay đổi giáo án mẫu/)).toBeInTheDocument();
    expect(recorder.count('PATCH', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(1);
    const patchReq = recorder.last('PATCH', `/plan-templates/${PLAN_DRAFT_ID}`);
    expect(patchReq!.body).toEqual({
      name: 'Mẫu mới kích hoạt',
      status: 'active',
    });
    expect(patchReq!.body).not.toHaveProperty('days');

    await waitFor(() => {
      expect(container.querySelector('h1')).toHaveTextContent('Mẫu mới kích hoạt');
    });
    const statusTag = container.querySelector('.ant-tag');
    expect(statusTag).toHaveTextContent('Đang áp dụng');
  });

  it('ADMCR-19 (b) đổi số hiệp bài tập gửi PATCH có đủ cấu trúc days', async () => {
    const updatedDetail = {
      ...PLAN_DRAFT_DETAIL,
      days: [
        {
          ...PLAN_DRAFT_DETAIL.days[0],
          exercises: [
            {
              ...PLAN_DRAFT_DETAIL.days[0].exercises[0],
              target_sets: 4,
            },
          ],
        },
      ],
    };
    const recorder = setupDefaultEditorHandlers({
      update: () => HttpResponse.json(updatedDetail),
    });

    const { container } = renderPlanEditorRoutes(`/plan-templates/${PLAN_DRAFT_ID}/edit`);

    await screen.findByLabelText('Tên');
    const day1 = getDaySection(container, 1);
    const ex1 = getExerciseGroup(day1, 1, 1);
    fillInput(within(ex1).getByLabelText('Số hiệp'), '4');

    fireEvent.click(getSubmitButton(container));

    expect(await screen.findByText(/Đã lưu thay đổi giáo án mẫu/)).toBeInTheDocument();
    expect(recorder.count('PATCH', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(1);
    const patchReq = recorder.last('PATCH', `/plan-templates/${PLAN_DRAFT_ID}`);
    expect(patchReq!.body).toEqual({
      days: [
        {
          name: 'Ngày 1',
          exercises: [
            {
              exercise_id: 10,
              target_sets: 4,
              target_reps_min: 8,
              target_reps_max: 10,
              target_weight_kg: 15,
              rest_seconds: 90,
            },
          ],
        },
      ],
    });
  });

  it('ADMCR-19 (c) mở ID không tồn tại (404 not_found) hiện thông báo và link Quay lại danh sách', async () => {
    setupDefaultEditorHandlers();
    const { container } = renderPlanEditorRoutes(`/plan-templates/${MISSING_PLAN_ID}/edit`);

    expect(await screen.findByText('Không tìm thấy giáo án mẫu')).toBeInTheDocument();
    expect(container.querySelector('h1')).toHaveTextContent('Không tìm thấy giáo án mẫu');
    const backLink = screen.getByRole('link', { name: 'Quay lại danh sách' });
    expect(backLink).toHaveAttribute('href', '/plan-templates');
  });

  it('ADMCR-20 xử lý 409 conflict khi bỏ buổi đang được người dùng xếp lịch', async () => {
    const recorder = setupDefaultEditorHandlers({
      update: () =>
        HttpResponse.json(apiError('conflict', 'Buổi đang được xếp lịch'), { status: 409 }),
    });

    const { container, router } = renderPlanEditorRoutes(`/plan-templates/${PLAN_ACTIVE_ID}/edit`);

    await screen.findByLabelText('Tên');
    expect(container.querySelector('h1')).toHaveTextContent(PLAN_ACTIVE_DETAIL.name);
    expect(getDaySection(container, 2)).toBeInTheDocument();

    fireEvent.click(getButtonByAriaLabel(container, 'Xoá buổi 2'));
    await waitFor(() => {
      expect(container.querySelector('section[aria-label="Buổi 2"]')).toBeNull();
    });

    fireEvent.click(getSubmitButton(container));

    const alert = await waitFor(() => {
      const el = container.querySelector<HTMLElement>('[role="alert"]');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(alert).toHaveTextContent('Không thể bỏ buổi đang được người dùng xếp lịch tập');

    expect(recorder.count('PATCH', `/plan-templates/${PLAN_ACTIVE_ID}`)).toBe(1);
    const patchReq = recorder.last('PATCH', `/plan-templates/${PLAN_ACTIVE_ID}`);
    const body = patchReq!.body as { days?: unknown[] };
    expect(body.days).toHaveLength(1);

    expect(container.querySelector('section[aria-label="Buổi 2"]')).toBeNull();
    expect(screen.queryByText(/Đã lưu thay đổi giáo án mẫu/)).toBeNull();
    expect(router.state.location.pathname).toBe(`/plan-templates/${PLAN_ACTIVE_ID}/edit`);
  });

  it('không gọi PATCH và báo Không có thay đổi khi bấm Lưu mà chưa sửa gì', async () => {
    const recorder = setupDefaultEditorHandlers();
    const { container } = renderPlanEditorRoutes(`/plan-templates/${PLAN_DRAFT_ID}/edit`);

    await screen.findByLabelText('Tên');
    fireEvent.click(getSubmitButton(container));

    expect(await screen.findByText('Không có thay đổi')).toBeInTheDocument();
    expect(recorder.count('PATCH', `/plan-templates/${PLAN_DRAFT_ID}`)).toBe(0);
  });

  it('hiển thị trạng thái 403 không có nút Thử lại và trạng thái 500 có nút Thử lại khi tải chi tiết', async () => {
    setupDefaultEditorHandlers({
      detail: () =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền'), { status: 403 }),
    });
    const view403 = renderPlanEditorRoutes(`/plan-templates/${PLAN_DRAFT_ID}/edit`);
    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Thử lại')).toBeNull();
    view403.unmount();

    let attempt = 0;
    setupDefaultEditorHandlers({
      detail: () => {
        attempt += 1;
        if (attempt === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ'), { status: 500 });
        }
        return HttpResponse.json(PLAN_DRAFT_DETAIL);
      },
    });
    const view500 = renderPlanEditorRoutes(`/plan-templates/${PLAN_DRAFT_ID}/edit`);
    const retryBtn = await screen.findByText('Thử lại');
    expect(view500.container.querySelector('[role="alert"]')).not.toBeNull();
    fireEvent.click(retryBtn);
    await screen.findByLabelText('Tên');
    expect(view500.container.querySelector('h1')).toHaveTextContent(PLAN_DRAFT_DETAIL.name);
    expect(attempt).toBe(2);
  });
});
