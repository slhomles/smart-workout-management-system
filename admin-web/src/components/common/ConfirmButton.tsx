/** Nút thao tác phá huỷ kèm hộp thoại xác nhận khai báo (nêu đối tượng, hậu quả, loading khi chạy). */
import { Button, Modal, Typography, type ButtonProps } from 'antd';
import { useState, type ReactNode } from 'react';

export type ConfirmButtonProps = {
  label?: ReactNode;
  title: string;
  description: ReactNode;
  onConfirm: () => void | Promise<unknown>;
  danger?: boolean;
  okText?: string;
  cancelText?: string;
  icon?: ReactNode;
  buttonProps?: Omit<ButtonProps, 'onClick' | 'icon' | 'danger' | 'children'>;
  'aria-label'?: string;
};

const DEFAULT_OK_TEXT = 'Xác nhận';
const DEFAULT_CANCEL_TEXT = 'Huỷ';

function resolveOkText(okText: string | undefined, label: ReactNode): string {
  if (okText) return okText;
  if (typeof label === 'string' && label.length > 0) return label;
  return DEFAULT_OK_TEXT;
}

export function ConfirmButton({
  label,
  title,
  description,
  onConfirm,
  danger = true,
  okText,
  cancelText = DEFAULT_CANCEL_TEXT,
  icon,
  buttonProps,
  'aria-label': ariaLabel,
}: ConfirmButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolvedAriaLabel = ariaLabel ?? buttonProps?.['aria-label'];
  const resolvedOkText = resolveOkText(okText, label);

  const handleCancel = () => {
    if (!isSubmitting) setIsOpen(false);
  };

  const handleConfirm = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onConfirm();
      setIsOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <Button
        danger={danger}
        icon={icon}
        {...buttonProps}
        aria-label={resolvedAriaLabel}
        onClick={() => setIsOpen(true)}
      >
        {label}
      </Button>
      <Modal
        open={isOpen}
        title={title}
        okText={resolvedOkText}
        cancelText={cancelText}
        confirmLoading={isSubmitting}
        okButtonProps={{ danger, disabled: isSubmitting, 'aria-busy': isSubmitting }}
        cancelButtonProps={{ disabled: isSubmitting, autoFocus: true }}
        onOk={handleConfirm}
        onCancel={handleCancel}
        destroyOnHidden
      >
        <Typography.Paragraph style={{ marginBottom: 0 }}>{description}</Typography.Paragraph>
      </Modal>
    </>
  );
}
