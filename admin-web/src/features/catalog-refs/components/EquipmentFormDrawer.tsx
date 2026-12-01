/** Drawer tạo và sửa thiết bị: nhập mã, tên, nhóm, từ đồng nghĩa, nhãn AI; hỏi khi đóng lúc chưa lưu. */
import { Alert, Button, Drawer, Flex, Form, Input, Modal, Select, Skeleton, theme } from 'antd';
import type { RuleObject } from 'antd/es/form';
import { ErrorState } from '@/components/common';
import { getErrorCode } from '@/services/api/errors';
import { CODE_PATTERN, PERMISSION_DENIED_MESSAGE } from '../constants';
import type { EquipmentFormValues } from '../types';
import { useEquipmentForm } from './use-equipment-form';

export interface EquipmentFormDrawerProps {
  open: boolean;
  editingId: number | null;
  onClose: () => void;
  onSuccess: (message: string) => void;
  onNotFound: (message: string) => void;
}

const AI_LABEL_EXTRA =
  'Trùng tên lớp của mô hình nhận diện thiết bị; mỗi nhãn chỉ thuộc một thiết bị.';

function validateCode(_rule: RuleObject, value: unknown): Promise<void> {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length === 0) {
    return Promise.reject(new Error('Vui lòng nhập mã thiết bị'));
  }
  if (trimmed.length > 50) {
    return Promise.reject(new Error('Mã thiết bị tối đa 50 ký tự'));
  }
  if (!CODE_PATTERN.test(trimmed)) {
    return Promise.reject(
      new Error('Mã chỉ gồm chữ thường, số và dấu gạch dưới, bắt đầu bằng chữ cái'),
    );
  }
  return Promise.resolve();
}

function validateName(_rule: RuleObject, value: unknown): Promise<void> {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length === 0) {
    return Promise.reject(new Error('Vui lòng nhập tên thiết bị'));
  }
  if (trimmed.length > 100) {
    return Promise.reject(new Error('Tên thiết bị tối đa 100 ký tự'));
  }
  return Promise.resolve();
}

function validateOptionalNameEn(_rule: RuleObject, value: unknown): Promise<void> {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length > 100) {
    return Promise.reject(new Error('Tên tiếng Anh tối đa 100 ký tự'));
  }
  return Promise.resolve();
}

interface EquipmentFormFieldsProps {
  categoryOptions: Array<{ value: number; label: string }>;
  isSubmitting: boolean;
  onCancel: () => void;
}

function EquipmentFormFields({
  categoryOptions,
  isSubmitting,
  onCancel,
}: EquipmentFormFieldsProps) {
  const { token } = theme.useToken();

  return (
    <>
      <Form.Item name="code" label="Mã" required rules={[{ validator: validateCode }]}>
        <Input placeholder="Ví dụ: cable_crossover" maxLength={50} autoFocus />
      </Form.Item>
      <Form.Item name="name" label="Tên" required rules={[{ validator: validateName }]}>
        <Input placeholder="Ví dụ: Máy kéo cáp đôi" />
      </Form.Item>
      <Form.Item name="name_en" label="Tên tiếng Anh" rules={[{ validator: validateOptionalNameEn }]}>
        <Input placeholder="Ví dụ: Cable Crossover Machine" />
      </Form.Item>
      <Form.Item
        name="category_id"
        label="Nhóm thiết bị"
        rules={[{ required: true, message: 'Vui lòng chọn nhóm thiết bị' }]}
      >
        <Select placeholder="Chọn nhóm thiết bị" options={categoryOptions} />
      </Form.Item>
      <Form.Item name="description" label="Mô tả">
        <Input.TextArea rows={3} placeholder="Mô tả ngắn về thiết bị" />
      </Form.Item>
      <Form.Item name="synonyms" label="Từ đồng nghĩa">
        <Select
          mode="tags"
          tokenSeparators={[',']}
          notFoundContent={null}
          placeholder="Nhập từ đồng nghĩa rồi nhấn Enter"
        />
      </Form.Item>
      <Form.Item name="ai_labels" label="Nhãn AI" extra={AI_LABEL_EXTRA}>
        <Select
          mode="tags"
          tokenSeparators={[',']}
          notFoundContent={null}
          placeholder="Nhập nhãn AI rồi nhấn Enter"
        />
      </Form.Item>
      <Form.Item style={{ marginBottom: 0 }}>
        <Flex justify="flex-end" gap={token.marginSM}>
          <Button onClick={onCancel} disabled={isSubmitting}>
            Huỷ
          </Button>
          <Button type="primary" htmlType="submit" loading={isSubmitting}>
            Lưu
          </Button>
        </Flex>
      </Form.Item>
    </>
  );
}

interface DrawerDetailBodyProps {
  isEditMode: boolean;
  isDetailPending: boolean;
  isDetailError: boolean;
  detailError: unknown;
  onRetryDetail: () => void;
  submitError: string | null;
  onClearSubmitError: () => void;
  form: ReturnType<typeof useEquipmentForm>['form'];
  categoryOptions: Array<{ value: number; label: string }>;
  isSubmitting: boolean;
  onValuesChange: () => void;
  onFinish: (values: EquipmentFormValues) => void;
  onCancel: () => void;
}

function DrawerDetailBody(props: DrawerDetailBodyProps) {
  const { token } = theme.useToken();

  if (props.isEditMode && props.isDetailPending) {
    return <Skeleton active paragraph={{ rows: 6 }} />;
  }

  if (props.isEditMode && props.isDetailError) {
    const code = getErrorCode(props.detailError);
    if (code === 'not_found') return null;
    if (code === 'permission_denied') {
      return <Alert type="error" role="alert" showIcon title={PERMISSION_DENIED_MESSAGE} />;
    }
    return <ErrorState error={props.detailError} onRetry={props.onRetryDetail} />;
  }

  return (
    <>
      {props.submitError ? (
        <Alert
          type="error"
          role="alert"
          showIcon
          closable={{ onClose: props.onClearSubmitError }}
          title={props.submitError}
          style={{ marginBottom: token.marginMD }}
        />
      ) : null}
      <Form<EquipmentFormValues>
        form={props.form}
        layout="vertical"
        onValuesChange={props.onValuesChange}
        onFinish={props.onFinish}
      >
        <EquipmentFormFields
          categoryOptions={props.categoryOptions}
          isSubmitting={props.isSubmitting}
          onCancel={props.onCancel}
        />
      </Form>
    </>
  );
}

export function EquipmentFormDrawer(props: EquipmentFormDrawerProps) {
  const state = useEquipmentForm(props);
  const title = state.isEditMode ? 'Sửa thiết bị' : 'Thêm thiết bị';

  return (
    <>
      <Drawer
        open={props.open}
        title={title}
        size="large"
        destroyOnHidden
        onClose={state.requestClose}
      >
        <DrawerDetailBody
          isEditMode={state.isEditMode}
          isDetailPending={state.detailQuery.isPending}
          isDetailError={state.detailQuery.isError}
          detailError={state.detailQuery.error}
          onRetryDetail={() => void state.detailQuery.refetch()}
          submitError={state.submitError}
          onClearSubmitError={state.clearSubmitError}
          form={state.form}
          categoryOptions={state.categoryOptions}
          isSubmitting={state.isSubmitting}
          onValuesChange={state.markDirty}
          onFinish={(values) => void state.submitValues(values)}
          onCancel={state.requestClose}
        />
      </Drawer>
      <Modal
        open={state.isConfirmDiscardOpen}
        title="Đóng biểu mẫu chưa lưu?"
        okText="Bỏ thay đổi"
        cancelText="Ở lại"
        okButtonProps={{ danger: true }}
        cancelButtonProps={{ autoFocus: true }}
        onOk={state.confirmDiscard}
        onCancel={state.cancelDiscard}
        destroyOnHidden
      >
        Các thay đổi chưa lưu sẽ bị mất nếu bạn đóng biểu mẫu này.
      </Modal>
    </>
  );
}
