/** Danh sách bài tập lồng trong một buổi của biểu mẫu giáo án mẫu (Form.List). */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Flex, Form, Row, theme, Typography } from 'antd';
import type { FormInstance, FormListFieldData } from 'antd/es/form';
import type { PlanTemplateFormValues } from '../types';
import {
  ExerciseMetricsFields,
  ExercisePrimaryFields,
  ExerciseTempoFields,
} from './PlanExerciseInputs';
import { validateDayExercises } from './plan-exercise-validators';
import { createEmptyExercise } from './plan-template-editor-helpers';

interface PlanExerciseCardProps {
  form: FormInstance<PlanTemplateFormValues>;
  dayIndex: number;
  dayFieldName: number;
  exIndex: number;
  exField: FormListFieldData;
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
  onRemove: () => void;
}

function PlanExerciseCard({
  form,
  dayIndex,
  dayFieldName,
  exIndex,
  exField,
  knownLabels,
  onRememberLabel,
  onRemove,
}: PlanExerciseCardProps) {
  const { token } = theme.useToken();
  const groupLabel = `Bài ${exIndex + 1} của buổi ${dayIndex + 1}`;

  return (
    <div role="group" aria-label={groupLabel}>
      <Card
        size="small"
        type="inner"
        title={<Typography.Text strong>Bài {exIndex + 1}</Typography.Text>}
        extra={
          <Button
            danger
            type="text"
            icon={<DeleteOutlined aria-hidden="true" />}
            aria-label={`Xoá bài ${exIndex + 1} của buổi ${dayIndex + 1}`}
            onClick={onRemove}
          />
        }
      >
        <Row gutter={token.marginSM}>
          <ExercisePrimaryFields
            form={form}
            dayFieldName={dayFieldName}
            exField={exField}
            knownLabels={knownLabels}
            onRememberLabel={onRememberLabel}
          />
          <ExerciseMetricsFields exField={exField} />
          <ExerciseTempoFields form={form} dayFieldName={dayFieldName} exField={exField} />
        </Row>
      </Card>
    </div>
  );
}

export interface PlanExerciseFieldsProps {
  form: FormInstance<PlanTemplateFormValues>;
  dayIndex: number;
  dayFieldName: number;
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
  onStructureChange: () => void;
}

export function PlanExerciseFields({
  form,
  dayIndex,
  dayFieldName,
  knownLabels,
  onRememberLabel,
  onStructureChange,
}: PlanExerciseFieldsProps) {
  const { token } = theme.useToken();

  return (
    <Form.List
      name={[dayFieldName, 'exercises']}
      rules={[{ validator: validateDayExercises }]}
    >
      {(fields, { add, remove }, { errors }) => (
        <Flex vertical gap={token.marginSM}>
          {fields.map((exField, exIndex) => (
            <PlanExerciseCard
              key={exField.key}
              form={form}
              dayIndex={dayIndex}
              dayFieldName={dayFieldName}
              exIndex={exIndex}
              exField={exField}
              knownLabels={knownLabels}
              onRememberLabel={onRememberLabel}
              onRemove={() => {
                remove(exField.name);
                onStructureChange();
              }}
            />
          ))}
          <Form.ErrorList errors={errors} />
          <div>
            <Button
              type="dashed"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => {
                add(createEmptyExercise());
                onStructureChange();
              }}
            >
              Thêm bài
            </Button>
          </div>
        </Flex>
      )}
    </Form.List>
  );
}
