/** Bảng dịch mã hành động và loại tài nguyên sang nhãn tiếng Việt cho nhật ký quản trị. */

export const ACTION_LABELS: Record<string, string> = {
  'user.lock': 'Khoá tài khoản',
  'user.unlock': 'Mở khoá tài khoản',
  'user.roles_update': 'Cập nhật vai trò',
  'user.update': 'Cập nhật người dùng',
  'user.delete': 'Xoá người dùng',
  'user.device_revoke': 'Thu hồi thiết bị',
  'exercise.create': 'Tạo bài tập',
  'exercise.update': 'Cập nhật bài tập',
  'exercise.delete': 'Xoá bài tập',
  'exercise.publish': 'Xuất bản bài tập',
  'exercise.archive': 'Lưu trữ bài tập',
  'exercise.media_add': 'Thêm media bài tập',
  'exercise.media_remove': 'Gỡ media bài tập',
  'video_job.retry': 'Chạy lại job video',
};

export const RESOURCE_TYPE_LABELS: Record<string, string> = {
  user: 'Người dùng',
  exercise: 'Bài tập',
  video_job: 'Job video',
};

export function getActionLabel(code: string): string {
  return Object.hasOwn(ACTION_LABELS, code) ? ACTION_LABELS[code] : code;
}

export function getResourceTypeLabel(code: string): string {
  return Object.hasOwn(RESOURCE_TYPE_LABELS, code) ? RESOURCE_TYPE_LABELS[code] : code;
}
