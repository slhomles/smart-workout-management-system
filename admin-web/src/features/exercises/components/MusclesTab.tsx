/** Tab 2 — Danh sách nhóm cơ tác động của bài tập (Form.List). */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Col, Empty, Flex, Form, InputNumber, Row, Select, theme } from 'antd';
import type { FormListFieldData, Rule } from 'antd/es/form';
import { useMemo } from 'react';
import { MUSCLE_ROLE_LABELS } from '../constants';
import { MUSCLE_ROLES, type MuscleGroupResponse } from '../types';
import { flattenMuscleGroups } from '../utils';

export interface MusclesTabProps {
  muscleGroups: MuscleGroupResponse[];
  loading: boolean;
}

const MUSCLE_ROLE_OPTIONS = MUSCLE_ROLES.map((value) => ({
  value,
  label: MUSCLE_ROLE_LABELS[value],
}));

const MIN_ACTIVATION_RATIO = 0.05;
const MAX_ACTIVATION_RATIO = 1;
const ACTIVATION_STEP = 0.05;

const ROLE_RULES: Rule[] = [{ required: true, message: 'Vui lòng chọn vai trò' }];

const RATIO_RULES: Rule[] = [
  { required: true, message: 'Vui lòng nhập tỷ lệ kích hoạt' },
  {
    validator: (_rule, value: number | null | undefined) => {
      if (value === null || value === undefined) return Promise.resolve();
      if (value <= 0 || value > MAX_ACTIVATION_RATIO) {
        return Promise.reject(new Error('Tỷ lệ kích hoạt phải lớn hơn 0 và tối đa 1'));
      }
      return Promise.resolve();
    },
  },
];

function createUniqueMuscleRule(currentIndex: number): Rule {
  return ({ getFieldValue }) => ({
    validator: (_rule, value: number | undefined) => {
      if (value === undefined || value === null) return Promise.resolve();
      const rows =
        (getFieldValue('muscles') as Array<{ muscle_group_id?: number }> | undefined) ?? [];
      const hasDuplicate = rows.some(
        (row, idx) => idx !== currentIndex && row?.muscle_group_id === value,
      );
      return hasDuplicate
        ? Promise.reject(new Error('Nhóm cơ này đã được chọn ở dòng khác'))
        : Promise.resolve();
    },
  });
}

interface MuscleRowCardProps {
  field: FormListFieldData;
  index: number;
  muscleOptions: Array<{ value: number; label: string }>;
  loading: boolean;
  onRemove: () => void;
}

function MuscleRowCard({
  field,
  index,
  muscleOptions,
  loading,
  onRemove,
}: MuscleRowCardProps) {
  const { token } = theme.useToken();
  const muscleRules: Rule[] = [
    { required: true, message: 'Vui lòng chọn nhóm cơ' },
    createUniqueMuscleRule(index),
  ];

  return (
    <Card size="small">
      <Row gutter={token.marginSM} align="bottom">
        <Col xs={24} md={10}>
          <Form.Item label="Nhóm cơ" name={[field.name, 'muscle_group_id']} rules={muscleRules}>
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn nhóm cơ"
              options={muscleOptions}
              loading={loading}
            />
          </Form.Item>
        </Col>
        <Col xs={24} md={6}>
          <Form.Item label="Vai trò" name={[field.name, 'role']} rules={ROLE_RULES}>
            <Select placeholder="Chọn vai trò" options={MUSCLE_ROLE_OPTIONS} />
          </Form.Item>
        </Col>
        <Col xs={20} md={6}>
          <Form.Item
            label="Tỷ lệ kích hoạt"
            name={[field.name, 'activation_ratio']}
            rules={RATIO_RULES}
          >
            <InputNumber
              min={MIN_ACTIVATION_RATIO}
              max={MAX_ACTIVATION_RATIO}
              step={ACTIVATION_STEP}
              style={{ width: '100%' }}
            />
          </Form.Item>
        </Col>
        <Col xs={4} md={2}>
          <Form.Item label=" " colon={false}>
            <Button
              danger
              type="text"
              icon={<DeleteOutlined aria-hidden="true" />}
              aria-label={`Xoá nhóm cơ ${index + 1}`}
              onClick={onRemove}
            />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  );
}

export function MusclesTab({ muscleGroups, loading }: MusclesTabProps) {
  const { token } = theme.useToken();
  const muscleOptions = useMemo(
    () => flattenMuscleGroups(muscleGroups).map((item) => ({ value: item.id, label: item.label })),
    [muscleGroups],
  );

  return (
    <Form.List name="muscles">
      {(fields, { add, remove }) => (
        <Flex vertical gap={token.marginSM}>
          {fields.length === 0 ? (
            <Empty description="Chưa có nhóm cơ nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : null}
          {fields.map((field, index) => (
            <MuscleRowCard
              key={field.key}
              field={field}
              index={index}
              muscleOptions={muscleOptions}
              loading={loading}
              onRemove={() => remove(field.name)}
            />
          ))}
          <div>
            <Button
              type="dashed"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => add({ role: 'primary', activation_ratio: 1 })}
            >
              Thêm nhóm cơ
            </Button>
          </div>
        </Flex>
      )}
    </Form.List>
  );
}
