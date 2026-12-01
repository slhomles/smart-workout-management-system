/** Thẻ hiển thị từng media của bài tập kèm ảnh xem trước, metadata và nút gỡ có xác nhận. */
import { DeleteOutlined, PictureOutlined } from '@ant-design/icons';
import { useQueryClient } from '@tanstack/react-query';
import { Card, Flex, Skeleton, Tag, theme, Typography } from 'antd';
import { useState } from 'react';
import { ConfirmButton, RequirePermission } from '@/components/common';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import { exerciseKeys, useDeleteExerciseMedia } from '../hooks';
import type { ExerciseMediaSchema } from '../types';
import { useRemoteMediaPreview } from '../use-media-preview';
import { getMediaRoleLabel } from '../utils';

export interface MediaPreviewCardProps {
  exerciseId: number;
  exerciseName?: string;
  item: ExerciseMediaSchema;
  onSuccessMessage: (messageText: string) => void;
  onActionError: (errorMessage: string | null) => void;
}

const NOT_FOUND_MESSAGE = 'Media không còn tồn tại, đã làm mới chi tiết';
const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';

function formatDimensions(width: number | null, height: number | null): string | null {
  if (!width || !height) return null;
  return `${width} × ${height}`;
}

function formatDuration(durationMs: number | null): string | null {
  if (!durationMs || durationMs <= 0) return null;
  const seconds = (durationMs / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  return `${seconds} giây`;
}

function buildMediaAltText(item: ExerciseMediaSchema, exerciseName?: string): string {
  const roleLabel = getMediaRoleLabel(item.media_role);
  const caption = item.caption?.trim();
  if (caption) return `${roleLabel}: ${caption}`;
  const trimmedName = exerciseName?.trim();
  if (trimmedName) return `${roleLabel} của bài tập ${trimmedName}`;
  return `${roleLabel} minh hoạ bài tập`;
}

function MediaPreviewThumbnail({
  mediaId,
  altText,
}: {
  mediaId: string;
  altText: string;
}) {
  const { token } = theme.useToken();
  const preview = useRemoteMediaPreview(mediaId);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const hasLoadError = preview.isError || !preview.src || failedSrc === preview.src;

  const boxStyle = {
    width: token.sizeXXL * 3,
    height: token.sizeXXL * 2,
    flexShrink: 0,
    borderRadius: token.borderRadius,
    border: `${token.lineWidth}px solid ${token.colorBorderSecondary}`,
    backgroundColor: token.colorFillAlter,
    overflow: 'hidden',
    padding: token.paddingXXS,
  };

  if (preview.isLoading) {
    return (
      <Flex align="center" justify="center" style={boxStyle}>
        <Skeleton.Image active />
      </Flex>
    );
  }

  if (hasLoadError) {
    return (
      <Flex vertical align="center" justify="center" gap={token.marginXXS} style={boxStyle}>
        <PictureOutlined aria-hidden="true" style={{ fontSize: token.fontSizeHeading4 }} />
        <Typography.Text type="secondary" style={{ fontSize: token.fontSizeSM, textAlign: 'center' }}>
          Không tải được ảnh xem trước
        </Typography.Text>
      </Flex>
    );
  }

  return (
    <Flex align="center" justify="center" style={boxStyle}>
      <img
        src={preview.src ?? undefined}
        alt={altText}
        onError={() => setFailedSrc(preview.src)}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </Flex>
  );
}

export function MediaPreviewCard({
  exerciseId,
  exerciseName,
  item,
  onSuccessMessage,
  onActionError,
}: MediaPreviewCardProps) {
  const { token } = theme.useToken();
  const queryClient = useQueryClient();
  const deleteMutation = useDeleteExerciseMedia(exerciseId);

  const roleLabel = getMediaRoleLabel(item.media_role);
  const dimensions = formatDimensions(item.width_px, item.height_px);
  const duration = formatDuration(item.duration_ms);
  const altText = buildMediaAltText(item, exerciseName);
  const mediaTarget = item.caption?.trim() ? `${roleLabel} "${item.caption.trim()}"` : roleLabel;

  const handleDelete = async () => {
    onActionError(null);
    try {
      await deleteMutation.mutateAsync(item.media_id);
      onSuccessMessage(`Đã gỡ ${roleLabel} khỏi bài tập`);
    } catch (err) {
      const code = getErrorCode(err);
      if (code === 'not_found') {
        void queryClient.invalidateQueries({ queryKey: exerciseKeys.detail(exerciseId) });
        onActionError(NOT_FOUND_MESSAGE);
      } else if (code === 'permission_denied') {
        onActionError(PERMISSION_DENIED_MESSAGE);
      } else {
        onActionError(getErrorMessage(err));
      }
    }
  };

  return (
    <Card size="small">
      <Flex align="flex-start" justify="space-between" gap={token.marginMD} wrap="wrap">
        <Flex align="flex-start" gap={token.marginMD} wrap="wrap" style={{ flex: 1 }}>
          <MediaPreviewThumbnail mediaId={item.media_id} altText={altText} />
          <Flex vertical gap={token.marginXXS} style={{ flex: 1 }}>
            <Flex align="center" gap={token.marginXS} wrap="wrap">
              <Typography.Text strong>{roleLabel}</Typography.Text>
              {item.is_primary ? <Tag color="blue">Chính</Tag> : null}
              {dimensions ? <Typography.Text type="secondary">{dimensions}</Typography.Text> : null}
              {duration ? <Typography.Text type="secondary">{duration}</Typography.Text> : null}
            </Flex>
            {item.caption ? <Typography.Text>{item.caption}</Typography.Text> : null}
          </Flex>
        </Flex>
        <RequirePermission permission="media:upload" fallback={null}>
          <ConfirmButton
            danger
            label="Gỡ"
            okText="Gỡ media"
            icon={<DeleteOutlined aria-hidden="true" />}
            aria-label={`Gỡ media ${roleLabel}`}
            title="Gỡ media"
            description={`Gỡ ${mediaTarget} khỏi bài tập? Media này sẽ không còn hiển thị trên ứng dụng.`}
            onConfirm={handleDelete}
          />
        </RequirePermission>
      </Flex>
    </Card>
  );
}
