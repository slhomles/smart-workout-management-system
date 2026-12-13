/**
 * Khối chọn video từ máy (hoặc quay mới trên điện thoại) và gửi lên server AI YOLOv8-Pose v2.
 * Dùng chung cho cả màn phím tắt độc lập (`/video-analysis`, truyền `exerciseId`) lẫn màn theo hiệp
 * (`/workout/video/[setId]`, truyền `setId`).
 */
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import { AppText, GradientButton } from '@/components/common';
import { useUploadVideoJob } from '@/hooks/workout/useVideoJobs';
import { OutlineButton } from '@/screens/workout/WorkoutButtons';
import { getErrorMessage } from '@/services/api/errors';
import { radius, spacing, useTheme } from '@/styles/theme';
import type { VideoJob, VideoUploadFile } from '@/types/video-jobs';

import { formatVideoSizeMb, pickVideo, type VideoPickSource } from './video-picker';

type Props = {
  setId?: number;
  exerciseId?: number;
  exerciseName?: string;
  title?: string;
  onUploaded?: (job: VideoJob) => void;
};

const FILE_ICON_SIZE = 20;

function SelectedFileSummary({ file }: { file: VideoUploadFile }) {
  const theme = useTheme();
  const sizeText = formatVideoSizeMb(file.fileSize);
  return (
    <View style={[styles.fileRow, { backgroundColor: theme.surface }]}>
      <Ionicons name="film-outline" size={FILE_ICON_SIZE} color={theme.primary} accessible={false} importantForAccessibility="no" />
      <View style={styles.fileTexts}>
        <AppText variant="body" numberOfLines={1}>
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

function PickButtons({ onPick }: { onPick: (source: VideoPickSource) => void }) {
  return (
    <View style={styles.pickRow}>
      <View style={styles.pickBtn}>
        <OutlineButton label="Chọn video từ máy" onPress={() => onPick('library')} />
      </View>
      {Platform.OS !== 'web' && (
        <View style={styles.pickBtn}>
          <OutlineButton label="Quay video mới" onPress={() => onPick('camera')} />
        </View>
      )}
    </View>
  );
}

function UploadFeedback({
  hasTarget,
  errorText,
  queuedNotice,
}: {
  hasTarget: boolean;
  errorText: string | null;
  queuedNotice: string | null;
}) {
  const theme = useTheme();
  return (
    <>
      {!hasTarget && (
        <AppText variant="meta" color={theme.textMuted}>
          Hãy chọn bài tập ở bước trên trước khi gửi phân tích.
        </AppText>
      )}
      {errorText !== null && (
        <AppText variant="meta" color={theme.flame} accessibilityLiveRegion="polite">
          {errorText}
        </AppText>
      )}
      {queuedNotice !== null && (
        <AppText variant="meta" color={theme.primary} accessibilityLiveRegion="polite">
          {queuedNotice}
        </AppText>
      )}
    </>
  );
}

export function VideoUploadPanel({ setId, exerciseId, exerciseName, title = 'Tải video mới', onUploaded }: Props) {
  const theme = useTheme();
  const uploadMutation = useUploadVideoJob();
  const [selectedFile, setSelectedFile] = useState<VideoUploadFile | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);

  const hasTarget = setId !== undefined || exerciseId !== undefined;
  const canSubmit = hasTarget && selectedFile !== null && !uploadMutation.isPending;

  const handlePick = async (source: VideoPickSource) => {
    setLocalError(null);
    setQueuedNotice(null);
    uploadMutation.reset();
    const outcome = await pickVideo(source);
    if (outcome.kind === 'error') {
      setLocalError(outcome.message);
      return;
    }
    if (outcome.kind === 'picked') setSelectedFile(outcome.file);
  };

  const handleUpload = async () => {
    if (!selectedFile || !canSubmit) return;
    setLocalError(null);
    setQueuedNotice(null);
    try {
      const job = await uploadMutation.mutateAsync({ file: selectedFile, setId, exerciseId });
      setSelectedFile(null);
      setQueuedNotice('Đã gửi video vào hàng đợi AI YOLOv8-Pose. Kết quả sẽ tự cập nhật bên dưới.');
      onUploaded?.(job);
    } catch {
      // Lỗi hiển thị qua `uploadMutation.error`.
    }
  };

  const errorText = localError ?? (uploadMutation.isError ? getErrorMessage(uploadMutation.error) : null);
  const subtitle = exerciseName
    ? `Bài tập đã chọn: ${exerciseName} • Hỗ trợ MP4, MOV, WebM (tối đa 100 MB).`
    : 'Chọn video tập luyện đã quay trên máy (MP4, MOV, WebM, tối đa 100 MB) để AI phân tích.';

  return (
    <View testID="video-upload-panel" style={[styles.card, { backgroundColor: theme.surfaceMuted }]}>
      <AppText variant="itemTitle" accessibilityRole="header">
        {title}
      </AppText>
      <AppText variant="meta" color={theme.text}>
        {subtitle}
      </AppText>

      <PickButtons onPick={(source) => void handlePick(source)} />
      {selectedFile !== null && <SelectedFileSummary file={selectedFile} />}
      <UploadFeedback hasTarget={hasTarget} errorText={errorText} queuedNotice={queuedNotice} />

      <GradientButton
        label={uploadMutation.isPending ? 'Đang tải video lên...' : 'Gửi AI phân tích'}
        onPress={() => void handleUpload()}
        loading={uploadMutation.isPending}
        disabled={!canSubmit}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, padding: spacing.lg, gap: spacing.md },
  pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pickBtn: { flexGrow: 1, minWidth: 150 },
  fileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.card,
  },
  fileTexts: { flex: 1, gap: spacing.xs },
});
