/** Các nhóm ô nhập chỉ tiêu bài tập trong một buổi (bài tập/hiệp/rep, thông số phụ và tempo). */
import { Col, Form, Input, InputNumber } from 'antd';
import type { FormInstance, FormListFieldData } from 'antd/es/form';
import type { PlanTemplateFormValues } from '../types';
import { ExercisePicker } from './ExercisePicker';
import {
  EXERCISE_FIELD_RULES,
  formatDecimalComma,
  parseDecimalComma,
  validateRepsMaxVsMin,
  validateRepsOrDuration,
  validateTempoGroup,
} from './plan-exercise-validators';

export interface ExerciseFieldBaseProps {
  form: FormInstance<PlanTemplateFormValues>;
  dayFieldName: number;
  exField: FormListFieldData;
}

export interface ExercisePrimaryFieldsProps extends ExerciseFieldBaseProps {
  knownLabels: ReadonlyMap<number, string>;
  onRememberLabel: (id: number, label: string) => void;
}

export function ExercisePrimaryFields({
  form,
  dayFieldName,
  exField,
  knownLabels,
  onRememberLabel,
}: ExercisePrimaryFieldsProps) {
  const basePath = ['days', dayFieldName, 'exercises', exField.name];

  return (
    <>
      <Col xs={24} md={12}>
        <Form.Item
          name={[exField.name, 'exercise_id']}
          label="Bài tập"
          rules={EXERCISE_FIELD_RULES.exercise}
        >
          <ExercisePicker knownLabels={knownLabels} onRememberLabel={onRememberLabel} />
        </Form.Item>
      </Col>
      <Col xs={12} md={4}>
        <Form.Item
          name={[exField.name, 'target_sets']}
          label="Số hiệp"
          required
          rules={EXERCISE_FIELD_RULES.sets}
        >
          <InputNumber step={1} precision={0} placeholder="1 – 20" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={4}>
        <Form.Item
          name={[exField.name, 'target_reps_min']}
          label="Rep tối thiểu"
          dependencies={[[...basePath, 'target_duration_seconds']]}
          rules={[
            ...EXERCISE_FIELD_RULES.reps,
            { validator: validateRepsOrDuration(form, dayFieldName, exField.name) },
          ]}
        >
          <InputNumber step={1} precision={0} placeholder="1 – 100" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={4}>
        <Form.Item
          name={[exField.name, 'target_reps_max']}
          label="Rep tối đa"
          dependencies={[[...basePath, 'target_reps_min']]}
          rules={[
            ...EXERCISE_FIELD_RULES.reps,
            { validator: validateRepsMaxVsMin(form, dayFieldName, exField.name) },
          ]}
        >
          <InputNumber step={1} precision={0} placeholder="1 – 100" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
    </>
  );
}

export function ExerciseMetricsFields({ exField }: { exField: FormListFieldData }) {
  return (
    <>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'target_duration_seconds']}
          label="Thời gian mỗi hiệp"
          rules={EXERCISE_FIELD_RULES.duration}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'target_weight_kg']}
          label="Mức tạ"
          rules={EXERCISE_FIELD_RULES.weight}
        >
          <InputNumber
            step={0.5}
            suffix="kg"
            formatter={formatDecimalComma}
            parser={parseDecimalComma}
            style={{ width: '100%' }}
          />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name={[exField.name, 'target_rpe']} label="RPE" rules={EXERCISE_FIELD_RULES.rpe}>
          <InputNumber
            step={0.5}
            placeholder="1 – 10"
            formatter={formatDecimalComma}
            parser={parseDecimalComma}
            style={{ width: '100%' }}
          />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'rest_seconds']}
          label="Nghỉ"
          rules={EXERCISE_FIELD_RULES.rest}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
    </>
  );
}

export function ExerciseTempoFields({ form, dayFieldName, exField }: ExerciseFieldBaseProps) {
  const basePath = ['days', dayFieldName, 'exercises', exField.name];

  return (
    <>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'tempo_eccentric_s']}
          label="Hạ"
          dependencies={[
            [...basePath, 'tempo_pause_bottom_s'],
            [...basePath, 'tempo_concentric_s'],
            [...basePath, 'tempo_pause_top_s'],
          ]}
          rules={[
            ...EXERCISE_FIELD_RULES.tempo,
            { validator: validateTempoGroup(form, dayFieldName, exField.name) },
          ]}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'tempo_pause_bottom_s']}
          label="Dừng dưới"
          rules={EXERCISE_FIELD_RULES.tempo}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'tempo_concentric_s']}
          label="Đẩy"
          rules={EXERCISE_FIELD_RULES.tempo}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item
          name={[exField.name, 'tempo_pause_top_s']}
          label="Dừng trên"
          rules={EXERCISE_FIELD_RULES.tempo}
        >
          <InputNumber step={1} precision={0} suffix="giây" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={24}>
        <Form.Item
          name={[exField.name, 'notes']}
          label="Ghi chú"
          rules={EXERCISE_FIELD_RULES.note}
          style={{ marginBottom: 0 }}
        >
          <Input maxLength={500} placeholder="Ghi chú kỹ thuật hoặc lưu ý cho bài tập" />
        </Form.Item>
      </Col>
    </>
  );
}
