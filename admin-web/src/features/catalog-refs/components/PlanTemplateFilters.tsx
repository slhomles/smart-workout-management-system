/** Bộ lọc danh sách giáo án mẫu theo trạng thái (đồng bộ query param status trên URL). */
import { Col, Flex, Row, Select, theme } from 'antd';
import { useMemo } from 'react';
import { PLAN_STATUS_OPTIONS } from '../constants';
import type { PlanTemplateStatus } from '../types';

export interface PlanTemplateFiltersProps {
  status: PlanTemplateStatus;
  onStatusChange: (nextStatus: PlanTemplateStatus) => void;
}

const STATUS_FILTER_ID = 'plan-template-filter-status';

export function PlanTemplateFilters({ status, onStatusChange }: PlanTemplateFiltersProps) {
  const { token } = theme.useToken();
  const options = useMemo(
    () => PLAN_STATUS_OPTIONS.map((item) => ({ value: item.value, label: item.label })),
    [],
  );

  return (
    <div role="search" aria-label="Bộ lọc giáo án mẫu" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]}>
        <Col xs={24} sm={12} lg={8}>
          <Flex vertical gap={token.marginXXS}>
            <label
              htmlFor={STATUS_FILTER_ID}
              style={{
                color: token.colorText,
                fontSize: token.fontSize,
                fontWeight: token.fontWeightStrong,
              }}
            >
              Trạng thái
            </label>
            <Select<PlanTemplateStatus>
              id={STATUS_FILTER_ID}
              style={{ width: '100%' }}
              value={status}
              options={options}
              onChange={(value) => onStatusChange(value)}
            />
          </Flex>
        </Col>
      </Row>
    </div>
  );
}
