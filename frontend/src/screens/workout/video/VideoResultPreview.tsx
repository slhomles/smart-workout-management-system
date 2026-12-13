/**
 * Xem / tải video kết quả đã vẽ khung xương xanh/đỏ (`result_video_media_id`) do worker YOLOv8-Pose v2 xuất.
 * Chỉ gọi `/media/{id}` khi người dùng chủ động bấm nút để không tốn băng thông khi lướt danh sách job.
 */
import { createElement, useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common';
import { TextButton } from '@/screens/workout/WorkoutButtons';
import { getErrorMessage } from '@/services/api/errors';
import { fetchMediaBlob, getVideoMedia } from '@/services/video-jobs';
import { radius, spacing, useTheme } from '@/styles/theme';

type Props = { mediaId: string };

export function VideoResultPreview({ mediaId }: Props) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (videoUrl && videoUrl.startsWith('blob:') && typeof URL !== 'undefined') {
        URL.revokeObjectURL(videoUrl);
      }
    };
  }, [videoUrl]);

  const handleToggle = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    if (videoUrl) {
      setOpen(true);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      if (Platform.OS === 'web') {
        const blob = await fetchMediaBlob(mediaId);
        const objectUrl = URL.createObjectURL(blob);
        setVideoUrl(objectUrl);
        setOpen(true);
      } else {
        const meta = await getVideoMedia(mediaId);
        if (meta.url.startsWith('http://') || meta.url.startsWith('https://')) {
          await Linking.openURL(meta.url);
        } else {
          setError('Video khung xương đã sẵn sàng — hãy mở trên trình duyệt web để xem hoặc tải trực tiếp.');
        }
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.wrap}>
      <TextButton
        label={loading ? 'Đang tải video khung xương...' : open ? 'Ẩn video khung xương' : 'Xem video khung xương'}
        onPress={() => void handleToggle()}
      />
      {error !== null && (
        <AppText variant="meta" color={theme.flame}>
          {error}
        </AppText>
      )}
      {open && videoUrl !== null && Platform.OS === 'web' && (
        <View style={[styles.playerBox, { backgroundColor: theme.surfaceMuted }]}>
          {createElement('video', {
            src: videoUrl,
            controls: true,
            playsInline: true,
            style: { width: '100%', maxHeight: 360, borderRadius: radius.card, backgroundColor: theme.background },
          })}
          {createElement(
            'a',
            {
              href: videoUrl,
              download: `ai-pose-result-${mediaId.slice(0, 8)}.mp4`,
              style: { color: theme.link, fontSize: 13, fontWeight: '600', textDecoration: 'none' },
            },
            'Tải video kết quả (.mp4)',
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  playerBox: { borderRadius: radius.card, padding: spacing.sm, gap: spacing.sm },
});
