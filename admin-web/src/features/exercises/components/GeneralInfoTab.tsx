/** Tab 1 — Thông tin chung của biểu mẫu tạo/sửa bài tập. */
import { Col, Form, Input, InputNumber, Row, Select, Switch, theme } from 'antd';
import type { Rule } from 'antd/es/form';
import { useMemo } from 'react';
import {
  DIFFICULTY_LEVELS,
  EXERCISE_CATEGORY_LABELS,
  FORCE_TYPE_LABELS,
  MECHANIC_TYPE_LABELS,
  SLUG_MAX_LENGTH,
} from '../constants';
import {
  type DifficultySchema,
  EXERCISE_CATEGORIES,
  FORCE_TYPES,
  MECHANIC_TYPES,
} from '../types';

export interface GeneralInfoTabProps {
  isCreateMode: boolean;
  extraDifficulty?: DifficultySchema | null;
  onNameChange?: (name: string) => void;
  onSlugManualEdit?: () => void;
}

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const MAX_NAME_LENGTH = 150;
const MIN_MET = 1;
const MAX_MET = 25;

const CATEGORY_OPTIONS = EXERCISE_CATEGORIES.map((value) => ({
  value,
  label: EXERCISE_CATEGORY_LABELS[value],
}));
const MECHANIC_OPTIONS = MECHANIC_TYPES.map((value) => ({
  value,
  label: MECHANIC_TYPE_LABELS[value],
}));
const FORCE_TYPE_OPTIONS = FORCE_TYPES.map((value) => ({
  value,
  label: FORCE_TYPE_LABELS[value],
}));

const NAME_RULES: Rule[] = [
  { required: true, whitespace: true, message: 'Vui lòng nhập tên bài tập' },
  {
    validator: (_rule, value: string | undefined) => {
      if (typeof value !== 'string') return Promise.resolve();
      if (value.trim().length > MAX_NAME_LENGTH) {
        return Promise.reject(new Error(`Tên bài tập tối đa ${MAX_NAME_LENGTH} ký tự`));
      }
      return Promise.resolve();
    },
  },
];

const SLUG_RULES: Rule[] = [
  { required: true, whitespace: true, message: 'Vui lòng nhập slug' },
  { max: SLUG_MAX_LENGTH, message: `Slug tối đa ${SLUG_MAX_LENGTH} ký tự` },
  {
    pattern: SLUG_PATTERN,
    message: 'Slug chỉ được gồm chữ thường, số và dấu gạch ngang giữa các từ',
  },
];

const NAME_EN_RULES: Rule[] = [
  { max: MAX_NAME_LENGTH, message: `Tên tiếng Anh tối đa ${MAX_NAME_LENGTH} ký tự` },
];
const DIFFICULTY_RULES: Rule[] = [{ required: true, message: 'Vui lòng chọn độ khó' }];
const CATEGORY_RULES: Rule[] = [{ required: true, message: 'Vui lòng chọn phân loại' }];

const MET_RULES: Rule[] = [
  {
    validator: (_rule, value: number | null | undefined) => {
      if (value === null || value === undefined) return Promise.resolve();
      if (typeof value !== 'number' || value < MIN_MET || value > MAX_MET) {
        return Promise.reject(new Error(`Chỉ số MET phải từ ${MIN_MET} đến ${MAX_MET}`));
      }
      return Promise.resolve();
    },
  },
];

function buildDifficultyOptions(extraDifficulty?: DifficultySchema | null) {
  const levels = [...DIFFICULTY_LEVELS];
  if (extraDifficulty && !levels.some((item) => item.id === extraDifficulty.id)) {
    levels.push(extraDifficulty);
  }
  return levels.map((item) => ({ value: item.id, label: item.name }));
}

interface IdentityFieldsProps {
  isCreateMode: boolean;
  difficultyOptions: Array<{ value: number; label: string }>;
  onNameChange?: (name: string) => void;
  onSlugManualEdit?: () => void;
}

function IdentityFields({
  isCreateMode,
  difficultyOptions,
  onNameChange,
  onSlugManualEdit,
}: IdentityFieldsProps) {
  return (
    <>
      <Col xs={24} md={12}>
        <Form.Item label="Tên bài tập" name="name" rules={NAME_RULES}>
          <Input
            maxLength={MAX_NAME_LENGTH}
            placeholder="Ví dụ: Đẩy tạ đơn ghế dốc lên"
            onChange={(event) => onNameChange?.(event.target.value)}
          />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item
          label="Slug"
          name="slug"
          rules={SLUG_RULES}
          extra={isCreateMode ? 'Tự động gợi ý từ tên bài tập cho tới khi bạn sửa tay.' : undefined}
        >
          <Input
            maxLength={SLUG_MAX_LENGTH}
            placeholder="vi-du-ten-bai-tap"
            onChange={() => onSlugManualEdit?.()}
          />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item label="Tên tiếng Anh" name="name_en" rules={NAME_EN_RULES}>
          <Input maxLength={MAX_NAME_LENGTH} placeholder="Ví dụ: Incline Dumbbell Press" />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item label="Độ khó" name="difficulty_level_id" rules={DIFFICULTY_RULES}>
          <Select placeholder="Chọn độ khó" options={difficultyOptions} />
        </Form.Item>
      </Col>
    </>
  );
}

function ClassificationFields() {
  return (
    <>
      <Col xs={24} md={8}>
        <Form.Item label="Phân loại" name="category" rules={CATEGORY_RULES}>
          <Select placeholder="Chọn phân loại" options={CATEGORY_OPTIONS} />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item label="Cơ học" name="mechanic">
          <Select allowClear placeholder="Chọn kiểu cơ học" options={MECHANIC_OPTIONS} />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item label="Kiểu lực" name="force_type">
          <Select allowClear placeholder="Chọn kiểu lực" options={FORCE_TYPE_OPTIONS} />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item label="Chỉ số MET" name="met_value" rules={MET_RULES}>
          <InputNumber
            min={MIN_MET}
            max={MAX_MET}
            step={0.5}
            suffix="MET"
            style={{ width: '100%' }}
            placeholder="1 – 25"
          />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item label="Tập từng bên" name="is_unilateral" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item label="Hỗ trợ theo dõi AI" name="supports_ai_tracking" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Col>
      <Col xs={24}>
        <Form.Item label="Mô tả" name="description">
          <Input.TextArea rows={3} placeholder="Mô tả ngắn gọn về động tác và mục tiêu bài tập" />
        </Form.Item>
      </Col>
    </>
  );
}

export function GeneralInfoTab({
  isCreateMode,
  extraDifficulty,
  onNameChange,
  onSlugManualEdit,
}: GeneralInfoTabProps) {
  const { token } = theme.useToken();
  const difficultyOptions = useMemo(
    () => buildDifficultyOptions(extraDifficulty),
    [extraDifficulty],
  );

  return (
    <Row gutter={token.marginMD}>
      <IdentityFields
        isCreateMode={isCreateMode}
        difficultyOptions={difficultyOptions}
        onNameChange={onNameChange}
        onSlugManualEdit={onSlugManualEdit}
      />
      <ClassificationFields />
    </Row>
  );
}
