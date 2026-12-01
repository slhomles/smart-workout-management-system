/** Các trường nhập liệu và quy tắc kiểm tra phía client cho biểu mẫu nhóm cơ. */
import { Button, Flex, Form, Input, InputNumber, Radio, Select, theme } from 'antd';
import type { FormInstance, RuleObject } from 'antd/es/form';
import {
  CODE_PATTERN,
  MAX_DISPLAY_ORDER,
  MAX_RECOVERY_HOURS,
  MIN_RECOVERY_HOURS,
} from '../constants';
import type { MuscleGroupFormValues, ParentOption } from '../types';

function validateCode(_rule: RuleObject, value: unknown): Promise<void> {
  const trimmed = typeof value === 'string' ? value.trim() : '';
  if (trimmed.length === 0) {
    return Promise.reject(new Error('Vui lòng nhập mã nhóm cơ'));
  }
  if (trimmed.length > 50) {
    return Promise.reject(new Error('Mã nhóm cơ tối đa 50 ký tự'));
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
    return Promise.reject(new Error('Vui lòng nhập tên nhóm cơ'));
  }
  if (trimmed.length > 100) {
    return Promise.reject(new Error('Tên nhóm cơ tối đa 100 ký tự'));
  }
  return Promise.resolve();
}

function validateOptionalText(maxLen: number, label: string) {
  return (_rule: RuleObject, value: unknown): Promise<void> => {
    const trimmed = typeof value === 'string' ? value.trim() : '';
    if (trimmed.length > maxLen) {
      return Promise.reject(new Error(`${label} tối đa ${maxLen} ký tự`));
    }
    return Promise.resolve();
  };
}

function validateRecoveryHours(_rule: RuleObject, value: unknown): Promise<void> {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return Promise.reject(new Error('Vui lòng nhập giờ phục hồi hợp lệ'));
  }
  if (value < MIN_RECOVERY_HOURS || value > MAX_RECOVERY_HOURS) {
    return Promise.reject(
      new Error(`Giờ phục hồi phải từ ${MIN_RECOVERY_HOURS} đến ${MAX_RECOVERY_HOURS} giờ`),
    );
  }
  return Promise.resolve();
}

function validateDisplayOrder(_rule: RuleObject, value: unknown): Promise<void> {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    return Promise.reject(new Error('Vui lòng nhập thứ tự hiển thị hợp lệ'));
  }
  if (value < 0 || value > MAX_DISPLAY_ORDER) {
    return Promise.reject(new Error(`Thứ tự hiển thị phải từ 0 đến ${MAX_DISPLAY_ORDER}`));
  }
  return Promise.resolve();
}

function MuscleGroupIdentityFields() {
  return (
    <>
      <Form.Item name="code" label="Mã" required rules={[{ validator: validateCode }]}>
        <Input placeholder="Ví dụ: upper_back" maxLength={50} />
      </Form.Item>
      <Form.Item name="name" label="Tên" required rules={[{ validator: validateName }]}>
        <Input placeholder="Ví dụ: Lưng giữa" />
      </Form.Item>
      <Form.Item
        name="name_en"
        label="Tên tiếng Anh"
        rules={[{ validator: validateOptionalText(100, 'Tên tiếng Anh') }]}
      >
        <Input placeholder="Ví dụ: Rhomboids" />
      </Form.Item>
    </>
  );
}

interface MuscleGroupNodeFieldsProps {
  form: FormInstance<MuscleGroupFormValues>;
  bodyRegionOptions: Array<{ value: number; label: string }>;
  parentOptions: ParentOption[];
}

function MuscleGroupNodeFields({
  form,
  bodyRegionOptions,
  parentOptions,
}: MuscleGroupNodeFieldsProps) {
  const nodeType = Form.useWatch('node_type', form) ?? 'root';

  return (
    <>
      <Form.Item
        name="node_type"
        label="Loại nút"
        rules={[{ required: true, message: 'Vui lòng chọn loại nút' }]}
      >
        <Radio.Group>
          <Radio value="root">Nhóm gốc</Radio>
          <Radio value="child">Nhóm con</Radio>
        </Radio.Group>
      </Form.Item>
      {nodeType === 'child' ? (
        <Form.Item
          name="parent_id"
          label="Nhóm cha"
          rules={[{ required: true, message: 'Vui lòng chọn nhóm cha' }]}
        >
          <Select placeholder="Chọn nhóm cha" options={parentOptions} />
        </Form.Item>
      ) : (
        <Form.Item
          name="body_region_id"
          label="Vùng cơ thể"
          rules={[{ required: true, message: 'Vui lòng chọn vùng cơ thể' }]}
        >
          <Select placeholder="Chọn vùng cơ thể" options={bodyRegionOptions} />
        </Form.Item>
      )}
    </>
  );
}

function MuscleGroupMetaFields() {
  return (
    <>
      <Form.Item
        name="heatmap_region_key"
        label="Khoá vùng heatmap"
        rules={[{ validator: validateOptionalText(50, 'Khoá vùng heatmap') }]}
      >
        <Input placeholder="Ví dụ: lats" maxLength={50} />
      </Form.Item>
      <Form.Item
        name="base_recovery_hours"
        label="Giờ phục hồi"
        required
        rules={[{ validator: validateRecoveryHours }]}
      >
        <InputNumber
          step={1}
          precision={0}
          suffix="giờ"
          placeholder="12 – 168"
          style={{ width: '100%' }}
        />
      </Form.Item>
      <Form.Item
        name="display_order"
        label="Thứ tự hiển thị"
        required
        rules={[{ validator: validateDisplayOrder }]}
      >
        <InputNumber step={1} precision={0} placeholder="0 – 32767" style={{ width: '100%' }} />
      </Form.Item>
      <Form.Item name="description" label="Mô tả">
        <Input.TextArea rows={3} placeholder="Mô tả chức năng nhóm cơ" />
      </Form.Item>
    </>
  );
}

export interface MuscleGroupFormFieldsProps {
  form: FormInstance<MuscleGroupFormValues>;
  bodyRegionOptions: Array<{ value: number; label: string }>;
  parentOptions: ParentOption[];
  isSubmitting: boolean;
  onCancel: () => void;
}

export function MuscleGroupFormFields({
  form,
  bodyRegionOptions,
  parentOptions,
  isSubmitting,
  onCancel,
}: MuscleGroupFormFieldsProps) {
  const { token } = theme.useToken();

  return (
    <>
      <MuscleGroupIdentityFields />
      <MuscleGroupNodeFields
        form={form}
        bodyRegionOptions={bodyRegionOptions}
        parentOptions={parentOptions}
      />
      <MuscleGroupMetaFields />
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
