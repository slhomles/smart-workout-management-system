/** Hộp thoại xác nhận rời khỏi trang khi biểu mẫu giáo án mẫu còn thay đổi chưa lưu. */
import { Modal, Typography } from 'antd';

export interface UnsavedChangesModalProps {
  isOpen: boolean;
  onStay: () => void;
  onLeave: () => void;
}

export function UnsavedChangesModal({ isOpen, onStay, onLeave }: UnsavedChangesModalProps) {
  return (
    <Modal
      open={isOpen}
      title="Rời khỏi trang chưa lưu?"
      okText="Rời đi"
      cancelText="Ở lại"
      okButtonProps={{ danger: true }}
      cancelButtonProps={{ autoFocus: true }}
      onOk={onLeave}
      onCancel={onStay}
      destroyOnHidden
    >
      <Typography.Paragraph style={{ marginBottom: 0 }}>
        Bạn có thay đổi chưa được lưu. Nếu rời khỏi trang này, các thay đổi sẽ bị mất.
      </Typography.Paragraph>
    </Modal>
  );
}
