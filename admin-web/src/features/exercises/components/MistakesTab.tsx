/** Tab 5 — Danh sách lỗi thường gặp của bài tập (Form.List, chặn trùng mã lỗi). */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import {
  Button,
  Card,
  Col,
  Empty,
  Flex,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Switch,
  theme,
} from 'antd';
import type { FormListFieldData, Rule } from 'antd/es/form';
import { JOINT_TYPE_LABELS } from '../constants';
import { JOINT_TYPES } from '../types';

const MISTAKE_CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/;
const MAX_CODE_LENGTH = 60;
const MAX_TITLE_LENGTH = 150;
const MAX_DISPLAY_ORDER = 32767;

const JOINT_OPTIONS = JOINT_TYPES.map((value) => ({
  value,
  label: JOINT_TYPE_LABELS[value],
}));

const TITLE_RULES: Rule[] = [
  { required: true, whitespace: true, message: 'Vui lòng nhập tiêu đề lỗi' },
  {
    validator: (_rule, value: string | undefined) => {
      if (typeof value !== 'string') return Promise.resolve();
      if (value.trim().length > MAX_TITLE_LENGTH) {
        return Promise.reject(new Error(`Tiêu đề lỗi tối đa ${MAX_TITLE_LENGTH} ký tự`));
      }
      return Promise.resolve();
    },
  },
];

function createUniqueCodeRule(currentIndex: number): Rule {
  return ({ getFieldValue }) => ({
    validator: (_rule, value: string | undefined) => {
      const normalized = typeof value === 'string' ? value.trim() : '';
      if (!normalized) return Promise.resolve();
      const rows = (getFieldValue('mistakes') as Array<{ code?: string }> | undefined) ?? [];
      const hasDuplicate = rows.some(
        (row, idx) => idx !== currentIndex && (row?.code ?? '').trim() === normalized,
      );
      return hasDuplicate
        ? Promise.reject(new Error('Mã lỗi bị trùng với dòng khác'))
        : Promise.resolve();
    },
  });
}

function buildCodeRules(index: number): Rule[] {
  return [
    { required: true, whitespace: true, message: 'Vui lòng nhập mã lỗi' },
    { max: MAX_CODE_LENGTH, message: `Mã lỗi tối đa ${MAX_CODE_LENGTH} ký tự` },
    {
      pattern: MISTAKE_CODE_PATTERN,
      message: 'Mã lỗi phải bắt đầu bằng chữ in hoa và chỉ gồm chữ in hoa, số, dấu gạch dưới',
    },
    createUniqueCodeRule(index),
  ];
}

interface MistakeRowCardProps {
  field: FormListFieldData;
  index: number;
  onRemove: () => void;
}

function MistakeRowCard({ field, index, onRemove }: MistakeRowCardProps) {
  const { token } = theme.useToken();
  const rowNumber = index + 1;

  return (
    <Card
      size="small"
      title={`Lỗi ${rowNumber}`}
      extra={
        <Button
          danger
          type="text"
          icon={<DeleteOutlined aria-hidden="true" />}
          aria-label={`Xoá lỗi ${rowNumber}`}
          onClick={onRemove}
        />
      }
    >
      <Row gutter={token.marginSM}>
        <Col xs={24} md={12}>
          <Form.Item label="Mã lỗi" name={[field.name, 'code']} rules={buildCodeRules(index)}>
            <Input maxLength={MAX_CODE_LENGTH} placeholder="Ví dụ: ROUND_BACK" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label="Tiêu đề lỗi" name={[field.name, 'title']} rules={TITLE_RULES}>
            <Input maxLength={MAX_TITLE_LENGTH} placeholder="Ví dụ: Cong lưng khi kéo" />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item label="Khớp nguy cơ" name={[field.name, 'at_risk_joint']}>
            <Select allowClear placeholder="Chọn khớp nguy cơ" options={JOINT_OPTIONS} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item label="Thứ tự hiển thị" name={[field.name, 'display_order']}>
            <InputNumber min={0} max={MAX_DISPLAY_ORDER} style={{ width: '100%' }} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item
            label="AI phát hiện được"
            name={[field.name, 'is_ai_detectable']}
            valuePropName="checked"
          >
            <Switch />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label="Mô tả lỗi" name={[field.name, 'description']}>
            <Input.TextArea rows={2} placeholder="Mô tả sai tư thế và hậu quả" />
          </Form.Item>
        </Col>
        <Col xs={24} md={12}>
          <Form.Item label="Gợi ý khắc phục" name={[field.name, 'correction_cue']}>
            <Input.TextArea rows={2} placeholder="Hướng dẫn ngắn để người tập sửa ngay" />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  );
}

export function MistakesTab() {
  const { token } = theme.useToken();

  return (
    <Form.List name="mistakes">
      {(fields, { add, remove }) => (
        <Flex vertical gap={token.marginSM}>
          {fields.length === 0 ? (
            <Empty description="Chưa có lỗi thường gặp nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : null}
          {fields.map((field, index) => (
            <MistakeRowCard
              key={field.key}
              field={field}
              index={index}
              onRemove={() => remove(field.name)}
            />
          ))}
          <div>
            <Button
              type="dashed"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() =>
                add({
                  code: '',
                  title: '',
                  description: null,
                  correction_cue: null,
                  at_risk_joint: null,
                  is_ai_detectable: false,
                  display_order: fields.length + 1,
                })
              }
            >
              Thêm lỗi thường gặp
            </Button>
          </div>
        </Flex>
      )}
    </Form.List>
  );
}
