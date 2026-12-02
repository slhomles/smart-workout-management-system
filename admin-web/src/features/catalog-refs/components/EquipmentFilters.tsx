/** Bộ lọc danh sách thiết bị theo nhóm thiết bị (đồng bộ query param category_id trên URL). */
import { Col, Flex, Row, Select, theme } from 'antd';
import { useMemo } from 'react';
import { EQUIPMENT_CATEGORIES } from '../constants';

export interface EquipmentFiltersProps {
  categoryId?: number;
  onCategoryChange: (nextCategoryId: number | undefined) => void;
}

const CATEGORY_FILTER_ID = 'equipment-filter-category';

export function EquipmentFilters({ categoryId, onCategoryChange }: EquipmentFiltersProps) {
  const { token } = theme.useToken();
  const options = useMemo(
    () => EQUIPMENT_CATEGORIES.map((item) => ({ value: item.id, label: item.name })),
    [],
  );

  return (
    <div role="search" aria-label="Bộ lọc thiết bị" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]}>
        <Col xs={24} sm={12} lg={8}>
          <Flex vertical gap={token.marginXXS}>
            <label
              htmlFor={CATEGORY_FILTER_ID}
              style={{
                color: token.colorText,
                fontSize: token.fontSize,
                fontWeight: token.fontWeightStrong,
              }}
            >
              Nhóm thiết bị
            </label>
            <Select<number>
              id={CATEGORY_FILTER_ID}
              allowClear
              placeholder="Tất cả nhóm thiết bị"
              style={{ width: '100%' }}
              value={categoryId}
              options={options}
              onChange={(value) => onCategoryChange(value)}
            />
          </Flex>
        </Col>
      </Row>
    </div>
  );
}
