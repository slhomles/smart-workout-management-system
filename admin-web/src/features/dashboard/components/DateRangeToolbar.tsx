/** Thanh chọn khoảng ngày UTC (đồng bộ URL), nút làm mới và ghi chú múi giờ/thời điểm tổng hợp. */
import { ReloadOutlined } from '@ant-design/icons';
import { Button, DatePicker, Flex, Space, Typography, theme } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { MAX_DATE_RANGE_DAYS, formatLocalDateTime, isValidIsoDate } from '../utils';

export type DateRangeUpdate = {
  from?: string;
  to?: string;
};

export type DateRangeToolbarProps = {
  from?: string;
  to?: string;
  generatedAt?: string;
  isRefreshing: boolean;
  onRangeChange: (next: DateRangeUpdate) => void;
  onRefresh: () => void;
};

function toDayjsDate(isoDate?: string): Dayjs | null {
  if (!isoDate || !isValidIsoDate(isoDate)) return null;
  return dayjs(isoDate);
}

function isDateBeyondMaxRange(current: Dayjs, info: { from?: Dayjs }): boolean {
  if (!info.from) return false;
  const diffDays = Math.abs(current.startOf('day').diff(info.from.startOf('day'), 'day'));
  return diffDays >= MAX_DATE_RANGE_DAYS;
}

export function DateRangeToolbar({
  from,
  to,
  generatedAt,
  isRefreshing,
  onRangeChange,
  onRefresh,
}: DateRangeToolbarProps) {
  const { token } = theme.useToken();
  const rangeValue: [Dayjs | null, Dayjs | null] = [toDayjsDate(from), toDayjsDate(to)];

  const handlePickerChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates || (!dates[0] && !dates[1])) {
      onRangeChange({});
      return;
    }
    onRangeChange({
      from: dates[0]?.format('YYYY-MM-DD'),
      to: dates[1]?.format('YYYY-MM-DD'),
    });
  };

  return (
    <Flex
      justify="space-between"
      align="center"
      wrap="wrap"
      gap={token.marginSM}
      style={{ marginBottom: token.marginLG }}
    >
      <Space wrap size={token.marginSM}>
        <DatePicker.RangePicker
          format="DD/MM/YYYY"
          placeholder={['Từ ngày', 'Đến ngày']}
          allowClear
          value={rangeValue}
          disabledDate={isDateBeyondMaxRange}
          onChange={handlePickerChange}
        />
        <Button
          icon={<ReloadOutlined aria-hidden="true" />}
          aria-label="Làm mới dữ liệu"
          loading={isRefreshing}
          disabled={isRefreshing}
          onClick={onRefresh}
        />
      </Space>
      <Typography.Text type="secondary">
        Múi giờ thống kê: UTC
        {generatedAt ? ` · Cập nhật lúc ${formatLocalDateTime(generatedAt)}` : ''}
      </Typography.Text>
    </Flex>
  );
}
