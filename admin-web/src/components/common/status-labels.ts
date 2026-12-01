/** Bảng ánh xạ nhãn tiếng Việt và màu preset Ant Design cho trạng thái nghiệp vụ. */
import type { TagProps } from 'antd';

export type StatusMeta = {
  label: string;
  color: NonNullable<TagProps['color']>;
};

export const STATUS_META: Record<string, StatusMeta> = {
  active: { label: 'Hoạt động', color: 'success' },
  locked: { label: 'Đã khoá', color: 'warning' },
  disabled: { label: 'Vô hiệu hoá', color: 'error' },
  pending_verification: { label: 'Chờ xác thực', color: 'gold' },
  draft: { label: 'Nháp', color: 'default' },
  published: { label: 'Đã xuất bản', color: 'success' },
  archived: { label: 'Lưu trữ', color: 'purple' },
  queued: { label: 'Đang chờ', color: 'blue' },
  processing: { label: 'Đang xử lý', color: 'processing' },
  completed: { label: 'Hoàn thành', color: 'success' },
  failed: { label: 'Thất bại', color: 'error' },
  cancelled: { label: 'Đã huỷ', color: 'default' },
};
