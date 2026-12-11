// Khối "Tải video mới": chọn video MP4/MOV quay sẵn từ thư viện (Mobile & Web) và gửi AI phân tích.
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { type UploadStage, useUploadVideoJob } from '@/hooks/workout/useUploadVideoJob';
import { opacity, radius, sizes, spacing, useTheme } from '@/styles/theme';
import type { VideoUploadFile, VideoUploadTarget } from '@/types/video-jobs';
import { formatNumber } from '@/utils/format';

import { createVideoJobErrorMessage } from './video-job-errors';

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
const BYTES_PER_MB = 1024 * 1024;

type Props = {
  target: VideoUploadTarget;
  canUpload: boolean;
};

type PickResult = { file: VideoUploadFile | null; error: string | null };

function assetToUploadFile(asset: ImagePicker.ImagePickerAsset): VideoUploadFile {
  const fallbackName = asset.mimeType === 'video/quicktime' ? 'workout.mov' : 'workout.mp4';
  return {
    uri: asset.uri,
    name: asset.fileName?.trim() || fallbackName,
    type: asset.mimeType?.trim() || 'video/mp4',
    size: asset.fileSize ?? null,
  };
}

async function pickVideoFromLibrary(): Promise<PickResult> {
  try {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['videos'], quality: 1 });
    if (result.canceled || !result.assets?.[0]) return { file: null, error: null };
    const picked = assetToUploadFile(result.assets[0]);
    if (picked.size != null && picked.size > MAX_VIDEO_BYTES) {
      return { file: null, error: 'Video vượt quá 100 MB. Vui lòng chọn video ngắn hơn.' };
    }
    return { file: picked, error: null };
  } catch {
    return { file: null, error: 'Không mở được thư viện video trên thiết bị' };
  }
}

function formatFileSize(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes <= 0) return null;
  return `${formatNumber(bytes / BYTES_PER_MB, 1)} MB`;
}

function stageLabel(stage: UploadStage, progressPct: number): string {
  if (stage === 'creating') return 'Đang tạo yêu cầu phân tích...';
  return progressPct > 0 ? `Đang tải video lên (${progressPct}%)...` : 'Đang tải video lên...';
}

function SelectedFileSummary({ file }: { file: VideoUploadFile }) {
  const theme = useTheme();
  const sizeText = formatFileSize(file.size);
  return (
    <View style={[styles.fileBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <Ionicons name="film-outline" size={sizes.tabIcon} color={theme.primary} accessible={false} importantForAccessibility="no" />
      <View style={styles.fileMeta}>
        <AppText variant="itemTitle" numberOfLines={1}>
          {file.name}
        </AppText>
        {sizeText !== null && (
          <AppText variant="meta" color={theme.textMuted}>
            {sizeText}
          </AppText>
        )}
      </View>
    </View>
  );
}

function PickButton({ label, disabled, onPress }: { label: string; disabled: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.pickBtn,
        { borderColor: theme.primary, backgroundColor: theme.surface },
        disabled && { opacity: opacity.disabled },
        pressed && !disabled && { opacity: opacity.pressed },
      ]}
    >
      <Ionicons name="cloud-upload-outline" size={sizes.tabIcon} color={theme.primary} accessible={false} importantForAccessibility="no" />
      <AppText variant="button" color={theme.primary}>
        {label}
      </AppText>
    </Pressable>
  );
}

type FeedbackProps = {
  isPending: boolean;
  stage: UploadStage;
  progressPct: number;
  errorText: string | null;
  sentNotice: boolean;
};

function UploadFeedback({ isPending, stage, progressPct, errorText, sentNotice }: FeedbackProps) {
  const theme = useTheme();
  return (
    <>
      {isPending && (
        <View style={styles.statusRow}>
          <ActivityIndicator size="small" color={theme.primary} />
          <AppText variant="meta" color={theme.text}>
            {stageLabel(stage, progressPct)}
          </AppText>
        </View>
      )}
      {errorText !== null && (
        <AppText variant="meta" color={theme.flame}>
          {errorText}
        </AppText>
      )}
      {sentNotice && (
        <AppText variant="meta" color={theme.accentSuccess}>
          Đã gửi video thành công! Kết quả rep, tempo và tư thế sẽ tự cập nhật bên dưới.
        </AppText>
      )}
    </>
  );
}

export function VideoUploadCard({ target, canUpload }: Props) {
  const theme = useTheme();
  const [selected, setSelected] = useState<VideoUploadFile | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [sentNotice, setSentNotice] = useState(false);
  const upload = useUploadVideoJob(target);

  const handlePick = async () => {
    setLocalError(null);
    setSentNotice(false);
    upload.reset();
    const res = await pickVideoFromLibrary();
    if (res.error) setLocalError(res.error);
    if (res.file) setSelected(res.file);
  };

  const handleSubmit = () => {
    if (!selected || upload.isPending) return;
    setLocalError(null);
    setSentNotice(false);
    upload.mutate(selected, {
      onSuccess: () => {
        setSelected(null);
        setSentNotice(true);
      },
    });
  };

  const errorText = localError ?? (upload.isError ? createVideoJobErrorMessage(upload.error) : null);
  const intro = canUpload
    ? 'Chọn video MP4/MOV đã quay (tối đa 100 MB) để AI tự đếm rep, đo tempo và chỉ ra lỗi tư thế.'
    : 'Tài khoản của bạn chưa có quyền tải video lên. Bạn vẫn xem được các lần phân tích trước.';

  return (
    <View style={[styles.card, { backgroundColor: theme.surfaceMuted }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        Tải video mới
      </AppText>
      <AppText variant="body" color={theme.text}>
        {intro}
      </AppText>
      {canUpload && (
        <>
          {selected !== null && <SelectedFileSummary file={selected} />}
          <View style={styles.actions}>
            <PickButton
              label={selected === null ? 'Chọn video quay sẵn' : 'Chọn video khác'}
              disabled={upload.isPending}
              onPress={() => void handlePick()}
            />
            {selected !== null && (
              <GradientButton
                label="Gửi AI phân tích"
                disabled={upload.isPending}
                loading={upload.isPending}
                onPress={handleSubmit}
              />
            )}
          </View>
        </>
      )}
      <UploadFeedback
        isPending={upload.isPending}
        stage={upload.stage}
        progressPct={upload.progressPct}
        errorText={errorText}
        sentNotice={sentNotice}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  fileBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.icon,
    borderWidth: 1,
  },
  fileMeta: { flex: 1, gap: spacing.xs },
  actions: { gap: spacing.md },
  pickBtn: {
    minHeight: sizes.touch,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
