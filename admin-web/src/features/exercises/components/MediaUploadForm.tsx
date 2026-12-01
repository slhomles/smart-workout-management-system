/** Khu vực tải lên ảnh/GIF cho bài tập (state cục bộ, không lồng thẻ <form> trong editor). */
import { CloudUploadOutlined, UploadOutlined } from '@ant-design/icons';
import { Alert, Button, Card, Flex, Input, Select, Switch, theme, Typography, Upload } from 'antd';
import type { UploadChangeParam, UploadFile } from 'antd/es/upload/interface';
import { useState } from 'react';
import { getErrorCode, getErrorDetails, getErrorMessage } from '@/services/api/errors';
import { ALLOWED_MEDIA_MIME_TYPES } from '../constants';
import { useUploadExerciseMedia } from '../hooks';
import { EXERCISE_UPLOAD_MEDIA_ROLES, type ExerciseUploadMediaRole } from '../types';
import { useMediaFileSelection } from '../use-media-preview';
import { getMediaRoleLabel, validateMediaFile } from '../utils';

export interface MediaUploadFormProps {
  exerciseId: number;
  onSuccessMessage: (messageText: string) => void;
}

const CAPTION_MAX_LENGTH = 200;
const PERMISSION_DENIED_MESSAGE = 'Bạn không có quyền thực hiện thao tác này';
const EXERCISE_NOT_FOUND_MESSAGE = 'Không tìm thấy bài tập';
const MISSING_FILE_MESSAGE = 'Vui lòng chọn tệp media trước khi tải lên.';

const UPLOAD_ROLE_OPTIONS = EXERCISE_UPLOAD_MEDIA_ROLES.map((role) => ({
  value: role,
  label: getMediaRoleLabel(role),
}));

function resolveUploadErrorMessage(err: unknown): string {
  const code = getErrorCode(err);
  if (code === 'permission_denied') return PERMISSION_DENIED_MESSAGE;
  if (code === 'exercise_not_found') return EXERCISE_NOT_FOUND_MESSAGE;
  if (code === 'validation_error') {
    const details = getErrorDetails(err)
      .map((item) => item.message.trim())
      .filter(Boolean);
    if (details.length > 0) return details.join('; ');
  }
  return getErrorMessage(err);
}

function MediaUploadAlerts({
  validationError,
  uploadError,
  onCloseUploadError,
}: {
  validationError: string | null;
  uploadError: string | null;
  onCloseUploadError: () => void;
}) {
  return (
    <>
      {validationError ? <Alert type="error" role="alert" showIcon title={validationError} /> : null}
      {uploadError ? (
        <Alert
          type="error"
          role="alert"
          showIcon
          closable={{ onClose: onCloseUploadError }}
          title={uploadError}
        />
      ) : null}
    </>
  );
}

function SelectedFilePreview({
  file,
  previewUrl,
}: {
  file: File | null;
  previewUrl: string | null;
}) {
  const { token } = theme.useToken();
  if (!file || !previewUrl) return null;

  return (
    <Flex
      align="center"
      justify="center"
      style={{
        width: token.sizeXXL * 4,
        height: token.sizeXXL * 3,
        borderRadius: token.borderRadius,
        border: `${token.lineWidth}px solid ${token.colorBorderSecondary}`,
        backgroundColor: token.colorFillAlter,
        padding: token.paddingXS,
        overflow: 'hidden',
      }}
    >
      <img
        src={previewUrl}
        alt={`Xem trước tệp ${file.name}`}
        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
      />
    </Flex>
  );
}

interface MediaUploadFilePickerProps {
  mediaRole: ExerciseUploadMediaRole;
  fileList: UploadFile[];
  onChange: (info: UploadChangeParam<UploadFile>) => void;
  onRemove: () => boolean;
}

function MediaUploadFilePicker({
  mediaRole,
  fileList,
  onChange,
  onRemove,
}: MediaUploadFilePickerProps) {
  const { token } = theme.useToken();
  const acceptTypes = ALLOWED_MEDIA_MIME_TYPES[mediaRole].join(',');
  const formatHint =
    mediaRole === 'gif'
      ? 'Định dạng hỗ trợ: GIF (.gif), tối đa 10 MB.'
      : 'Định dạng hỗ trợ: JPEG, PNG hoặc WEBP, tối đa 10 MB.';

  return (
    <Flex vertical gap={token.marginXXS}>
      <label htmlFor="media-upload-file">Tệp media</label>
      <Upload
        id="media-upload-file"
        beforeUpload={() => false}
        maxCount={1}
        accept={acceptTypes}
        fileList={fileList}
        onChange={onChange}
        onRemove={onRemove}
        showUploadList={{ showPreviewIcon: false }}
      >
        <Button htmlType="button" icon={<UploadOutlined aria-hidden="true" />}>
          Chọn tệp
        </Button>
      </Upload>
      <Typography.Text type="secondary">{formatHint}</Typography.Text>
    </Flex>
  );
}

interface MediaUploadMetaFieldsProps {
  mediaRole: ExerciseUploadMediaRole;
  isPrimary: boolean;
  caption: string;
  onRoleChange: (nextRole: ExerciseUploadMediaRole) => void;
  onPrimaryChange: (checked: boolean) => void;
  onCaptionChange: (value: string) => void;
}

function MediaUploadMetaFields({
  mediaRole,
  isPrimary,
  caption,
  onRoleChange,
  onPrimaryChange,
  onCaptionChange,
}: MediaUploadMetaFieldsProps) {
  const { token } = theme.useToken();

  return (
    <>
      <Flex gap={token.marginMD} wrap="wrap" align="flex-end">
        <Flex vertical gap={token.marginXXS} style={{ minWidth: token.sizeXXL * 4 }}>
          <label htmlFor="media-upload-role">Vai trò media</label>
          <Select<ExerciseUploadMediaRole>
            id="media-upload-role"
            value={mediaRole}
            onChange={onRoleChange}
            options={UPLOAD_ROLE_OPTIONS}
          />
        </Flex>
        <Flex align="center" gap={token.marginXS}>
          <Switch id="media-upload-primary" checked={isPrimary} onChange={onPrimaryChange} />
          <label htmlFor="media-upload-primary">Đặt làm media chính</label>
        </Flex>
      </Flex>

      <Flex vertical gap={token.marginXXS}>
        <label htmlFor="media-upload-caption">Chú thích</label>
        <Input
          id="media-upload-caption"
          value={caption}
          onChange={(event) => onCaptionChange(event.target.value)}
          maxLength={CAPTION_MAX_LENGTH}
          showCount
          placeholder="Mô tả ngắn nội dung ảnh hoặc GIF"
        />
      </Flex>
    </>
  );
}

export function MediaUploadForm({ exerciseId, onSuccessMessage }: MediaUploadFormProps) {
  const { token } = theme.useToken();
  const uploadMutation = useUploadExerciseMedia(exerciseId);
  const [isPrimary, setIsPrimary] = useState(false);
  const [caption, setCaption] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const selection = useMediaFileSelection(() => setUploadError(null));

  const handleUploadSubmit = async () => {
    if (uploadMutation.isPending) return;
    setUploadError(null);
    if (!selection.selectedFile) {
      selection.setValidationError(MISSING_FILE_MESSAGE);
      return;
    }
    const validation = validateMediaFile(selection.selectedFile, selection.mediaRole);
    if (!validation.valid) {
      selection.setValidationError(validation.error);
      return;
    }
    try {
      await uploadMutation.mutateAsync({
        file: selection.selectedFile,
        media_role: selection.mediaRole,
        is_primary: isPrimary,
        caption: caption.trim() || null,
      });
      onSuccessMessage('Đã tải lên media thành công');
      selection.clearSelectedFile();
      setCaption('');
      setIsPrimary(false);
      selection.setValidationError(null);
    } catch (err) {
      setUploadError(resolveUploadErrorMessage(err));
    }
  };

  return (
    <Card size="small" title="Tải lên ảnh / GIF minh hoạ">
      <Flex vertical gap={token.marginSM}>
        <MediaUploadAlerts
          validationError={selection.validationError}
          uploadError={uploadError}
          onCloseUploadError={() => setUploadError(null)}
        />
        <MediaUploadMetaFields
          mediaRole={selection.mediaRole}
          isPrimary={isPrimary}
          caption={caption}
          onRoleChange={selection.handleRoleChange}
          onPrimaryChange={setIsPrimary}
          onCaptionChange={setCaption}
        />
        <MediaUploadFilePicker
          mediaRole={selection.mediaRole}
          fileList={selection.fileList}
          onChange={selection.handleUploadChange}
          onRemove={selection.handleRemoveFile}
        />
        <SelectedFilePreview file={selection.selectedFile} previewUrl={selection.previewUrl} />
        <div>
          <Button
            htmlType="button"
            icon={<CloudUploadOutlined aria-hidden="true" />}
            loading={uploadMutation.isPending}
            disabled={uploadMutation.isPending}
            aria-busy={uploadMutation.isPending}
            onClick={() => {
              void handleUploadSubmit();
            }}
          >
            Tải lên media
          </Button>
        </div>
      </Flex>
    </Card>
  );
}
