/** Kiểm thử tab Media và các thao tác Xuất bản / Lưu trữ / Xoá trên trang sửa (ADME-14..ADME-17). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { message } from 'antd';
import { HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiError, EDITOR_ME, renderRouterWithProviders, server } from '@/test';
import { ExerciseEditorPage } from '../pages/ExerciseEditorPage';
import type { ExerciseAdminResponse, ExerciseMediaSchema } from '../types';
import {
  createArchiveExerciseHandler,
  createDeleteExerciseHandler,
  createDeleteExerciseMediaHandler,
  createEquipmentHandler,
  createExerciseDetailHandler,
  createMediaContentHandler,
  createMediaMetaHandler,
  createMuscleGroupsHandler,
  createPublishExerciseHandler,
  createUploadExerciseMediaHandler,
  DRAFT_EXERCISE_DETAIL,
  DUMBBELL_ROW_DETAIL,
  DUMBBELL_ROW_MEDIA_ID,
  DUMBBELL_ROW_MEDIA_META,
  setupExerciseSession,
} from './handlers';

const NEW_GIF_MEDIA_ID = '22222222-2222-4222-8222-222222222222';
const ABSOLUTE_PREVIEW_URL = 'https://cdn.smartworkout.local/exercises/dumbbell-row/demo.gif';

const NEW_GIF_MEDIA_ITEM: ExerciseMediaSchema = {
  media_id: NEW_GIF_MEDIA_ID,
  media_role: 'gif',
  is_primary: true,
  display_order: 2,
  caption: 'Minh hoạ mới',
  mime_type: 'image/gif',
  width_px: 640,
  height_px: 480,
  duration_ms: 3200,
};

function renderEditorRoute(initialEntry: string) {
  const view = renderRouterWithProviders(
    [
      { path: '/exercises', element: <div>Danh sách bài tập</div> },
      { path: '/exercises/new', element: <ExerciseEditorPage /> },
      { path: '/exercises/:exerciseId/edit', element: <ExerciseEditorPage /> },
    ],
    { initialEntries: [initialEntry] },
  );
  const user = userEvent.setup({
    delay: null,
    pointerEventsCheck: PointerEventsCheckLevel.Never,
    applyAccept: false,
  });
  return { ...view, user };
}

function setupReferenceHandlers() {
  server.use(createMuscleGroupsHandler(), createEquipmentHandler());
}

async function openMediaTab(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
  const tab = screen.getByRole('tab', { name: 'Media' });
  await user.click(tab);
  const panelId = tab.getAttribute('aria-controls');
  const panel = panelId ? document.getElementById(panelId) : null;
  if (!panel) throw new Error('Không tìm thấy panel cho tab Media');
  return panel;
}

async function findHeaderActionButton(heading: HTMLElement, name: string): Promise<HTMLElement> {
  const headerRow = heading.parentElement;
  if (!headerRow) throw new Error('Không tìm thấy vùng đầu trang');
  return within(headerRow).findByRole('button', { name });
}

async function waitForDialogClosed(): Promise<void> {
  await waitFor(() => {
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  });
}

async function selectAntdOption(
  user: ReturnType<typeof userEvent.setup>,
  selectElement: HTMLElement,
  optionTitle: string,
) {
  await user.click(selectElement);
  const options = await screen.findAllByTitle(optionTitle);
  const dropdownOption =
    options.find((el) => el.classList.contains('ant-select-item-option')) ??
    options[options.length - 1];
  await user.click(dropdownOption);
}

describe('ExerciseEditorPage — Tab Media & hành động Xuất bản / Lưu trữ / Xoá (ADME-14..17)', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  let createObjectUrlMock: ReturnType<typeof vi.fn>;
  let revokeObjectUrlMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    let counter = 0;
    createObjectUrlMock = vi.fn(() => {
      counter += 1;
      return `blob:http://localhost/mock-preview-${counter}`;
    });
    revokeObjectUrlMock = vi.fn();
    URL.createObjectURL = createObjectUrlMock as unknown as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectUrlMock as unknown as typeof URL.revokeObjectURL;
  });

  afterEach(() => {
    message.destroy();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
  });

  it('ADME-14 (a)(b) hiển thị ảnh xem trước có alt, tải lên GIF hợp lệ dạng multipart và cập nhật danh sách', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let currentDetail: ExerciseAdminResponse = {
      ...DUMBBELL_ROW_DETAIL,
      media: [...DUMBBELL_ROW_DETAIL.media],
    };
    let uploadCalls = 0;
    let capturedContentType = '';
    let capturedFileType = '';
    let capturedFileSize = 0;
    let capturedRole: FormDataEntryValue | null = null;
    let capturedIsPrimary: FormDataEntryValue | null = null;
    let capturedCaption: FormDataEntryValue | null = null;
    const formDataAppendSpy = vi.spyOn(FormData.prototype, 'append');

    server.use(
      createExerciseDetailHandler(() => HttpResponse.json(currentDetail)),
      createMediaMetaHandler(({ params }) => {
        const mediaId = String(params.mediaId);
        if (mediaId === DUMBBELL_ROW_MEDIA_ID) {
          return HttpResponse.json({
            ...DUMBBELL_ROW_MEDIA_META,
            url: ABSOLUTE_PREVIEW_URL,
          });
        }
        return HttpResponse.json({
          ...DUMBBELL_ROW_MEDIA_META,
          id: mediaId,
          width_px: 640,
          height_px: 480,
          duration_ms: 3200,
          url: `/api/v1/media/${mediaId}/content`,
        });
      }),
      createMediaContentHandler(),
      createUploadExerciseMediaHandler(async ({ request }) => {
        uploadCalls += 1;
        capturedContentType = request.headers.get('content-type') ?? '';
        const formData = await request.formData();
        const uploadedFile = formData.get('file');
        if (uploadedFile && typeof uploadedFile === 'object' && 'size' in uploadedFile) {
          capturedFileType = String(uploadedFile.type);
          capturedFileSize = Number(uploadedFile.size);
        }
        capturedRole = formData.get('media_role');
        capturedIsPrimary = formData.get('is_primary');
        capturedCaption = formData.get('caption');

        currentDetail = {
          ...currentDetail,
          media: [...currentDetail.media, NEW_GIF_MEDIA_ITEM],
        };
        return HttpResponse.json(NEW_GIF_MEDIA_ITEM, {
          status: 201,
          headers: { Location: `/api/v1/media/${NEW_GIF_MEDIA_ID}` },
        });
      }),
    );

    const { user } = renderEditorRoute('/exercises/10/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Chèo tạ đơn một tay',
    );

    const mediaPanel = await openMediaTab(user);

    // (a) Xem trước media hiện có (URL tuyệt đối) có alt khác rỗng, nhãn vai trò, thẻ Chính, 480 × 360
    const existingImg = await within(mediaPanel).findByRole('img');
    expect(existingImg).toHaveAttribute('src', ABSOLUTE_PREVIEW_URL);
    expect(existingImg.getAttribute('alt')?.trim()).not.toBe('');
    expect(within(mediaPanel).getByText('Ảnh động GIF')).toBeInTheDocument();
    expect(within(mediaPanel).getByText('Chính')).toBeInTheDocument();
    expect(within(mediaPanel).getByText('480 × 360')).toBeInTheDocument();

    // (b) Chọn media_role = "gif", bật is_primary, nhập caption, chọn file .gif và tải lên
    const roleSelect = await within(mediaPanel).findByLabelText('Vai trò media');
    await selectAntdOption(user, roleSelect, 'Ảnh động GIF');
    await user.click(within(mediaPanel).getByLabelText('Đặt làm media chính'));
    const captionInput = within(mediaPanel).getByLabelText('Chú thích');
    await user.click(captionInput);
    await user.paste('Minh hoạ mới');

    const fileInput = within(mediaPanel).getByLabelText('Tệp media') as HTMLInputElement;
    const gifFile = new File([new Uint8Array([71, 73, 70, 56, 57, 97])], 'moi.gif', {
      type: 'image/gif',
    });
    await user.upload(fileInput, gifFile);

    // Hiện xem trước file vừa chọn có alt khác rỗng
    const localPreviewImg = await within(mediaPanel).findByAltText(/moi\.gif/i);
    expect(localPreviewImg).toHaveAttribute('src', expect.stringMatching(/^blob:/));

    const uploadButton = within(mediaPanel).getByRole('button', { name: 'Tải lên media' });
    expect(uploadButton).not.toHaveClass('ant-btn-primary');
    await user.click(uploadButton);

    await waitFor(() => {
      expect(uploadCalls).toBe(1);
    });
    // Vitest 5.1.2 makeCompatFormData chuyển jsdom File sang Node Blob nên mất tên file khi qua undici;
    // kiểm tra tên file qua FormData.append và kiểm tra MIME/kích thước thực trên request nhận được ở MSW.
    const appendedFileCall = formDataAppendSpy.mock.calls.find(([field]) => field === 'file');
    expect(appendedFileCall?.[1]).toBeInstanceOf(File);
    expect((appendedFileCall?.[1] as File).name).toBe('moi.gif');
    formDataAppendSpy.mockRestore();

    expect(capturedContentType).toMatch(/^multipart\/form-data/i);
    expect(capturedFileType).toBe('image/gif');
    expect(capturedFileSize).toBe(6);
    expect(capturedRole).toBe('gif');
    expect(capturedIsPrimary).toBe('true');
    expect(capturedCaption).toBe('Minh hoạ mới');

    expect(await screen.findByText(/Đã tải lên media/i)).toBeInTheDocument();
    expect(await within(mediaPanel).findByText('Minh hoạ mới')).toBeInTheDocument();
    expect(within(mediaPanel).getByText('640 × 480')).toBeInTheDocument();

    // Kiểm tra blob preview cho media mới (URL tương đối /api/v1/media/{id}/content)
    await waitFor(() => {
      const imgs = within(mediaPanel).getAllByRole('img');
      expect(imgs.some((img) => img.getAttribute('src')?.startsWith('blob:'))).toBe(true);
    });
  });

  it('ADME-14 (c) chặn file PNG khi chọn vai trò gif ở client và hiện Alert khi server trả 503', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let uploadCalls = 0;
    server.use(
      createExerciseDetailHandler(DUMBBELL_ROW_DETAIL),
      createMediaMetaHandler({ ...DUMBBELL_ROW_MEDIA_META, url: ABSOLUTE_PREVIEW_URL }),
      createUploadExerciseMediaHandler(() => {
        uploadCalls += 1;
        return HttpResponse.json(
          apiError('service_unavailable', 'Dịch vụ lưu trữ tạm thời không khả dụng'),
          { status: 503 },
        );
      }),
    );

    const { user } = renderEditorRoute('/exercises/10/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Chèo tạ đơn một tay',
    );

    const mediaPanel = await openMediaTab(user);
    const roleSelect = await within(mediaPanel).findByLabelText('Vai trò media');
    await selectAntdOption(user, roleSelect, 'Ảnh động GIF');

    const fileInput = within(mediaPanel).getByLabelText('Tệp media') as HTMLInputElement;
    const pngFile = new File([new Uint8Array([137, 80, 78, 71])], 'anh.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);

    const clientAlert = await within(mediaPanel).findByRole('alert');
    expect(clientAlert).toHaveTextContent(/GIF/i);
    expect(uploadCalls).toBe(0);

    // Chọn file GIF hợp lệ và gửi lên khi server trả 503 service_unavailable
    // Antd Upload thay mới input sau mỗi lần chọn tệp nên cần truy vấn lại phần tử hiện tại.
    const nextFileInput = within(mediaPanel).getByLabelText('Tệp media') as HTMLInputElement;
    const validGif = new File([new Uint8Array([71, 73, 70, 56, 57, 97])], 'demo.gif', {
      type: 'image/gif',
    });
    await user.upload(nextFileInput, validGif);
    await user.click(within(mediaPanel).getByRole('button', { name: 'Tải lên media' }));

    await waitFor(() => {
      expect(uploadCalls).toBe(1);
    });
    const serverAlert = await within(mediaPanel).findByRole('alert');
    expect(serverAlert).toHaveTextContent('Dịch vụ lưu trữ tạm thời không khả dụng');
  });

  it('ADME-14 (d) ẩn khu vực tải lên và nút gỡ khi thiếu quyền media:upload nhưng vẫn hiện xem trước', async () => {
    const editorWithoutUpload = {
      ...EDITOR_ME,
      permissions: EDITOR_ME.permissions.filter((perm) => perm !== 'media:upload'),
    };
    setupExerciseSession(editorWithoutUpload);
    setupReferenceHandlers();
    server.use(
      createExerciseDetailHandler(DUMBBELL_ROW_DETAIL),
      createMediaMetaHandler({ ...DUMBBELL_ROW_MEDIA_META, url: ABSOLUTE_PREVIEW_URL }),
    );

    const { user } = renderEditorRoute('/exercises/10/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Chèo tạ đơn một tay',
    );

    const mediaPanel = await openMediaTab(user);
    const previewImg = await within(mediaPanel).findByRole('img');
    expect(previewImg).toHaveAttribute('src', ABSOLUTE_PREVIEW_URL);
    expect(within(mediaPanel).queryByRole('button', { name: 'Tải lên media' })).toBeNull();
    expect(within(mediaPanel).queryByLabelText('Tệp media')).toBeNull();
    expect(within(mediaPanel).queryByRole('button', { name: /Gỡ/i })).toBeNull();
  });

  it('ADME-15 gỡ media có hộp xác nhận: huỷ/Escape không gọi API, xác nhận gọi DELETE đúng 1 lần', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let currentDetail: ExerciseAdminResponse = {
      ...DUMBBELL_ROW_DETAIL,
      media: [...DUMBBELL_ROW_DETAIL.media],
    };
    let deleteCalls = 0;
    const deletedUrls: string[] = [];

    server.use(
      createExerciseDetailHandler(() => HttpResponse.json(currentDetail)),
      createMediaMetaHandler({ ...DUMBBELL_ROW_MEDIA_META, url: ABSOLUTE_PREVIEW_URL }),
      createDeleteExerciseMediaHandler(({ request }) => {
        deleteCalls += 1;
        deletedUrls.push(request.url);
        currentDetail = { ...currentDetail, media: [] };
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { user } = renderEditorRoute('/exercises/10/edit');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'Chèo tạ đơn một tay',
    );

    const mediaPanel = await openMediaTab(user);
    expect(await within(mediaPanel).findByText('Minh hoạ chèo tạ đơn')).toBeInTheDocument();

    const removeButton = await within(mediaPanel).findByRole('button', { name: /Gỡ/i });
    await user.click(removeButton);

    // Chưa gọi API, mở hộp xác nhận nêu rõ media sẽ bị gỡ
    expect(deleteCalls).toBe(0);
    const dialog1 = await screen.findByRole('dialog');
    expect(dialog1).toHaveTextContent(/Ảnh động GIF/i);
    expect(dialog1).toHaveTextContent(/gỡ/i);

    // (a) Nhấn Huỷ đóng dialog và không gọi DELETE
    await user.click(within(dialog1).getByRole('button', { name: 'Huỷ' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(deleteCalls).toBe(0);

    // Mở lại và nhấn Escape cũng không gọi DELETE
    await user.click(removeButton);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(deleteCalls).toBe(0);

    // (b) Mở lại và xác nhận gỡ
    await user.click(removeButton);
    const dialog2 = await screen.findByRole('dialog');
    const confirmBtn = within(dialog2).getByRole('button', { name: /Gỡ/i });
    expect(confirmBtn).toHaveClass('ant-btn-dangerous');
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
    });
    expect(deletedUrls[0]).toContain(`/exercises/10/media/${DUMBBELL_ROW_MEDIA_ID}`);
    expect(await screen.findByText(/Đã gỡ/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(within(mediaPanel).queryByText('Minh hoạ chèo tạ đơn')).toBeNull();
    });
  });

  it('ADME-16 (a) xuất bản bài nháp có hộp xác nhận: bấm Huỷ không gọi API, xác nhận gọi POST và đổi StatusTag', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let publishCalls = 0;
    server.use(
      createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL),
      createPublishExerciseHandler(() => {
        publishCalls += 1;
        return HttpResponse.json({
          ...DRAFT_EXERCISE_DETAIL,
          status: 'published',
          published_at: '2026-12-01T12:00:00Z',
        });
      }),
    );

    renderEditorRoute('/exercises/72/edit');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('[TEST] Bài tập nháp');
    expect(screen.getByText('Nháp')).toBeInTheDocument();

    const publishButton = await findHeaderActionButton(heading, 'Xuất bản');
    fireEvent.click(publishButton);

    const dialog1 = await screen.findByRole('dialog');
    expect(dialog1).toHaveTextContent('[TEST] Bài tập nháp');
    expect(dialog1).toHaveTextContent(/hiển thị công khai/i);
    const okBtn1 = within(dialog1).getByRole('button', { name: 'Xuất bản' });
    expect(okBtn1).not.toHaveClass('ant-btn-dangerous');

    fireEvent.click(within(dialog1).getByRole('button', { name: 'Huỷ' }));
    await waitForDialogClosed();
    expect(publishCalls).toBe(0);

    fireEvent.click(publishButton);
    const dialog2 = await screen.findByRole('dialog');
    fireEvent.click(within(dialog2).getByRole('button', { name: 'Xuất bản' }));

    await waitFor(() => {
      expect(publishCalls).toBe(1);
    });
    expect(await screen.findByText(/Đã xuất bản bài tập/i)).toBeInTheDocument();
    expect(await screen.findByText('Đã xuất bản')).toBeInTheDocument();
  });

  it('ADME-16 (b) xuất bản bài nháp gặp 422 validation_error hiện Alert thiếu điều kiện và giữ trạng thái Nháp', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let failPublishCalls = 0;
    server.use(
      createExerciseDetailHandler(DRAFT_EXERCISE_DETAIL),
      createPublishExerciseHandler(() => {
        failPublishCalls += 1;
        return HttpResponse.json(
          apiError('validation_error', 'Bài tập chưa đủ điều kiện xuất bản', [
            { field: 'muscles', message: 'Cần ít nhất 1 nhóm cơ chính', code: 'value_error' },
            { field: 'instructions', message: 'Cần ít nhất 1 bước hướng dẫn', code: 'value_error' },
          ]),
          { status: 422 },
        );
      }),
    );

    renderEditorRoute('/exercises/72/edit');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('[TEST] Bài tập nháp');

    fireEvent.click(await findHeaderActionButton(heading, 'Xuất bản'));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Xuất bản' }));

    await waitFor(() => {
      expect(failPublishCalls).toBe(1);
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Cần ít nhất 1 nhóm cơ chính');
    expect(alert).toHaveTextContent('Cần ít nhất 1 bước hướng dẫn');
    expect(screen.getByText('Nháp')).toBeInTheDocument();
  });

  it('ADME-17 (a) lưu trữ bài tập có hộp xác nhận danger, Escape không gọi API, xác nhận gọi POST và đổi StatusTag', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let archiveCalls = 0;
    server.use(
      createExerciseDetailHandler(DUMBBELL_ROW_DETAIL),
      createMediaMetaHandler({ ...DUMBBELL_ROW_MEDIA_META, url: ABSOLUTE_PREVIEW_URL }),
      createArchiveExerciseHandler(() => {
        archiveCalls += 1;
        return HttpResponse.json({
          ...DUMBBELL_ROW_DETAIL,
          status: 'archived',
        });
      }),
    );

    const { user } = renderEditorRoute('/exercises/10/edit');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Chèo tạ đơn một tay');
    expect(screen.getByText('Đã xuất bản')).toBeInTheDocument();

    const archiveButton = await findHeaderActionButton(heading, 'Lưu trữ');
    fireEvent.click(archiveButton);

    const archiveDialog1 = await screen.findByRole('dialog');
    expect(archiveDialog1).toHaveTextContent('Chèo tạ đơn một tay');
    expect(archiveDialog1).toHaveTextContent(/ngừng hiển thị/i);
    expect(within(archiveDialog1).getByRole('button', { name: 'Lưu trữ' })).toHaveClass(
      'ant-btn-dangerous',
    );

    await user.keyboard('{Escape}');
    await waitForDialogClosed();
    expect(archiveCalls).toBe(0);

    fireEvent.click(archiveButton);
    const archiveDialog2 = await screen.findByRole('dialog');
    fireEvent.click(within(archiveDialog2).getByRole('button', { name: 'Lưu trữ' }));

    await waitFor(() => {
      expect(archiveCalls).toBe(1);
    });
    expect(await screen.findByText(/Đã lưu trữ bài tập/i)).toBeInTheDocument();
    expect(await screen.findByText('Lưu trữ')).toBeInTheDocument();
  });

  it('ADME-17 (b) xoá mềm bài tập có hộp xác nhận danger, xác nhận gọi DELETE đúng 1 lần và về /exercises', async () => {
    setupExerciseSession(EDITOR_ME);
    setupReferenceHandlers();

    let deleteCalls = 0;
    server.use(
      createExerciseDetailHandler(DUMBBELL_ROW_DETAIL),
      createMediaMetaHandler({ ...DUMBBELL_ROW_MEDIA_META, url: ABSOLUTE_PREVIEW_URL }),
      createDeleteExerciseHandler(() => {
        deleteCalls += 1;
        return new HttpResponse(null, { status: 204 });
      }),
    );

    const { router } = renderEditorRoute('/exercises/10/edit');
    const heading = await screen.findByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('Chèo tạ đơn một tay');

    fireEvent.click(await findHeaderActionButton(heading, 'Xoá'));
    const deleteDialog = await screen.findByRole('dialog');
    expect(deleteDialog).toHaveTextContent('Chèo tạ đơn một tay');
    const confirmDeleteBtn = within(deleteDialog).getByRole('button', { name: 'Xoá' });
    expect(confirmDeleteBtn).toHaveClass('ant-btn-dangerous');

    fireEvent.click(confirmDeleteBtn);

    await waitFor(() => {
      expect(deleteCalls).toBe(1);
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe('/exercises');
    });
    expect(await screen.findByText(/Đã xoá bài tập/i)).toBeInTheDocument();
  });
});
