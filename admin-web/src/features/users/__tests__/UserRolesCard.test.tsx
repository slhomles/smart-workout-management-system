/** Kiểm thử khối Vai trò trên UserDetailPage (ADMU-13, ADMU-14, ADMU-15, ADMU-16). */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent, { PointerEventsCheckLevel } from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ADMIN_ME, apiError, apiUrl, renderRouterWithProviders, server } from '@/test';
import { UserDetailPage } from '../pages/UserDetailPage';
import {
  ADMIN_USER_ID,
  createUpdateRolesHandler,
  createUserDetailHandler,
  createUserFixture,
  DEMO_USER_ID,
  setupAuthenticatedSession,
} from './handlers';

function renderUserDetailPage(userId: string = DEMO_USER_ID) {
  return renderRouterWithProviders(
    [{ path: '/users/:userId', element: <UserDetailPage /> }],
    { initialEntries: [`/users/${userId}`] },
  );
}

describe('UserRolesCard — cập nhật vai trò, xác nhận, lỗi 409 và phân quyền', () => {
  it('ADMU-13 giữ Người dùng luôn disabled/checked, xác nhận và gọi PUT đúng 1 lần với body chuẩn', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const demoUser = createUserFixture({
      id: DEMO_USER_ID,
      email: 'demo@smartworkout.local',
      roles: ['user'],
    });
    const putBodies: unknown[] = [];

    server.use(
      createUserDetailHandler(demoUser),
      createUpdateRolesHandler(async ({ request }) => {
        const body: unknown = await request.json();
        putBodies.push(body);
        return HttpResponse.json(
          createUserFixture({
            ...demoUser,
            roles: ['user', 'content_editor'],
          }),
        );
      }),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const saveButton = await screen.findByRole('button', { name: 'Lưu vai trò' });
    const userCheckbox = screen.getByRole('checkbox', { name: 'Người dùng' });
    const editorCheckbox = screen.getByRole('checkbox', { name: 'Biên tập viên' });
    const adminCheckbox = screen.getByRole('checkbox', { name: 'Quản trị viên' });

    expect(userCheckbox).toBeChecked();
    expect(userCheckbox).toBeDisabled();

    // Thử bỏ chọn Người dùng — vẫn phải checked và disabled (antd gắn pointer-events: none khi disabled).
    const clickDisabledUser = userEvent.setup({
      delay: null,
      pointerEventsCheck: PointerEventsCheckLevel.Never,
    });
    await clickDisabledUser.click(userCheckbox);
    expect(userCheckbox).toBeChecked();
    expect(userCheckbox).toBeDisabled();

    await user.click(editorCheckbox);
    expect(editorCheckbox).toBeChecked();

    await user.click(saveButton);

    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('demo@smartworkout.local');

    const confirmButton = within(dialog).getByRole('button', { name: 'Xác nhận' });
    await user.click(confirmButton);

    expect(await screen.findByText('Đã cập nhật vai trò')).toBeInTheDocument();
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toEqual({ roles: ['user', 'content_editor'] });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(userCheckbox).toBeChecked();
    expect(editorCheckbox).toBeChecked();
    expect(adminCheckbox).not.toBeChecked();
  });

  it('ADMU-14 bấm Huỷ trong hộp xác nhận thì đóng dialog và không gọi PUT', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    let putCount = 0;

    server.use(
      createUserDetailHandler(createUserFixture({ id: DEMO_USER_ID, roles: ['user'] })),
      createUpdateRolesHandler(() => {
        putCount += 1;
        return HttpResponse.json(createUserFixture());
      }),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const saveButton = await screen.findByRole('button', { name: 'Lưu vai trò' });
    await user.click(screen.getByRole('checkbox', { name: 'Biên tập viên' }));
    await user.click(saveButton);

    const dialog = await screen.findByRole('dialog');
    const cancelButton = within(dialog).getByRole('button', { name: 'Huỷ' });
    await user.click(cancelButton);

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(putCount).toBe(0);
  });

  it('ADMU-15 hiện Alert cố định và trả checkbox về role của server khi PUT trả 409 conflict', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    const adminUser = createUserFixture({
      id: ADMIN_USER_ID,
      email: 'admin@smartworkout.local',
      display_name: 'Admin',
      full_name: 'Quản trị viên',
      roles: ['admin', 'user'],
    });
    let putCount = 0;

    server.use(
      createUserDetailHandler(adminUser),
      createUpdateRolesHandler(() => {
        putCount += 1;
        return HttpResponse.json(apiError('conflict', 'Cannot remove last admin'), {
          status: 409,
        });
      }),
    );

    const { user } = renderUserDetailPage(ADMIN_USER_ID);

    const saveButton = await screen.findByRole('button', { name: 'Lưu vai trò' });
    const userCheckbox = screen.getByRole('checkbox', { name: 'Người dùng' });
    const adminCheckbox = screen.getByRole('checkbox', { name: 'Quản trị viên' });

    expect(userCheckbox).toBeChecked();
    expect(adminCheckbox).toBeChecked();

    await user.click(adminCheckbox);
    expect(adminCheckbox).not.toBeChecked();

    await user.click(saveButton);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(
      'Không thể gỡ vai trò Quản trị viên: bạn là quản trị viên cuối cùng của hệ thống.',
    );
    expect(putCount).toBe(1);
    expect(screen.queryByText('Đã cập nhật vai trò')).toBeNull();

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(adminCheckbox).toBeChecked();
    expect(userCheckbox).toBeChecked();
  });

  it('ADMU-16 ẩn nút Lưu vai trò và khoá cả 3 checkbox khi phiên thiếu quyền role:assign', async () => {
    const readOnlyAdmin = {
      ...ADMIN_ME,
      permissions: ADMIN_ME.permissions.filter((permission) => permission !== 'role:assign'),
    };
    let isMeLoaded = false;
    setupAuthenticatedSession(readOnlyAdmin);

    server.use(
      http.get(apiUrl('/auth/me'), () => {
        isMeLoaded = true;
        return HttpResponse.json(readOnlyAdmin);
      }),
      createUserDetailHandler(
        createUserFixture({
          id: DEMO_USER_ID,
          email: 'demo@smartworkout.local',
          roles: ['user'],
        }),
      ),
    );

    renderUserDetailPage(DEMO_USER_ID);

    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent(
      'demo@smartworkout.local',
    );
    await waitFor(() => {
      expect(isMeLoaded).toBe(true);
    });

    expect(screen.queryByRole('button', { name: 'Lưu vai trò' })).toBeNull();
    expect(screen.getByRole('checkbox', { name: 'Người dùng' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Biên tập viên' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Quản trị viên' })).toBeDisabled();
  });

  it('hiện Alert chứa details[].message khi PUT /roles trả 422 validation_error', async () => {
    setupAuthenticatedSession(ADMIN_ME);
    server.use(
      createUserDetailHandler(createUserFixture({ id: DEMO_USER_ID, roles: ['user'] })),
      createUpdateRolesHandler(() =>
        HttpResponse.json(
          apiError('validation_error', 'Dữ liệu không hợp lệ', [
            { field: 'roles', message: 'Tập role phải luôn có user', code: 'value_error' },
          ]),
          { status: 422 },
        ),
      ),
    );

    const { user } = renderUserDetailPage(DEMO_USER_ID);

    const saveButton = await screen.findByRole('button', { name: 'Lưu vai trò' });
    await user.click(screen.getByRole('checkbox', { name: 'Biên tập viên' }));
    await user.click(saveButton);

    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Xác nhận' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Tập role phải luôn có user');
    expect(screen.getByRole('checkbox', { name: 'Biên tập viên' })).not.toBeChecked();
  });
});
