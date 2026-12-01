/** Tab 7 — Media của bài tập: thông báo ở chế độ tạo; tải lên, xem trước và gỡ ở chế độ sửa. */
import { Alert, Empty, Flex, theme } from 'antd';
import { useState } from 'react';
import { RequirePermission } from '@/components/common';
import type { ExerciseMediaSchema } from '../types';
import { MediaPreviewCard } from './MediaPreviewCard';
import { MediaUploadForm } from './MediaUploadForm';

export interface MediaTabProps {
  isCreateMode: boolean;
  exerciseId?: number;
  exerciseName?: string;
  media: readonly ExerciseMediaSchema[];
  onSuccessMessage: (messageText: string) => void;
}

const CREATE_MODE_NOTICE = 'Lưu bài tập nháp trước khi tải lên ảnh/GIF minh hoạ.';

export function MediaTab({
  isCreateMode,
  exerciseId,
  exerciseName,
  media,
  onSuccessMessage,
}: MediaTabProps) {
  const { token } = theme.useToken();
  const [actionError, setActionError] = useState<string | null>(null);

  if (isCreateMode || !exerciseId) {
    return <Alert type="info" showIcon title={CREATE_MODE_NOTICE} />;
  }

  return (
    <Flex vertical gap={token.marginMD}>
      {actionError ? (
        <Alert
          type="error"
          role="alert"
          showIcon
          closable={{ onClose: () => setActionError(null) }}
          title={actionError}
        />
      ) : null}

      <RequirePermission permission="media:upload" fallback={null}>
        <MediaUploadForm exerciseId={exerciseId} onSuccessMessage={onSuccessMessage} />
      </RequirePermission>

      {media.length === 0 ? (
        <Empty description="Chưa có media minh hoạ" image={Empty.PRESENTED_IMAGE_SIMPLE} />
      ) : (
        <Flex vertical gap={token.marginSM}>
          {media.map((item) => (
            <MediaPreviewCard
              key={item.media_id}
              exerciseId={exerciseId}
              exerciseName={exerciseName}
              item={item}
              onSuccessMessage={onSuccessMessage}
              onActionError={setActionError}
            />
          ))}
        </Flex>
      )}
    </Flex>
  );
}
