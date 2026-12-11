// Trình phát video khung xương kết quả trên Mobile (iOS/Android dùng `expo-video`).
import { useQuery } from '@tanstack/react-query';
import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, LoadingState } from '@/components/common';
import { MEDIA_STALE_MS } from '@/hooks/exercise-wiki/useMediaUrl';
import { resolveMediaUrl } from '@/screens/exercise-wiki/wiki-utils';
import { getAccessToken } from '@/services/api/session-storage';
import { getMedia } from '@/services/exercise-wiki';
import { radius, spacing, useTheme } from '@/styles/theme';

export type SeekRequest = { seconds: number; nonce: number };

type Props = {
  mediaId: string;
  seekRequest: SeekRequest | null;
};

const ABSOLUTE_URL_PATTERN = /^https?:\/\//;
const PLAYER_HEIGHT = 240;

function NativePlayerView({ source, seekRequest }: { source: VideoSource; seekRequest: SeekRequest | null }) {
  const player = useVideoPlayer(source, (instance) => {
    instance.loop = false;
  });

  useEffect(() => {
    if (!seekRequest) return;
    player.seekBy(seekRequest.seconds - player.currentTime);
    player.play();
  }, [player, seekRequest]);

  return (
    <VideoView
      testID="video-result-player"
      player={player}
      style={styles.video}
      contentFit="contain"
      nativeControls
    />
  );
}

export function VideoResultPlayer({ mediaId, seekRequest }: Props) {
  const theme = useTheme();
  const [token, setToken] = useState<string | null>(null);
  const media = useQuery({
    queryKey: ['media', mediaId],
    queryFn: () => getMedia(mediaId),
    retry: false,
    staleTime: MEDIA_STALE_MS,
  });

  const rawUrl = media.data?.url ?? null;
  const needsAuth = rawUrl !== null && !ABSOLUTE_URL_PATTERN.test(rawUrl);

  useEffect(() => {
    if (!needsAuth) return;
    let active = true;
    void getAccessToken().then((value) => {
      if (active) setToken(value);
    });
    return () => {
      active = false;
    };
  }, [needsAuth]);

  const source = useMemo<VideoSource | null>(() => {
    if (rawUrl === null) return null;
    if (!needsAuth) return { uri: rawUrl };
    if (token === null) return null;
    const resolvedUri = resolveMediaUrl(rawUrl);
    if (resolvedUri === null) return null;
    return { uri: resolvedUri, headers: { Authorization: `Bearer ${token}` } };
  }, [rawUrl, needsAuth, token]);

  if (media.isPending || (needsAuth && token === null)) {
    return (
      <View style={[styles.box, { backgroundColor: theme.surfaceMuted }]}>
        <LoadingState label="Đang tải video khung xương..." />
      </View>
    );
  }
  if (media.isError || source === null) {
    return (
      <View style={[styles.box, { backgroundColor: theme.surfaceMuted }]}>
        <AppText variant="meta" color={theme.textMuted}>
          Chưa tải được video khung xương kết quả.
        </AppText>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { backgroundColor: theme.surfaceMuted }]}>
      <NativePlayerView source={source} seekRequest={seekRequest} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.icon, overflow: 'hidden' },
  video: { width: '100%', height: PLAYER_HEIGHT },
  box: { borderRadius: radius.icon, padding: spacing.lg, alignItems: 'center', justifyContent: 'center' },
});
