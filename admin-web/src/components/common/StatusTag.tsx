/** Thẻ hiển thị trạng thái nghiệp vụ gồm chữ tiếng Việt và màu preset Ant Design. */
import { Tag, type TagProps } from 'antd';
import { STATUS_META } from './status-labels';

export type StatusTagProps = {
  status: string;
  label?: string;
  color?: TagProps['color'];
};

export function StatusTag({ status, label, color }: StatusTagProps) {
  const meta = STATUS_META[status];
  const resolvedLabel = label ?? meta?.label ?? status;
  const resolvedColor = color ?? meta?.color ?? 'default';

  return <Tag color={resolvedColor}>{resolvedLabel}</Tag>;
}
