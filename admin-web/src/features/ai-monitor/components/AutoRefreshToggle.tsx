/** Khối điều khiển tự làm mới mỗi 30 giây: dòng trạng thái và nút tạm dừng/tiếp tục. */
import { PauseCircleOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { Button, Flex, theme, Typography } from 'antd';

export type AutoRefreshToggleProps = {
  isAutoRefresh: boolean;
  onToggle: () => void;
};

const ACTIVE_STATUS_TEXT = 'Tự làm mới mỗi 30 giây';
const PAUSED_STATUS_TEXT = 'Đã tạm dừng tự làm mới';
const PAUSE_BUTTON_LABEL = 'Tạm dừng tự làm mới';
const RESUME_BUTTON_LABEL = 'Tiếp tục tự làm mới';

export function AutoRefreshToggle({ isAutoRefresh, onToggle }: AutoRefreshToggleProps) {
  const { token } = theme.useToken();
  const statusText = isAutoRefresh ? ACTIVE_STATUS_TEXT : PAUSED_STATUS_TEXT;
  const buttonLabel = isAutoRefresh ? PAUSE_BUTTON_LABEL : RESUME_BUTTON_LABEL;
  const buttonIcon = isAutoRefresh ? (
    <PauseCircleOutlined aria-hidden="true" />
  ) : (
    <PlayCircleOutlined aria-hidden="true" />
  );

  return (
    <Flex align="center" wrap="wrap" gap={token.marginSM}>
      <Typography.Text type="secondary" aria-live="polite">
        {statusText}
      </Typography.Text>
      <Button icon={buttonIcon} aria-pressed={!isAutoRefresh} onClick={onToggle}>
        {buttonLabel}
      </Button>
    </Flex>
  );
}
