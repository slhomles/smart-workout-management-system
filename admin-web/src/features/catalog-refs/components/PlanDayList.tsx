/** Danh sách các buổi tập (Form.List) của biểu mẫu giáo án mẫu, hỗ trợ thêm/xoá/đổi thứ tự. */
import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Col, Flex, Form, Input, Row, Space, theme, Typography } from 'antd';
import type { FormInstance, FormListFieldData } from 'antd/es/form';
import type { PlanTemplateFormValues } from '../types';
import { PlanExerciseFields } from './PlanExerciseFields';
import { validateDayName, validateDaysList } from './plan-exercise-validators';
import { createEmptyDay } from './plan-template-editor-helpers';

interface PlanDayCardProps {
  form: FormInstance<PlanTemplateFormValues>;
  dayField: FormListFieldData;
  dayIndex: number;
  totalDays: number;
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onRemove: () => void;
  onStructureChange: () => void;
}

function PlanDayCard({
  form,
  dayField,
  dayIndex,
  totalDays,
  knownLabels,
  onRememberLabel,
  onMoveUp,
  onMoveDown,
  onRemove,
  onStructureChange,
}: PlanDayCardProps) {
  const { token } = theme.useToken();
  const dayNumber = dayIndex + 1;

  return (
    <section aria-label={`Buổi ${dayNumber}`}>
      <Card
        title={
          <Typography.Title level={3} style={{ margin: 0, fontSize: token.fontSizeHeading5 }}>
            Buổi {dayNumber}
          </Typography.Title>
        }
        extra={
          <Space size="small">
            <Button
              type="text"
              icon={<ArrowUpOutlined aria-hidden="true" />}
              aria-label={`Chuyển buổi ${dayNumber} lên`}
              disabled={dayIndex === 0}
              onClick={onMoveUp}
            />
            <Button
              type="text"
              icon={<ArrowDownOutlined aria-hidden="true" />}
              aria-label={`Chuyển buổi ${dayNumber} xuống`}
              disabled={dayIndex === totalDays - 1}
              onClick={onMoveDown}
            />
            <Button
              danger
              type="text"
              icon={<DeleteOutlined aria-hidden="true" />}
              aria-label={`Xoá buổi ${dayNumber}`}
              onClick={onRemove}
            />
          </Space>
        }
      >
        <Row gutter={token.marginMD}>
          <Col xs={24} md={12}>
            <Form.Item
              name={[dayField.name, 'name']}
              label="Tên buổi"
              required
              rules={[{ validator: validateDayName }]}
            >
              <Input placeholder="Ví dụ: Kéo lưng" maxLength={100} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name={[dayField.name, 'notes']} label="Ghi chú">
              <Input placeholder="Ghi chú cho buổi tập (tuỳ chọn)" />
            </Form.Item>
          </Col>
        </Row>
        <PlanExerciseFields
          form={form}
          dayIndex={dayIndex}
          dayFieldName={dayField.name}
          knownLabels={knownLabels}
          onRememberLabel={onRememberLabel}
          onStructureChange={onStructureChange}
        />
      </Card>
    </section>
  );
}

export interface PlanDayListProps {
  form: FormInstance<PlanTemplateFormValues>;
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
  onStructureChange: () => void;
}

export function PlanDayList({
  form,
  knownLabels,
  onRememberLabel,
  onStructureChange,
}: PlanDayListProps) {
  const { token } = theme.useToken();

  return (
    <Card
      title={
        <Typography.Title level={2} style={{ margin: 0, fontSize: token.fontSizeHeading4 }}>
          Các buổi tập
        </Typography.Title>
      }
    >
      <Form.List name="days" rules={[{ validator: validateDaysList }]}>
        {(fields, { add, remove, move }, { errors }) => (
          <Flex vertical gap={token.marginMD}>
            {fields.map((dayField, dayIndex) => (
              <PlanDayCard
                key={dayField.key}
                form={form}
                dayField={dayField}
                dayIndex={dayIndex}
                totalDays={fields.length}
                knownLabels={knownLabels}
                onRememberLabel={onRememberLabel}
                onMoveUp={() => {
                  move(dayIndex, dayIndex - 1);
                  onStructureChange();
                }}
                onMoveDown={() => {
                  move(dayIndex, dayIndex + 1);
                  onStructureChange();
                }}
                onRemove={() => {
                  remove(dayField.name);
                  onStructureChange();
                }}
                onStructureChange={onStructureChange}
              />
            ))}
            <Form.ErrorList errors={errors} />
            <Button
              type="dashed"
              block
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => {
                add(createEmptyDay());
                onStructureChange();
              }}
            >
              Thêm buổi
            </Button>
          </Flex>
        )}
      </Form.List>
    </Card>
  );
}
