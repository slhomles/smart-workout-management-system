/** Trạng thái lỗi thống nhất (role="alert") đọc thông báo qua getErrorMessage và hỗ trợ nút Thử lại. */
import { CloseCircleOutlined, ReloadOutlined } from '@ant-design/icons';
import { Button, Result } from 'antd';
import { getErrorMessage } from '@/services/api/errors';

export type ErrorStateProps = {
  error?: unknown;
  message?: string;
  title?: string;
  onRetry?: () => void;
};

const DEFAULT_TITLE = 'Không tải được dữ liệu';

export function ErrorState({
  error,
  message,
  title = DEFAULT_TITLE,
  onRetry,
}: ErrorStateProps) {
  const resolvedMessage = message ?? getErrorMessage(error);

  return (
    <div role="alert">
      <Result
        status="error"
        icon={<CloseCircleOutlined aria-hidden="true" />}
        title={title}
        subTitle={resolvedMessage}
        extra={
          onRetry ? (
            <Button icon={<ReloadOutlined aria-hidden="true" />} onClick={onRetry}>
              Thử lại
            </Button>
          ) : undefined
        }
      />
    </div>
  );
}
