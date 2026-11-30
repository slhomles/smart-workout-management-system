// Unit test logic thuần cho feature users (docs/features/admin-users.md §5 ADMU-22).
import { describe, expect, it } from 'vitest';

import {
  getRoleLabel,
  getUserStatusLabel,
  ROLE_LABELS,
  USER_STATUS_LABELS,
} from '@/features/users/labels';
import {
  buildUserListQuery,
  isUserStatus,
  parseStatusParam,
  USER_LIST_LIMIT,
} from '@/features/users/list-query';
import { isRoleCode, ROLE_CODES, USER_STATUSES } from '@/features/users/types';

describe('users labels', () => {
  it('ADMU-22 nhãn trạng thái cho 4 giá trị UserStatus', () => {
    expect(getUserStatusLabel('active')).toBe('Đang hoạt động');
    expect(getUserStatusLabel('locked')).toBe('Đã khoá');
    expect(getUserStatusLabel('disabled')).toBe('Đã vô hiệu');
    expect(getUserStatusLabel('pending_verification')).toBe('Chờ xác thực email');
    expect(Object.keys(USER_STATUS_LABELS).sort()).toEqual([...USER_STATUSES].sort());
  });

  it('ADMU-22 nhãn trạng thái trả nguyên chuỗi với giá trị lạ', () => {
    expect(getUserStatusLabel('banned')).toBe('banned');
    expect(getUserStatusLabel('')).toBe('');
    expect(getUserStatusLabel('ACTIVE')).toBe('ACTIVE');
    expect(getUserStatusLabel('toString')).toBe('toString');
  });

  it('ADMU-22 nhãn role cho user, content_editor, admin và giữ thứ tự cố định', () => {
    expect(ROLE_CODES).toEqual(['user', 'content_editor', 'admin']);
    expect(getRoleLabel('user')).toBe('Người dùng');
    expect(getRoleLabel('content_editor')).toBe('Biên tập viên');
    expect(getRoleLabel('admin')).toBe('Quản trị viên');
    expect(Object.keys(ROLE_LABELS)).toEqual([...ROLE_CODES]);
  });

  it('ADMU-22 nhãn role trả nguyên chuỗi với giá trị lạ', () => {
    expect(getRoleLabel('superadmin')).toBe('superadmin');
    expect(getRoleLabel('')).toBe('');
    expect(getRoleLabel('ADMIN')).toBe('ADMIN');
    expect(getRoleLabel('constructor')).toBe('constructor');
  });

  it('ADMU-22 isRoleCode phân biệt mã role hợp lệ và không hợp lệ', () => {
    expect(isRoleCode('user')).toBe(true);
    expect(isRoleCode('content_editor')).toBe(true);
    expect(isRoleCode('admin')).toBe(true);
    expect(isRoleCode('premium')).toBe(false);
    expect(isRoleCode('')).toBe(false);
    expect(isRoleCode(null)).toBe(false);
    expect(isRoleCode(undefined)).toBe(false);
    expect(isRoleCode(123)).toBe(false);
  });
});

describe('users list-query', () => {
  it('ADMU-22 isUserStatus nhận diện đúng trạng thái hợp lệ và không hợp lệ', () => {
    for (const status of USER_STATUSES) {
      expect(isUserStatus(status)).toBe(true);
    }
    expect(isUserStatus('banned')).toBe(false);
    expect(isUserStatus('LOCKED')).toBe(false);
    expect(isUserStatus('')).toBe(false);
    expect(isUserStatus(null)).toBe(false);
    expect(isUserStatus(undefined)).toBe(false);
    expect(isUserStatus(42)).toBe(false);
    expect(isUserStatus({})).toBe(false);
  });

  it('ADMU-22 parseStatusParam bỏ giá trị rỗng hoặc không hợp lệ đọc từ URL', () => {
    expect(parseStatusParam('disabled')).toBe('disabled');
    expect(parseStatusParam('pending_verification')).toBe('pending_verification');
    expect(parseStatusParam('banned')).toBeUndefined();
    expect(parseStatusParam('LOCKED')).toBeUndefined();
    expect(parseStatusParam('')).toBeUndefined();
    expect(parseStatusParam(null)).toBeUndefined();
    expect(parseStatusParam(undefined)).toBeUndefined();
  });

  it('ADMU-22 dựng query bỏ status rỗng và cursor rỗng', () => {
    expect(USER_LIST_LIMIT).toBe(20);

    const fromEmptyStatus = buildUserListQuery({ status: '' });
    expect(fromEmptyStatus).toEqual({ limit: 20 });
    expect(fromEmptyStatus).not.toHaveProperty('status');
    expect(fromEmptyStatus).not.toHaveProperty('cursor');

    const fromEmptyBoth = buildUserListQuery({ status: '', cursor: '' });
    expect(fromEmptyBoth).toEqual({ limit: 20 });
    expect(fromEmptyBoth).not.toHaveProperty('status');
    expect(fromEmptyBoth).not.toHaveProperty('cursor');

    const fromEmptyObject = buildUserListQuery({});
    expect(fromEmptyObject).toEqual({ limit: 20 });
    expect(fromEmptyObject).not.toHaveProperty('status');
    expect(fromEmptyObject).not.toHaveProperty('cursor');
  });

  it('ADMU-22 dựng query giữ status và cursor hợp lệ', () => {
    expect(buildUserListQuery({ status: 'locked', cursor: 'c2' })).toEqual({
      limit: 20,
      status: 'locked',
      cursor: 'c2',
    });

    const onlyStatus = buildUserListQuery({ status: 'active' });
    expect(onlyStatus).toEqual({ limit: 20, status: 'active' });
    expect(onlyStatus).not.toHaveProperty('cursor');

    const onlyCursor = buildUserListQuery({ cursor: 'c3' });
    expect(onlyCursor).toEqual({ limit: 20, cursor: 'c3' });
    expect(onlyCursor).not.toHaveProperty('status');
  });

  it('ADMU-22 dựng query bỏ status không hợp lệ đọc từ URL', () => {
    const invalidStatus = buildUserListQuery({ status: 'banned' });
    expect(invalidStatus).toEqual({ limit: 20 });
    expect(invalidStatus).not.toHaveProperty('status');

    const invalidWithNullCursor = buildUserListQuery({ status: 'banned', cursor: null });
    expect(invalidWithNullCursor).toEqual({ limit: 20 });
    expect(invalidWithNullCursor).not.toHaveProperty('status');
    expect(invalidWithNullCursor).not.toHaveProperty('cursor');

    const invalidStatusValidCursor = buildUserListQuery({ status: 'LOCKED', cursor: 'c2' });
    expect(invalidStatusValidCursor).toEqual({ limit: 20, cursor: 'c2' });
    expect(invalidStatusValidCursor).not.toHaveProperty('status');
  });
});
