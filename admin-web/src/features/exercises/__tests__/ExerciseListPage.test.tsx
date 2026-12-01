/** Kiểm thử trang danh sách bài tập ExerciseListPage (ADME-04, ADME-05, ADME-06, ADME-07). */
import { screen, waitFor, within } from '@testing-library/react';
import dayjs from 'dayjs';
import { HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import {
  apiError,
  EDITOR_ME,
  renderRouterWithProviders,
  server,
} from '@/test';
import { ExerciseListPage } from '../pages/ExerciseListPage';
import {
  BARBELL_ROW_SUMMARY,
  createArchiveExerciseHandler,
  createDeleteExerciseHandler,
  createEquipmentHandler,
  createExercisesListHandler,
  createMuscleGroupsHandler,
  createPage,
  createPublishExerciseHandler,
  DRAFT_EXERCISE_SUMMARY,
  DUMBBELL_ROW_DETAIL,
  DUMBBELL_ROW_SUMMARY,
  setupExerciseSession,
  toPublicSummary,
} from './handlers';

function renderExerciseListRoute(initialEntry = '/exercises') {
  return renderRouterWithProviders(
    [
      { path: '/exercises', element: <ExerciseListPage /> },
      { path: '/exercises/new', element: <div>Trang tạo bài tập mới</div> },
      { path: '/exercises/:exerciseId/edit', element: <div>Trang sửa bài tập</div> },
    ],
    { initialEntries: [initialEntry] },
  );
}

function setupReferenceHandlers() {
  server.use(createMuscleGroupsHandler(), createEquipmentHandler());
}

describe('ExerciseListPage — danh sách bài tập, bộ lọc, phân trang cursor và lỗi 403', () => {
  it('ADME-04 hiển thị đủ 4 trạng thái (tải, lỗi 500 + thử lại, rỗng, dữ liệu) và đúng cột bảng', async () => {
    // (a) Trạng thái đang tải khi MSW trì hoãn GET /exercises
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let resolvePending!: () => void;
    const pendingPromise = new Promise<void>((resolve) => {
      resolvePending = resolve;
    });

    server.use(
      createExercisesListHandler(async () => {
        await pendingPromise;
        return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY, DRAFT_EXERCISE_SUMMARY]));
      }),
    );

    const loadingView = renderExerciseListRoute();
    const loadingIndicator =
      loadingView.container.querySelector('[aria-busy="true"]') ??
      loadingView.container.querySelector('.ant-spin');
    expect(loadingIndicator).not.toBeNull();
    expect(loadingView.container.querySelector('table')).not.toBeNull();
    expect(loadingView.container.querySelector('tr[data-row-key]')).toBeNull();

    resolvePending();
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();

    // (d) Kiểm tra 1 h1, đủ 7 cột, dữ liệu đúng định dạng và không có tổng số/số trang
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Bài tập');

    expect(screen.getByRole('columnheader', { name: 'Tên bài tập' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Slug' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Phân loại' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Độ khó' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Trạng thái' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Cập nhật' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Thao tác' })).toBeInTheDocument();

    const dumbbellRow = loadingView.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DUMBBELL_ROW_SUMMARY.id}"]`,
    );
    const draftRow = loadingView.container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DRAFT_EXERCISE_SUMMARY.id}"]`,
    );
    expect(dumbbellRow).not.toBeNull();
    expect(draftRow).not.toBeNull();

    const nameLink = within(dumbbellRow!).getByRole('link', { name: 'Chèo tạ đơn một tay' });
    expect(nameLink).toHaveAttribute('href', '/exercises/10/edit');
    expect(within(dumbbellRow!).getByText('dumbbell-row')).toBeInTheDocument();
    expect(within(dumbbellRow!).getByText('Sức mạnh')).toBeInTheDocument();
    expect(within(dumbbellRow!).getByText('Cơ bản')).toBeInTheDocument();
    expect(within(dumbbellRow!).getByText('Đã xuất bản')).toBeInTheDocument();
    expect(
      within(dumbbellRow!).getByText(
        dayjs('2026-11-30T10:00:00Z').format('DD/MM/YYYY HH:mm'),
      ),
    ).toBeInTheDocument();
    expect(within(dumbbellRow!).getByRole('link', { name: 'Sửa' })).toHaveAttribute(
      'href',
      '/exercises/10/edit',
    );
    expect(await within(dumbbellRow!).findByRole('button', { name: 'Lưu trữ' })).toBeInTheDocument();
    expect(within(dumbbellRow!).getByRole('button', { name: 'Xoá' })).toBeInTheDocument();

    expect(within(draftRow!).getByText('test-draft-exercise')).toBeInTheDocument();
    expect(within(draftRow!).getByText('Nháp')).toBeInTheDocument();
    expect(within(draftRow!).getByRole('button', { name: 'Xuất bản' })).toBeInTheDocument();

    expect(screen.queryByText(/Tổng/i)).toBeNull();
    expect(loadingView.container.querySelector('.ant-pagination')).toBeNull();
    loadingView.unmount();

    // (b) Lỗi 500 internal_error -> ErrorState (role="alert") có nút Thử lại -> lần 2 trả 200
    let callCount = 0;
    server.use(
      createExercisesListHandler(() => {
        callCount += 1;
        if (callCount === 1) {
          return HttpResponse.json(apiError('internal_error', 'Lỗi máy chủ nội bộ'), {
            status: 500,
          });
        }
        return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY]));
      }),
    );

    const errorView = renderExerciseListRoute();
    const retryButton = await screen.findByRole('button', { name: 'Thử lại' });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    expect(callCount).toBe(1);

    await errorView.user.click(retryButton);
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(callCount).toBe(2);
    errorView.unmount();

    // (c) Trạng thái rỗng: "Chưa có bài tập nào" + hành động "Thêm bài tập", không có ErrorState
    server.use(
      createExercisesListHandler(createPage([], { next_cursor: null, has_more: false })),
    );

    const emptyView = renderExerciseListRoute();
    expect(await screen.findByText('Chưa có bài tập nào')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();

    const emptySection = emptyView.container.querySelector('.ant-empty');
    expect(emptySection).not.toBeNull();
    const emptyAddButton = await within(emptySection as HTMLElement).findByRole('button', {
      name: 'Thêm bài tập',
    });
    expect(emptyAddButton).toBeInTheDocument();
    expect(emptyAddButton).not.toHaveClass('ant-btn-primary');
  });

  it('ADME-05 tìm kiếm debounce 300ms, lọc nhóm cơ/thiết bị đồng bộ URL và vô hiệu hoá khi chọn Nháp', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    const requestedUrls: string[] = [];

    server.use(
      createExercisesListHandler(({ request }) => {
        requestedUrls.push(request.url);
        const params = new URL(request.url).searchParams;
        if (params.get('status') === 'draft') {
          return HttpResponse.json(createPage([DRAFT_EXERCISE_SUMMARY]));
        }
        if (params.has('q') || params.has('muscle_group_id') || params.has('available_equipment_id')) {
          return HttpResponse.json(createPage([toPublicSummary(DUMBBELL_ROW_DETAIL)]));
        }
        return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY]));
      }),
    );

    const { router, user } = renderExerciseListRoute('/exercises');
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    expect(new URL(requestedUrls[0]).searchParams.get('status')).toBe('published');
    expect(new URL(requestedUrls[0]).searchParams.get('limit')).toBe('20');

    // (a) Gõ "chèo tạ" không bắn request ngay lập tức mỗi ký tự; sau ~300 ms mới gọi 1 lần
    const searchInput = screen.getByLabelText('Tìm theo tên');
    await user.type(searchInput, 'chèo tạ');
    expect(requestedUrls).toHaveLength(1);

    await waitFor(
      () => {
        expect(requestedUrls).toHaveLength(2);
      },
      { timeout: 1500 },
    );
    const afterSearchParams = new URL(requestedUrls[1]).searchParams;
    expect(afterSearchParams.has('status')).toBe(false);
    expect(afterSearchParams.get('q')).toBe('chèo tạ');
    expect(afterSearchParams.get('limit')).toBe('20');

    // Chọn nhóm cơ "Lưng xô" (16)
    await user.click(screen.getByLabelText('Nhóm cơ'));
    const latsOption = await screen.findByTitle('Lưng / Lưng xô');
    await user.click(latsOption);

    await waitFor(() => {
      const params = new URLSearchParams(router.state.location.search);
      expect(params.getAll('muscle_group_id')).toEqual(['16']);
    });

    // Chọn thiết bị "Tạ đơn" (3)
    await user.click(screen.getByLabelText('Thiết bị'));
    const dumbbellOption = await screen.findByTitle('Tạ đơn');
    await user.click(dumbbellOption);

    await waitFor(() => {
      const lastUrl = new URL(requestedUrls[requestedUrls.length - 1]);
      expect(lastUrl.searchParams.has('status')).toBe(false);
      expect(lastUrl.searchParams.get('q')).toBe('chèo tạ');
      expect(lastUrl.searchParams.getAll('muscle_group_id')).toEqual(['16']);
      expect(lastUrl.searchParams.getAll('available_equipment_id')).toEqual(['3']);
      expect(lastUrl.searchParams.get('limit')).toBe('20');
    });

    const syncedLocationParams = new URLSearchParams(router.state.location.search);
    expect(syncedLocationParams.get('q')).toBe('chèo tạ');
    expect(syncedLocationParams.getAll('muscle_group_id')).toEqual(['16']);
    expect(syncedLocationParams.getAll('available_equipment_id')).toEqual(['3']);

    // (b) Đổi trạng thái sang "Nháp" (draft)
    const countBeforeDraft = requestedUrls.length;
    await user.click(screen.getByLabelText('Trạng thái'));
    const draftOption = await screen.findByTitle('Nháp');
    await user.click(draftOption);

    await waitFor(() => {
      const locationParams = new URLSearchParams(router.state.location.search);
      expect(locationParams.get('status')).toBe('draft');
      expect(locationParams.has('q')).toBe(false);
      expect(locationParams.has('muscle_group_id')).toBe(false);
      expect(locationParams.has('available_equipment_id')).toBe(false);
    });

    expect(await screen.findByText('[TEST] Bài tập nháp')).toBeInTheDocument();
    expect(requestedUrls.length).toBeGreaterThan(countBeforeDraft);

    const draftRequestParams = new URL(requestedUrls[requestedUrls.length - 1]).searchParams;
    expect(draftRequestParams.get('status')).toBe('draft');
    expect(draftRequestParams.get('limit')).toBe('20');
    expect(draftRequestParams.has('cursor')).toBe(false);
    expect(draftRequestParams.has('q')).toBe(false);
    expect(draftRequestParams.has('muscle_group_id')).toBe(false);
    expect(draftRequestParams.has('available_equipment_id')).toBe(false);

    expect(screen.getByLabelText('Tìm theo tên')).toBeDisabled();
    expect(screen.getByLabelText('Nhóm cơ')).toBeDisabled();
    expect(screen.getByLabelText('Thiết bị')).toBeDisabled();
    expect(
      screen.getByText('Tìm kiếm và lọc theo nhóm cơ/thiết bị chỉ áp dụng cho bài đã xuất bản'),
    ).toBeInTheDocument();
  });

  it('ADME-06 phân trang cursor Trang sau gửi cursor giữ bộ lọc và Trang trước quay lại không có cursor', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    const requestedUrls: string[] = [];

    server.use(
      createExercisesListHandler(({ request }) => {
        requestedUrls.push(request.url);
        const cursor = new URL(request.url).searchParams.get('cursor');
        if (cursor === 'cur-ex-2') {
          return HttpResponse.json(
            createPage([BARBELL_ROW_SUMMARY], { next_cursor: null, has_more: false }),
          );
        }
        return HttpResponse.json(
          createPage([DUMBBELL_ROW_SUMMARY], { next_cursor: 'cur-ex-2', has_more: true }),
        );
      }),
    );

    const { container, user } = renderExerciseListRoute('/exercises?q=chèo');

    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(requestedUrls).toHaveLength(1);
    const page1Params = new URL(requestedUrls[0]).searchParams;
    expect(page1Params.get('q')).toBe('chèo');
    expect(page1Params.has('cursor')).toBe(false);

    const prevButton = screen.getByRole('button', { name: /Trang trước/ });
    const nextButton = screen.getByRole('button', { name: /Trang sau/ });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    expect(await screen.findByText('Chèo tạ đòn')).toBeInTheDocument();
    expect(container.querySelector(`tr[data-row-key="${BARBELL_ROW_SUMMARY.id}"]`)).not.toBeNull();
    expect(container.querySelector(`tr[data-row-key="${DUMBBELL_ROW_SUMMARY.id}"]`)).toBeNull();
    expect(requestedUrls).toHaveLength(2);

    const page2Params = new URL(requestedUrls[1]).searchParams;
    expect(page2Params.get('cursor')).toBe('cur-ex-2');
    expect(page2Params.get('q')).toBe('chèo');
    expect(page2Params.get('limit')).toBe('20');
    expect(prevButton).toBeEnabled();
    expect(nextButton).toBeDisabled();

    await user.click(prevButton);

    await waitFor(() => {
      expect(requestedUrls).toHaveLength(3);
      expect(prevButton).toBeDisabled();
      expect(nextButton).toBeEnabled();
    });
    expect(screen.getByText('Chèo tạ đơn một tay')).toBeInTheDocument();
    expect(screen.queryByText('Chèo tạ đòn')).toBeNull();

    const backToPage1Params = new URL(requestedUrls[2]).searchParams;
    expect(backToPage1Params.get('q')).toBe('chèo');
    expect(backToPage1Params.has('cursor')).toBe(false);
  });

  it('ADME-07 hiển thị thông báo không có quyền và không hiện ErrorState Thử lại khi API trả 403 permission_denied', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    server.use(
      createExercisesListHandler(() =>
        HttpResponse.json(apiError('permission_denied', 'Thiếu quyền exercise:update'), {
          status: 403,
        }),
      ),
    );

    const { container } = renderExerciseListRoute('/exercises');

    expect(
      await screen.findByText('Bạn không có quyền thực hiện thao tác này'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(container.querySelector('tr[data-row-key]')).toBeNull();
  });

  it('thao tác hàng Xuất bản xử lý lỗi 422 thiếu điều kiện và xuất bản thành công khi xác nhận', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    let publishCalls = 0;

    server.use(
      createExercisesListHandler(createPage([DRAFT_EXERCISE_SUMMARY])),
      createPublishExerciseHandler(() => {
        publishCalls += 1;
        if (publishCalls === 1) {
          return HttpResponse.json(
            apiError('validation_error', 'Thiếu điều kiện xuất bản', [
              {
                field: 'muscles',
                message: 'Bài tập cần có ít nhất 1 nhóm cơ chính',
                code: 'publish_requirement',
              },
              {
                field: 'instructions',
                message: 'Bài tập cần có ít nhất 1 bước hướng dẫn',
                code: 'publish_requirement',
              },
            ]),
            { status: 422 },
          );
        }
        return HttpResponse.json({ ...DUMBBELL_ROW_DETAIL, id: 72, status: 'published' });
      }),
    );

    const { container, user } = renderExerciseListRoute('/exercises?status=draft');
    expect(await screen.findByText('[TEST] Bài tập nháp')).toBeInTheDocument();

    const draftRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DRAFT_EXERCISE_SUMMARY.id}"]`,
    )!;
    const publishBtn = await within(draftRow).findByRole('button', { name: 'Xuất bản' });
    await user.click(publishBtn);
    const publishDialog1 = await screen.findByRole('dialog');
    await user.click(within(publishDialog1).getByRole('button', { name: 'Xuất bản' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('nhóm cơ chính');
    expect(alert).toHaveTextContent('bước hướng dẫn');

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await user.click(publishBtn);
    const publishDialog2 = await screen.findByRole('dialog');
    await user.click(within(publishDialog2).getByRole('button', { name: 'Xuất bản' }));

    expect(
      await screen.findByText('Đã xuất bản bài tập "[TEST] Bài tập nháp"'),
    ).toBeInTheDocument();
    expect(publishCalls).toBe(2);
  });

  it('thao tác hàng Lưu trữ gặp 404 hiện thông báo và làm mới danh sách', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    let listCalls = 0;

    server.use(
      createExercisesListHandler(() => {
        listCalls += 1;
        if (listCalls === 1) {
          return HttpResponse.json(createPage([DUMBBELL_ROW_SUMMARY]));
        }
        return HttpResponse.json(createPage([BARBELL_ROW_SUMMARY]));
      }),
      createArchiveExerciseHandler(() =>
        HttpResponse.json(apiError('exercise_not_found', 'Không tìm thấy bài tập'), {
          status: 404,
        }),
      ),
    );

    const { container, user } = renderExerciseListRoute('/exercises');
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();

    const dumbbellRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DUMBBELL_ROW_SUMMARY.id}"]`,
    )!;
    await user.click(await within(dumbbellRow).findByRole('button', { name: 'Lưu trữ' }));
    const archiveDialog = await screen.findByRole('dialog');
    await user.click(within(archiveDialog).getByRole('button', { name: 'Lưu trữ' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Không tìm thấy bài tập');
    expect(await screen.findByText('Chèo tạ đòn')).toBeInTheDocument();
    expect(listCalls).toBe(2);
  });

  it('thao tác hàng Xoá mềm gọi DELETE sau khi xác nhận và báo thành công', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();
    let deleteCalls = 0;

    server.use(
      createExercisesListHandler(() =>
        HttpResponse.json(createPage(deleteCalls === 0 ? [DUMBBELL_ROW_SUMMARY] : [])),
      ),
      createDeleteExerciseHandler(() => {
        deleteCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { container, user } = renderExerciseListRoute('/exercises');
    expect(await screen.findByText('Chèo tạ đơn một tay')).toBeInTheDocument();

    const dumbbellRow = container.querySelector<HTMLTableRowElement>(
      `tr[data-row-key="${DUMBBELL_ROW_SUMMARY.id}"]`,
    )!;
    await user.click(await within(dumbbellRow).findByRole('button', { name: 'Xoá' }));
    const deleteDialog = await screen.findByRole('dialog');
    await user.click(within(deleteDialog).getByRole('button', { name: 'Xoá' }));

    expect(
      await screen.findByText('Đã xoá bài tập "Chèo tạ đơn một tay"'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Chưa có bài tập nào')).toBeInTheDocument();
    expect(deleteCalls).toBe(1);
  });
});
