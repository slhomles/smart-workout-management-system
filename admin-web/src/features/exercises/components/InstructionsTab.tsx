/** Tab 4 — Các bước hướng dẫn thực hiện bài tập (Form.List chuỗi, hỗ trợ đổi thứ tự). */
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Empty, Flex, Form, Input, Space, theme } from 'antd';
import type { FormListFieldData, Rule } from 'antd/es/form';

const STEP_RULES: Rule[] = [
  { required: true, whitespace: true, message: 'Vui lòng nhập nội dung bước hướng dẫn' },
];

interface InstructionStepCardProps {
  field: FormListFieldData;
  index: number;
  total: number;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
}

function InstructionStepCard({
  field,
  index,
  total,
  onMoveUp,
  onMoveDown,
  onRemove,
}: InstructionStepCardProps) {
  const stepNumber = index + 1;

  return (
    <Card
      size="small"
      extra={
        <Space size="small">
          <Button
            type="text"
            icon={<ArrowUpOutlined aria-hidden="true" />}
            aria-label={`Di chuyển bước ${stepNumber} lên`}
            disabled={index === 0}
            onClick={onMoveUp}
          />
          <Button
            type="text"
            icon={<ArrowDownOutlined aria-hidden="true" />}
            aria-label={`Di chuyển bước ${stepNumber} xuống`}
            disabled={index === total - 1}
            onClick={onMoveDown}
          />
          <Button
            danger
            type="text"
            icon={<DeleteOutlined aria-hidden="true" />}
            aria-label={`Xoá bước ${stepNumber}`}
            onClick={onRemove}
          />
        </Space>
      }
    >
      <Form.Item
        label={`Bước ${stepNumber}`}
        name={field.name}
        rules={STEP_RULES}
        style={{ marginBottom: 0 }}
      >
        <Input.TextArea rows={2} placeholder="Mô tả chi tiết động tác ở bước này" />
      </Form.Item>
    </Card>
  );
}

export function InstructionsTab() {
  const { token } = theme.useToken();

  return (
    <Form.List name="instructions">
      {(fields, { add, remove, move }) => (
        <Flex vertical gap={token.marginSM}>
          {fields.length === 0 ? (
            <Empty description="Chưa có bước hướng dẫn nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : null}
          {fields.map((field, index) => (
            <InstructionStepCard
              key={field.key}
              field={field}
              index={index}
              total={fields.length}
              onMoveUp={() => move(index, index - 1)}
              onMoveDown={() => move(index, index + 1)}
              onRemove={() => remove(field.name)}
            />
          ))}
          <div>
            <Button
              type="dashed"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => add('')}
            >
              Thêm bước hướng dẫn
            </Button>
          </div>
        </Flex>
      )}
    </Form.List>
  );
}
