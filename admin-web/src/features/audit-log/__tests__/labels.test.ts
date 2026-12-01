/** Unit test cho bảng dịch nhãn hành động và loại tài nguyên nhật ký quản trị (ADAL-18). */
import { describe, expect, it } from 'vitest';
import {
  ACTION_LABELS,
  RESOURCE_TYPE_LABELS,
  getActionLabel,
  getResourceTypeLabel,
} from '../labels';

const EXPECTED_ACTION_ENTRIES: ReadonlyArray<[string, string]> = [
  ['user.lock', 'Khoá tài khoản'],
  ['user.unlock', 'Mở khoá tài khoản'],
  ['user.roles_update', 'Cập nhật vai trò'],
  ['user.update', 'Cập nhật người dùng'],
  ['user.delete', 'Xoá người dùng'],
  ['user.device_revoke', 'Thu hồi thiết bị'],
  ['exercise.create', 'Tạo bài tập'],
  ['exercise.update', 'Cập nhật bài tập'],
  ['exercise.delete', 'Xoá bài tập'],
  ['exercise.publish', 'Xuất bản bài tập'],
  ['exercise.archive', 'Lưu trữ bài tập'],
  ['exercise.media_add', 'Thêm media bài tập'],
  ['exercise.media_remove', 'Gỡ media bài tập'],
  ['video_job.retry', 'Chạy lại job video'],
];

const EXPECTED_RESOURCE_ENTRIES: ReadonlyArray<[string, string]> = [
  ['user', 'Người dùng'],
  ['exercise', 'Bài tập'],
  ['video_job', 'Job video'],
];

describe('ADAL-18: nhãn tiếng Việt cho action và resource_type', () => {
  it('ADAL-18 getActionLabel trả đúng nhãn tiếng Việt cho đủ 14 mã theo đúng thứ tự spec', () => {
    expect(Object.entries(ACTION_LABELS)).toEqual(EXPECTED_ACTION_ENTRIES);

    for (const [code, label] of EXPECTED_ACTION_ENTRIES) {
      expect(getActionLabel(code)).toBe(label);
    }
  });

  it('ADAL-18 getActionLabel trả nguyên mã khi gặp mã không có trong bảng hoặc thuộc tính prototype', () => {
    expect(getActionLabel('foo.bar')).toBe('foo.bar');
    expect(getActionLabel('')).toBe('');
    expect(getActionLabel('toString')).toBe('toString');
    expect(getActionLabel('constructor')).toBe('constructor');
  });

  it('ADAL-18 getResourceTypeLabel trả đúng nhãn tiếng Việt cho đủ 3 loại và giữ nguyên mã lạ', () => {
    expect(Object.entries(RESOURCE_TYPE_LABELS)).toEqual(EXPECTED_RESOURCE_ENTRIES);

    for (const [code, label] of EXPECTED_RESOURCE_ENTRIES) {
      expect(getResourceTypeLabel(code)).toBe(label);
    }

    expect(getResourceTypeLabel('other')).toBe('other');
    expect(getResourceTypeLabel('')).toBe('');
    expect(getResourceTypeLabel('toString')).toBe('toString');
  });
});
