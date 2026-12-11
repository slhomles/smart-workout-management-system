// Trình phát video khung xương kết quả trên Web (HTML5 `<video>`): hỗ trợ cả S3 presigned URL lẫn local Bearer blob.
import { skipToken, useQuery } from '@tanstack/react-query';
import { createElement, useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, LoadingState } from '@/components/common';
import { MEDIA_STALE_MS } from '@/hooks/exercise-wiki/useMediaUrl';
import { api } from '@/services/api/client';
import { getMedia } from '@/services/exercise-wiki';
import { radius, spacing, useTheme } from '@/styles/theme';

export type SeekRequest = { seconds: number; nonce: number };

type Props = {
  mediaId: string;
  seekRequest: SeekRequest | null;
};

const ABSOLUTE_URL_PATTERN = /^https?:\/\//;
const API_PREFIX_PATTERN = /^\/api\/v1/;

async function fetchBlobUrl(rawUrl: string): Promise<string> {
  const relativePath = rawUrl.replace(API_PREFIX_PATTERN, '');
  const res = await api.get<Blob>(relativePath, { responseType: 'blob' });
  return URL.createObjectURL(res.data);
}

function useWebVideoSrc(rawUrl: string | null) {
  const isAbsolute = rawUrl !== null && ABSOLUTE_URL_PATTERN.test(rawUrl);
  const needsBlob = rawUrl !== null && !isAbsolute;
  const blobQuery = useQuery({
    queryKey: ['media-video-blob', rawUrl],
    queryFn: needsBlob ? () => fetchBlobUrl(rawUrl) : skipToken,
    enabled: needsBlob,
    retry: false,
    staleTime: MEDIA_STALE_MS,
  });

  useEffect(() => {
    const url = blobQuery.data;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [blobQuery.data]);

  return {
    src: isAbsolute ? rawUrl : (blobQuery.data ?? null),
    isLoading: needsBlob && blobQuery.isPending,
    isError: needsBlob && blobQuery.isError,
  };
}

export function VideoResultPlayer({ mediaId, seekRequest }: Props) {
  const theme = useTheme();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const media = useQuery({
    queryKey: ['media', mediaId],
    queryFn: () => getMedia(mediaId),
    retry: false,
    staleTime: MEDIA_STALE_MS,
  });
  const resolved = useWebVideoSrc(media.data?.url ?? null);

  useEffect(() => {
    if (!seekRequest || !videoRef.current) return;
    videoRef.current.currentTime = seekRequest.seconds;
    void videoRef.current.play().catch(() => undefined);
  }, [seekRequest]);

  if (media.isPending || resolved.isLoading) {
    return (
      <View style={[styles.box, { backgroundColor: theme.surfaceMuted }]}>
        <LoadingState label="Đang tải video khung xương..." />
      </View>
    );
  }
  if (media.isError || resolved.isError || resolved.src === null) {
    return (
      <View style={[styles.box, { backgroundColor: theme.surfaceMuted }]}>
        <AppText variant="meta" color={theme.textMuted}>
          Chưa tải được video khung xương kết quả.
        </AppText>
      </View>
    );
  }

  return (
    <View testID="video-result-player" style={[styles.wrap, { backgroundColor: theme.surfaceMuted }]}>
      {createElement('video', {
        ref: videoRef,
        src: resolved.src,
        controls: true,
        playsInline: true,
        style: { width: '100%', maxHeight: 360, borderRadius: radius.icon, display: 'block' },
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderRadius: radius.icon, overflow: 'hidden' },
  box: { borderRadius: radius.icon, padding: spacing.lg, alignItems: 'center', justifyContent: 'center' },
});
