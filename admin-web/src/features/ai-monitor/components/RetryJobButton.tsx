/** Nút Chạy lại job phân tích video bị lỗi kèm hộp xác nhận và xử lý lỗi theo mã API. */
import { ReloadOutlined } from '@ant-design/icons';
import { message } from 'antd';
import { ConfirmButton } from '@/components/common';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { useRetryVideoJob } from '../hooks';
import type { AdminVideoJob } from '../types';
import { formatAttempts, ID_PREVIEW_MAX, truncateText } from '../utils';

export type RetryNotificationKind = 'success' | 'error';

export type RetryJobButtonProps = {
  job: AdminVideoJob;
  onNotify?: (kind: RetryNotificationKind, content: string) => void;
};

export type RetryErrorOutcome = {
  text: string;
  shouldInvalidate: boolean;
};

const RETRY_SUCCESS_MESSAGE = 'Đã đưa job vào hàng đợi để chạy lại';
const RETRY_MODAL_TITLE = 'Chạy lại job video?';
const RETRY_BUTTON_LABEL = 'Chạy lại';

const RETRY_ERROR_OUTCOMES: Readonly<Record<string, RetryErrorOutcome>> = {
  conflict: {
    text: 'Job không còn ở trạng thái thất bại nên không chạy lại được',
    shouldInvalidate: true,
  },
  not_found: {
    text: 'Không tìm thấy job, có thể buổi tập hoặc người dùng đã bị xoá',
    shouldInvalidate: true,
  },
  permission_denied: {
    text: 'Bạn không có quyền thực hiện thao tác này',
    shouldInvalidate: false,
  },
};

export function resolveRetryJobError(err: unknown): RetryErrorOutcome {
  const code = getErrorCode(err);
  if (code && Object.hasOwn(RETRY_ERROR_OUTCOMES, code)) {
    return RETRY_ERROR_OUTCOMES[code];
  }
  return {
    text: getErrorMessage(err),
    shouldInvalidate: false,
  };
}

function buildRetryDescription(job: AdminVideoJob): string {
  const jobPreview = truncateText(job.id, ID_PREVIEW_MAX);
  const userPreview = truncateText(job.user_id, ID_PREVIEW_MAX);
  const attempts = formatAttempts(job.attempt_count, job.max_attempts);
  return `Job ${jobPreview} của người dùng ${userPreview} sẽ quay về hàng đợi và được AI xử lý lại. Số lần thử hiện tại: ${attempts}.`;
}

export function RetryJobButton({ job, onNotify }: RetryJobButtonProps) {
  const retryMutation = useRetryVideoJob();
  const shortJobId = job.id.slice(0, ID_PREVIEW_MAX);

  const notify = (kind: RetryNotificationKind, content: string) => {
    if (onNotify) {
      onNotify(kind, content);
      return;
    }
    void message[kind](content);
  };

  // Bắt lỗi tại đây để ConfirmButton luôn đóng hộp thoại sau cả thành công lẫn thất bại.
  const handleConfirm = async () => {
    try {
      await retryMutation.mutateAsync(job.id);
      notify('success', RETRY_SUCCESS_MESSAGE);
    } catch (err) {
      const outcome = resolveRetryJobError(err);
      notify('error', outcome.text);
      if (outcome.shouldInvalidate) {
        void retryMutation.invalidateVideoJobs();
      }
    }
  };

  return (
    <ConfirmButton
      label={RETRY_BUTTON_LABEL}
      aria-label={`Chạy lại job ${shortJobId}`}
      title={RETRY_MODAL_TITLE}
      description={buildRetryDescription(job)}
      okText={RETRY_BUTTON_LABEL}
      icon={<ReloadOutlined aria-hidden="true" />}
      onConfirm={handleConfirm}
    />
  );
}
