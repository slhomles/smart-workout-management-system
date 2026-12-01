/** Nhóm trường "Thông tin chung" của biểu mẫu tạo/sửa giáo án mẫu. */
import { Card, Col, Form, Input, InputNumber, Row, Select, theme, Typography } from 'antd';
import { useMemo } from 'react';
import { PLAN_STATUS_OPTIONS } from '../constants';
import type { Difficulty, GoalType } from '../types';
import { validateOptionalIntRange, validatePlanName } from './plan-exercise-validators';
import { buildDifficultyOptions } from './plan-template-editor-helpers';

export interface PlanGeneralFieldsProps {
  goalTypes: readonly GoalType[];
  isLoadingGoalTypes: boolean;
  extraDifficulty?: Difficulty | null;
}

const DURATION_WEEKS_RULES = [
  { validator: validateOptionalIntRange('Số tuần', 1, 104) },
];

export function PlanGeneralFields({
  goalTypes,
  isLoadingGoalTypes,
  extraDifficulty,
}: PlanGeneralFieldsProps) {
  const { token } = theme.useToken();

  const goalTypeOptions = useMemo(
    () => goalTypes.map((item) => ({ value: item.id, label: item.name })),
    [goalTypes],
  );
  const difficultyOptions = useMemo(
    () => buildDifficultyOptions(extraDifficulty),
    [extraDifficulty],
  );

  return (
    <Card
      title={
        <Typography.Title level={2} style={{ margin: 0, fontSize: token.fontSizeHeading4 }}>
          Thông tin chung
        </Typography.Title>
      }
      style={{ marginBottom: token.marginLG }}
    >
      <Row gutter={token.marginMD}>
        <Col xs={24} md={16}>
          <Form.Item name="name" label="Tên" required rules={[{ validator: validatePlanName }]}>
            <Input placeholder="Ví dụ: Full Body cho người mới" maxLength={150} />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item
            name="status"
            label="Trạng thái"
            rules={[{ required: true, message: 'Vui lòng chọn trạng thái' }]}
          >
            <Select options={[...PLAN_STATUS_OPTIONS]} placeholder="Chọn trạng thái" />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="goal_type_id" label="Mục tiêu">
            <Select
              allowClear
              loading={isLoadingGoalTypes}
              options={goalTypeOptions}
              placeholder="Chọn mục tiêu"
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="difficulty_level_id" label="Độ khó">
            <Select allowClear options={difficultyOptions} placeholder="Chọn độ khó" />
          </Form.Item>
        </Col>
        <Col xs={24} md={8}>
          <Form.Item name="duration_weeks" label="Số tuần" rules={DURATION_WEEKS_RULES}>
            <InputNumber
              step={1}
              precision={0}
              suffix="tuần"
              placeholder="1 – 104"
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Col>
        <Col xs={24}>
          <Form.Item name="description" label="Mô tả" style={{ marginBottom: 0 }}>
            <Input.TextArea rows={3} placeholder="Mô tả tổng quan về giáo án mẫu" />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  );
}
