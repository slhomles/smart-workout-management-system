/** Kiểm thử trang tạo/sửa bài tập ExerciseEditorPage (ADME-08..ADME-12). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel, type UserEvent } from '@testing-library/user-event';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { ExerciseEditorPage } from '../pages/ExerciseEditorPage';
import {
  createCreateExerciseHandler,
  createEquipmentHandler,
  createExerciseDetailHandler,
  createExercisesListHandler,
  createMuscleGroupsHandler,
  createPage,
  createUpdateExerciseHandler,
  DRAFT_EXERCISE_DETAIL,
  DUMBBELL_ROW_DETAIL,
  DUMBBELL_ROW_SUMMARY,
  setupExerciseSession,
} from './handlers';

function renderExerciseEditorRoute(initialEntry: string) {
  const view = renderRouterWithProviders(
    [
      { path: '/exercises', element: <div>Danh sách bài tập</div> },
      { path: '/exercises/new', element: <ExerciseEditorPage /> },
      { path: '/exercises/:exerciseId/edit', element: <ExerciseEditorPage /> },
    ],
    { initialEntries: [initialEntry] },
  );
  // Tránh jsdom tính getComputedStyle lặp trên toàn cây CSS-in-JS của 7 tab mỗi lần click.
  const user = userEvent.setup({
    delay: null,
    pointerEventsCheck: PointerEventsCheckLevel.Never,
  });
  return { ...view, user };
}

function setupReferenceHandlers() {
  server.use(createMuscleGroupsHandler(), createEquipmentHandler());
}

async function fillText(user: UserEvent, element: HTMLElement, value: string) {
  await user.clear(element);
  await user.click(element);
  await user.paste(value);
}

async function openTabAndGetPanel(user: UserEvent, tabName: string): Promise<HTMLElement> {
  const tab = screen.getByRole('tab', { name: tabName });
  await user.click(tab);
  const panelId = tab.getAttribute('aria-controls');
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) throw new Error(`Không tìm thấy panel cho tab ${tabName}`);
  return panel;
}

async function selectAntdOption(user: UserEvent, selectElement: HTMLElement, optionTitle: string) {
  await user.click(selectElement);
  const options = await screen.findAllByTitle(optionTitle);
  const dropdownOption =
    options.find((el) => el.classList.contains('ant-select-item-option')) ??
    options[options.length - 1];
  await user.click(dropdownOption);
}

async function fillRequiredCreateFields(user: UserEvent) {
  await fillText(user, screen.getByLabelText('Tên bài tập'), '  Đẩy tạ đơn ghế dốc lên  ');
  await fillText(user, screen.getByLabelText('Slug'), 'incline-dumbbell-press');
  await selectAntdOption(user, screen.getByLabelText('Độ khó'), 'Cơ bản');
  await selectAntdOption(user, screen.getByLabelText('Phân loại'), 'Sức mạnh');
  await selectAntdOption(user, screen.getByLabelText('Cơ học'), 'Đa khớp');
  await selectAntdOption(user, screen.getByLabelText('Kiểu lực'), 'Đẩy');
  await fillText(user, screen.getByLabelText('Chỉ số MET'), '5');
}

describe('ExerciseEditorPage — tạo mới, chỉnh sửa 7 tab, validation 422, conflict 409 và 404', () => {
  it('ADME-08 tạo bài tập nháp thành công, chống bấm lặp khi đang gửi và điều hướng sang trang sửa', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let postCalls = 0;
    let capturedBody: Record<string, unknown> | null = null;
    let resolvePost!: () => void;
    const pendingPost = new Promise<void>((resolve) => {
      resolvePost = resolve;
    });

    const createdExercise = {
      ...DRAFT_EXERCISE_DETAIL,
      id: 101,
      slug: 'incline-dumbbell-press',
      name: 'Đẩy tạ đơn ghế dốc lên',
      category: 'strength' as const,
      mechanic: 'compound' as const,
      force_type: 'push' as const,
      met_value: 5,
      is_unilateral: false,
      supports_ai_tracking: false,
      status: 'draft' as const,
    };

    server.use(
      createCreateExerciseHandler(async ({ request }) => {
        postCalls += 1;
        capturedBody = (await request.json()) as Record<string, unknown>;
        await pendingPost;
        return HttpResponse.json(createdExercise, {
          status: 201,
          headers: { Location: '/api/v1/exercises/101' },
        });
      }),
      createExerciseDetailHandler(createdExercise),
    );

    const { container, router, user } = renderExerciseEditorRoute('/exercises/new');

    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Thêm bài tập');

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(7);
    expect(tabs.map((tab) => tab.textContent)).toEqual([
      'Thông tin chung',
      'Nhóm cơ',
      'Thiết bị',
      'Hướng dẫn',
      'Lỗi thường gặp',
      'Bài thay thế',
      'Media',
    ]);

    const submitButton = screen.getByRole('button', { name: 'Tạo bài tập' });
    expect(submitButton).toBeEnabled();
    expect(container.querySelectorAll('button.ant-btn-primary')).toHaveLength(1);

    await user.click(screen.getByRole('tab', { name: 'Media' }));
    expect(
      screen.getByText('Lưu bài tập nháp trước khi tải lên ảnh/GIF minh hoạ.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Thông tin chung' }));
    await fillRequiredCreateFields(user);

    await user.click(submitButton);
    await waitFor(() => {
      expect(postCalls).toBe(1);
    });
    expect(submitButton).toBeDisabled();

    await user.click(submitButton);
    expect(postCalls).toBe(1);

    resolvePost();

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises/101/edit');
    });
    expect(await screen.findByText(/Đã tạo bài tập/i)).toBeInTheDocument();

    expect(postCalls).toBe(1);
    expect(capturedBody).not.toBeNull();
    expect(capturedBody).toMatchObject({
      name: 'Đẩy tạ đơn ghế dốc lên',
      slug: 'incline-dumbbell-press',
      difficulty_level_id: 1,
      category: 'strength',
      mechanic: 'compound',
      force_type: 'push',
      met_value: 5,
      is_unilateral: false,
      supports_ai_tracking: false,
    });
    expect(capturedBody).not.toHaveProperty('status');
  });

  it('ADME-09 hiển thị lỗi 422 validation_error dưới đúng ô và 409 conflict bằng Alert, giữ nguyên giá trị nhập', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let attempt = 0;
    server.use(
      createCreateExerciseHandler(() => {
        attempt += 1;
        if (attempt === 1) {
          return HttpResponse.json(
            apiError('validation_error', 'Dữ liệu không hợp lệ', [
              { field: 'slug', message: 'Slug không đúng định dạng', code: 'value_error' },
              { field: 'met_value', message: 'MET phải từ 1 đến 25', code: 'value_error' },
            ]),
            { status: 422 },
          );
        }
        return HttpResponse.json(apiError('conflict', 'Slug đã tồn tại'), { status: 409 });
      }),
    );

    const { router, user } = renderExerciseEditorRoute('/exercises/new');
    await fillRequiredCreateFields(user);

    const submitButton = screen.getByRole('button', { name: 'Tạo bài tập' });
    await user.click(submitButton);

    const slugInput = screen.getByLabelText('Slug') as HTMLInputElement;
    const metInput = screen.getByLabelText('Chỉ số MET') as HTMLInputElement;
    const slugFormItem = slugInput.closest('.ant-form-item') as HTMLElement;
    const metFormItem = metInput.closest('.ant-form-item') as HTMLElement;

    expect(await within(slugFormItem).findByText('Slug không đúng định dạng')).toBeInTheDocument();
    expect(await within(metFormItem).findByText('MET phải từ 1 đến 25')).toBeInTheDocument();
    expect(slugInput.value).toBe('incline-dumbbell-press');
    expect(Number(metInput.value)).toBe(5);
    expect(router.state.location.pathname).toBe('/exercises/new');

    await user.click(submitButton);

    const conflictAlert = await screen.findByRole('alert');
    expect(conflictAlert).toHaveTextContent(/slug/i);
    expect(slugInput.value).toBe('incline-dumbbell-press');
    expect((screen.getByLabelText('Tên bài tập') as HTMLInputElement).value).toBe(
      '  Đẩy tạ đơn ghế dốc lên  ',
    );
    expect(screen.queryByText(/Đã tạo bài tập/i)).toBeNull();
    expect(router.state.location.pathname).toBe('/exercises/new');
  });

  it('ADME-10 nạp đầy đủ dữ liệu 7 tab ở chế độ sửa và xử lý 404 exercise_not_found', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    const requestedIds: string[] = [];
    server.use(
      createExerciseDetailHandler(({ params }) => {
        const idParam = String(params.exerciseId);
        requestedIds.push(idParam);
        if (idParam === '999999') {
          return HttpResponse.json(apiError('exercise_not_found', 'Không tìm thấy bài tập'), {
            status: 404,
          });
        }
        return HttpResponse.json(DUMBBELL_ROW_DETAIL);
      }),
    );

    // (a) Mở /exercises/10/edit
    const editView = renderExerciseEditorRoute('/exercises/10/edit');

    const heading = await screen.findByRole('heading', { level: 1 });
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(heading).toHaveTextContent('Chèo tạ đơn một tay');
    expect(requestedIds).toContain('10');
    expect(screen.getByText('Đã xuất bản')).toBeInTheDocument();

    expect((screen.getByLabelText('Tên bài tập') as HTMLInputElement).value).toBe(
      'Chèo tạ đơn một tay',
    );
    expect((screen.getByLabelText('Slug') as HTMLInputElement).value).toBe('dumbbell-row');
    expect((screen.getByLabelText('Tên tiếng Anh') as HTMLInputElement).value).toBe(
      'One-Arm Dumbbell Row',
    );
    expect((screen.getByLabelText('Chỉ số MET') as HTMLInputElement).value).toBe('4.5');

    await editView.user.click(screen.getByRole('tab', { name: 'Nhóm cơ' }));
    expect(await screen.findByText('Lưng / Lưng xô')).toBeInTheDocument();
    expect(screen.getByText('Lưng / Lưng giữa')).toBeInTheDocument();

    await editView.user.click(screen.getByRole('tab', { name: 'Thiết bị' }));
    expect(await screen.findByText('Tạ đơn')).toBeInTheDocument();

    await editView.user.click(screen.getByRole('tab', { name: 'Hướng dẫn' }));
    expect(
      screen.getByDisplayValue(
        'Tì gối và tay cùng bên lên ghế, lưng song song sàn, tay kia cầm tạ.',
      ),
    ).toBeInTheDocument();

    await editView.user.click(screen.getByRole('tab', { name: 'Lỗi thường gặp' }));
    expect(screen.getByDisplayValue('DB_ROW_TORSO_ROTATION')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Xoay thân khi kéo')).toBeInTheDocument();

    await editView.user.click(screen.getByRole('tab', { name: 'Bài thay thế' }));
    expect(screen.getByText('Chèo tạ đòn')).toBeInTheDocument();
    expect(screen.getByText('barbell-row')).toBeInTheDocument();
    expect(
      screen.getByDisplayValue('Thay bằng thanh đòn khi không có tạ đơn'),
    ).toBeInTheDocument();

    await editView.user.click(screen.getByRole('tab', { name: 'Media' }));
    expect(screen.getByText('Ảnh động GIF')).toBeInTheDocument();
    expect(screen.getByText('Minh hoạ chèo tạ đơn')).toBeInTheDocument();
    editView.unmount();

    // (b) Mở /exercises/999999/edit -> 404 exercise_not_found
    renderExerciseEditorRoute('/exercises/999999/edit');
    expect(await screen.findByText('Không tìm thấy bài tập')).toBeInTheDocument();
    const backLink = screen.getByRole('link', { name: 'Quay lại danh sách' });
    expect(backLink).toHaveAttribute('href', '/exercises');
  });

  it('ADME-11 cập nhật thông tin chung và đủ 5 tab con qua một lần PATCH khớp ExerciseUpdate', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let patchCalls = 0;
    let capturedPatchBody: Record<string, unknown> | null = null;
    const searchUrls: string[] = [];

    server.use(
      createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL),
      createExercisesListHandler(({ request }) => {
        searchUrls.push(request.url);
        return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY]));
      }),
      createUpdateExerciseHandler(async ({ request }) => {
        patchCalls += 1;
        capturedPatchBody = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({
          ...DRAFT_EXERCISE_DETAIL,
          name: '[TEST] Bài đã sửa',
        });
      }),
    );

    const { user } = renderExerciseEditorRoute('/exercises/72/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      '[TEST] Bài tập nháp',
    );

    // Tab 1: sửa tên bài
    await fillText(user, screen.getByLabelText('Tên bài tập'), '[TEST] Bài đã sửa');

    // Tab 2: thêm nhóm cơ Lưng xô (16, primary, 1.0)
    const musclesPanel = await openTabAndGetPanel(user, 'Nhóm cơ');
    await user.click(within(musclesPanel).getByRole('button', { name: /Thêm nhóm cơ/ }));
    await selectAntdOption(user, within(musclesPanel).getByLabelText('Nhóm cơ'), 'Lưng / Lưng xô');
    await fillText(user, within(musclesPanel).getByLabelText('Tỷ lệ kích hoạt'), '1');

    // Tab 3: thêm thiết bị Tạ đơn (3, không tuỳ chọn)
    const equipmentPanel = await openTabAndGetPanel(user, 'Thiết bị');
    await user.click(within(equipmentPanel).getByRole('button', { name: /Thêm thiết bị/ }));
    await selectAntdOption(user, within(equipmentPanel).getByLabelText('Thiết bị'), 'Tạ đơn');

    // Tab 4: thêm bước hướng dẫn "Giữ lưng thẳng"
    const instructionsPanel = await openTabAndGetPanel(user, 'Hướng dẫn');
    await user.click(within(instructionsPanel).getByRole('button', { name: /Thêm bước hướng dẫn/ }));
    await fillText(user, within(instructionsPanel).getByLabelText('Bước 1'), 'Giữ lưng thẳng');

    // Tab 5: thêm lỗi TEST_ROUND_BACK / Cong lưng / spine
    const mistakesPanel = await openTabAndGetPanel(user, 'Lỗi thường gặp');
    await user.click(within(mistakesPanel).getByRole('button', { name: /Thêm lỗi thường gặp/ }));
    await fillText(user, within(mistakesPanel).getByLabelText('Mã lỗi'), 'TEST_ROUND_BACK');
    await fillText(user, within(mistakesPanel).getByLabelText('Tiêu đề lỗi'), 'Cong lưng');
    await selectAntdOption(
      user,
      within(mistakesPanel).getByLabelText('Khớp nguy cơ'),
      'Cột sống',
    );

    // Tab 6: tìm "Chèo tạ" và chọn dumbbell-row (10, note = "Thay thế")
    const altPanel = await openTabAndGetPanel(user, 'Bài thay thế');
    const altSearchSelect = within(altPanel).getByLabelText('Tìm bài tập thay thế');
    await user.click(altSearchSelect);
    await user.paste('Chèo tạ');

    await waitFor(
      () => {
        expect(searchUrls.some((url) => new URL(url).searchParams.get('q') === 'Chèo tạ')).toBe(
          true,
        );
      },
      { timeout: 1500 },
    );

    const altOption = await screen.findByTitle('Chèo tạ đơn một tay (dumbbell-row)');
    await user.click(altOption);

    const noteInput = await within(altPanel).findByLabelText('Ghi chú thay thế');
    await fillText(user, noteInput, 'Thay thế');

    // Bấm Lưu thay đổi
    await user.click(screen.getByRole('button', { name: 'Lưu thay đổi' }));

    await waitFor(() => {
      expect(patchCalls).toBe(1);
    });
    expect(await screen.findByText(/Đã lưu thay đổi/i)).toBeInTheDocument();

    expect(capturedPatchBody).not.toBeNull();
    const patchBody = capturedPatchBody as unknown as Record<string, unknown>;
    expect(patchBody).not.toHaveProperty('status');
    expect(patchBody).toMatchObject({
      name: '[TEST] Bài đã sửa',
      muscles: [{ muscle_group_id: 16, role: 'primary', activation_ratio: 1 }],
      equipment: [{ equipment_id: 3, is_optional: false }],
      instructions: ['Giữ lưng thẳng'],
      alternatives: [{ alternative_exercise_id: 10, note: 'Thay thế' }],
    });
    expect(patchBody.mistakes).toEqual([
      expect.objectContaining({
        code: 'TEST_ROUND_BACK',
        title: 'Cong lưng',
        at_risk_joint: 'spine',
      }),
    ]);
  });

  it('ADME-12 tự chuyển sang tab Lỗi thường gặp khi 422 ở mistakes.0.code và hiện Alert khi 409 conflict', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    const draftWithMistake = {
      ...DRAFT_EXERCISE_DETAIL,
      mistakes: [
        {
          id: 50,
          code: 'OLD_MISTAKE',
          title: 'Lỗi cũ',
          description: null,
          correction_cue: null,
          at_risk_joint: 'spine' as const,
          is_ai_detectable: false,
          display_order: 1,
        },
      ],
    };

    let patchAttempt = 0;
    server.use(
      createExerciseDetailHandler(draftWithMistake),
      createUpdateExerciseHandler(() => {
        patchAttempt += 1;
        if (patchAttempt === 1) {
          return HttpResponse.json(
            apiError('validation_error', 'Dữ liệu lỗi sai không hợp lệ', [
              {
                field: 'mistakes.0.code',
                message: 'Mã lỗi sai định dạng',
                code: 'value_error',
              },
            ]),
            { status: 422 },
          );
        }
        return HttpResponse.json(apiError('conflict', 'Xung đột dữ liệu'), { status: 409 });
      }),
    );

    const { user } = renderExerciseEditorRoute('/exercises/72/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      '[TEST] Bài tập nháp',
    );

    // Đang ở tab Thông tin chung, sửa tên rồi bấm Lưu thay đổi
    const generalTab = screen.getByRole('tab', { name: 'Thông tin chung' });
    const mistakesTab = screen.getByRole('tab', { name: 'Lỗi thường gặp' });
    expect(generalTab).toHaveAttribute('aria-selected', 'true');

    await fillText(user, screen.getByLabelText('Tên bài tập'), 'Bài tập đang sửa');

    const saveButton = screen.getByRole('button', { name: 'Lưu thay đổi' });
    await user.click(saveButton);

    // (a) Tự chuyển sang tab Lỗi thường gặp và hiện lỗi đúng ô code của dòng 0
    await waitFor(() => {
      expect(mistakesTab).toHaveAttribute('aria-selected', 'true');
    });
    const mistakesPanelId = mistakesTab.getAttribute('aria-controls')!;
    const mistakesPanel = document.getElementById(mistakesPanelId) as HTMLElement;
    const codeInput = within(mistakesPanel).getByLabelText('Mã lỗi') as HTMLInputElement;
    const codeFormItem = codeInput.closest('.ant-form-item') as HTMLElement;
    expect(await within(codeFormItem).findByText('Mã lỗi sai định dạng')).toBeInTheDocument();
    expect(codeInput.value).toBe('OLD_MISTAKE');

    // (b) Bấm Lưu lại -> 409 conflict
    await user.click(saveButton);
    const conflictAlert = await screen.findByRole('alert');
    expect(conflictAlert).toHaveTextContent(/slug/i);
    expect(conflictAlert).toHaveTextContent(/AI/i);
    expect(screen.queryByText(/Đã lưu thay đổi/i)).toBeNull();
    expect(codeInput.value).toBe('OLD_MISTAKE');

    // Giá trị ở tab 1 vẫn được giữ nguyên
    await user.click(generalTab);
    expect((screen.getByLabelText('Tên bài tập') as HTMLInputElement).value).toBe(
      'Bài tập đang sửa',
    );
  });

  it('mở UnsavedChangesModal khi rời trang lúc có thay đổi chưa lưu và cho phép Ở lại hoặc Rời đi', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    server.use(createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL));

    const { router, user } = renderExerciseEditorRoute('/exercises/72/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      '[TEST] Bài tập nháp',
    );

    await fillText(user, screen.getByLabelText('Tên bài tập'), 'Tên mới chưa lưu');

    // Bấm breadcrumb "Bài tập" trỏ tới /exercises
    await user.click(screen.getByRole('link', { name: 'Bài tập' }));

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Rời khỏi trang chưa lưu?');

    await user.click(within(dialog).getByRole('button', { name: 'Ở lại' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(router.state.location.pathname).toBe('/exercises/72/edit');
    expect((screen.getByLabelText('Tên bài tập') as HTMLInputElement).value).toBe(
      'Tên mới chưa lưu',
    );

    await user.click(screen.getByRole('link', { name: 'Bài tập' }));
    const dialog2 = await screen.findByRole('dialog');
    await user.click(within(dialog2).getByRole('button', { name: 'Rời đi' }));

    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises');
    });
  });

  it('xử lý lỗi 403 permission_denied và 500 kèm nút Thử lại khi tải trang chỉnh sửa', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    server.use(
      createExerciseDetailHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền'), { status: 403 }),
      ),
    );
    const forbiddenView = renderExerciseEditorRoute('/exercises/10/edit');
    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    forbiddenView.unmount();

    let attempts = 0;
    server.use(
      createExerciseDetailHandler(() => {
        attempts += 1;
        if (attempts === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ'), { status: 500 });
        }
        return HttpResponse.json(DUMBBELL_ROW_DETAIL);
      }),
    );

    const retryView = renderExerciseEditorRoute('/exercises/10/edit');
    const retryButton = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    await retryView.user.click(retryButton);
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Chèo tạ đơn một tay',
    );
    expect(attempts).toBe(2);
  });
});
