/** Tab 3 — Danh sách thiết bị sử dụng cho bài tập (Form.List). */
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Button, Card, Col, Empty, Flex, Form, Row, Select, Switch, theme } from 'antd';
import type { FormListFieldData, Rule } from 'antd/es/form';
import { useMemo } from 'react';
import type { EquipmentResponse } from '../types';

export interface EquipmentTabProps {
  equipment: EquipmentResponse[];
  loading: boolean;
}

function createUniqueEquipmentRule(currentIndex: number): Rule {
  return ({ getFieldValue }) => ({
    validator: (_rule, value: number | undefined) => {
      if (value === undefined || value === null) return Promise.resolve();
      const rows =
        (getFieldValue('equipment') as Array<{ equipment_id?: number }> | undefined) ?? [];
      const hasDuplicate = rows.some(
        (row, idx) => idx !== currentIndex && row?.equipment_id === value,
      );
      return hasDuplicate
        ? Promise.reject(new Error('Thiết bị này đã được chọn ở dòng khác'))
        : Promise.resolve();
    },
  });
}

interface EquipmentRowCardProps {
  field: FormListFieldData;
  index: number;
  equipmentOptions: Array<{ value: number; label: string }>;
  loading: boolean;
  onRemove: () => void;
}

function EquipmentRowCard({
  field,
  index,
  equipmentOptions,
  loading,
  onRemove,
}: EquipmentRowCardProps) {
  const { token } = theme.useToken();
  const equipmentRules: Rule[] = [
    { required: true, message: 'Vui lòng chọn thiết bị' },
    createUniqueEquipmentRule(index),
  ];

  return (
    <Card size="small">
      <Row gutter={token.marginSM} align="bottom">
        <Col xs={24} md={14}>
          <Form.Item label="Thiết bị" name={[field.name, 'equipment_id']} rules={equipmentRules}>
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn thiết bị"
              options={equipmentOptions}
              loading={loading}
            />
          </Form.Item>
        </Col>
        <Col xs={20} md={8}>
          <Form.Item label="Tuỳ chọn" name={[field.name, 'is_optional']} valuePropName="checked">
            <Switch />
          </Form.Item>
        </Col>
        <Col xs={4} md={2}>
          <Form.Item label=" " colon={false}>
            <Button
              danger
              type="text"
              icon={<DeleteOutlined aria-hidden="true" />}
              aria-label={`Xoá thiết bị ${index + 1}`}
              onClick={onRemove}
            />
          </Form.Item>
        </Col>
      </Row>
    </Card>
  );
}

export function EquipmentTab({ equipment, loading }: EquipmentTabProps) {
  const { token } = theme.useToken();
  const equipmentOptions = useMemo(
    () => equipment.map((item) => ({ value: item.id, label: item.name })),
    [equipment],
  );

  return (
    <Form.List name="equipment">
      {(fields, { add, remove }) => (
        <Flex vertical gap={token.marginSM}>
          {fields.length === 0 ? (
            <Empty description="Chưa có thiết bị nào" image={Empty.PRESENTED_IMAGE_SIMPLE} />
          ) : null}
          {fields.map((field, index) => (
            <EquipmentRowCard
              key={field.key}
              field={field}
              index={index}
              equipmentOptions={equipmentOptions}
              loading={loading}
              onRemove={() => remove(field.name)}
            />
          ))}
          <div>
            <Button
              type="dashed"
              icon={<PlusOutlined aria-hidden="true" />}
              onClick={() => add({ is_optional: false })}
            >
              Thêm thiết bị
            </Button>
          </div>
        </Flex>
      )}
    </Form.List>
  );
}
