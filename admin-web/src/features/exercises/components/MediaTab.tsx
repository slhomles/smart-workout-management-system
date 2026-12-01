/** Tab 7 — Media ở mức tối thiểu cho T03 (thông báo ở chế độ tạo, danh sách tóm tắt ở chế độ sửa). */
import { Alert, Card, Empty, Flex, Tag, theme, Typography } from 'antd';
import type { ExerciseMediaSchema } from '../types';
import { getMediaRoleLabel } from '../utils';

export interface MediaTabProps {
  isCreateMode: boolean;
  media: readonly ExerciseMediaSchema[];
}

const CREATE_MODE_NOTICE = 'Lưu bài tập nháp trước khi tải lên ảnh/GIF minh hoạ.';

function formatDimensions(width: number | null, height: number | null): string | null {
  if (!width || !height) return null;
  return `${width} × ${height}`;
}

export function MediaTab({ isCreateMode, media }: MediaTabProps) {
  const { token } = theme.useToken();

  if (isCreateMode) {
    return <Alert type="info" showIcon title={CREATE_MODE_NOTICE} />;
  }

  if (media.length === 0) {
    return <Empty description="Chưa có media minh hoạ" image={Empty.PRESENTED_IMAGE_SIMPLE} />;
  }

  return (
    <Flex vertical gap={token.marginSM}>
      {media.map((item) => {
        const dimensions = formatDimensions(item.width_px, item.height_px);
        return (
          <Card key={item.media_id} size="small">
            <Flex vertical gap={token.marginXXS}>
              <Flex align="center" gap={token.marginXS} wrap="wrap">
                <Typography.Text strong>{getMediaRoleLabel(item.media_role)}</Typography.Text>
                {item.is_primary ? <Tag color="blue">Chính</Tag> : null}
                {dimensions ? (
                  <Typography.Text type="secondary">{dimensions}</Typography.Text>
                ) : null}
              </Flex>
              {item.caption ? <Typography.Text>{item.caption}</Typography.Text> : null}
            </Flex>
          </Card>
        );
      })}
    </Flex>
  );
}
