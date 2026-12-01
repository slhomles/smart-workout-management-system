/** Bộ lọc trạng thái người dùng (Select Ant Design) có nhãn hiện, đồng bộ qua URL. */
import { Col, Flex, Row, Select, theme } from 'antd';
import { USER_STATUS_LABELS } from '../labels';
import { USER_STATUSES, type UserStatus } from '../types';

export type UserStatusFilterProps = {
  value?: UserStatus;
  onChange: (value?: UserStatus) => void;
};

const STATUS_FILTER_ID = 'users-filter-status';

const STATUS_OPTIONS = USER_STATUSES.map((status) => ({
  value: status,
  label: USER_STATUS_LABELS[status],
}));

export function UserStatusFilter({ value, onChange }: UserStatusFilterProps) {
  const { token } = theme.useToken();

  return (
    <div role="search" aria-label="Bộ lọc người dùng" style={{ marginBottom: token.marginMD }}>
      <Row gutter={[token.marginSM, token.marginSM]}>
        <Col xs={24} sm={12} md={8} lg={6}>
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
            <Select<UserStatus>
              id={STATUS_FILTER_ID}
              style={{ width: '100%' }}
              allowClear
              placeholder="Tất cả trạng thái"
              value={value}
              options={STATUS_OPTIONS}
              onChange={(nextValue) => onChange(nextValue)}
            />
          </Flex>
        </Col>
      </Row>
    </div>
  );
}
