/**
 * Chọn video đã quay trên máy hoặc quay mới (chạy cả Android/iOS qua `expo-image-picker` và Web qua `<input type="file">`).
 * Kiểm giới hạn kích thước 100 MB trước khi gửi lên máy chủ để phản hồi lỗi tức thì cho người dùng.
 */
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import type { VideoUploadFile } from '@/types/video-jobs';

export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const VIDEO_TOO_LARGE_MESSAGE = 'Video vượt quá giới hạn tối đa 100 MB. Hãy chọn đoạn ngắn hơn.';
export const VIDEO_CAMERA_PERMISSION_MESSAGE = 'Cần quyền truy cập camera để quay video tập luyện.';

export type VideoPickSource = 'library' | 'camera';

export type VideoPickOutcome =
  | { kind: 'picked'; file: VideoUploadFile }
  | { kind: 'error'; message: string }
  | { kind: 'canceled' };

const CANCELED: VideoPickOutcome = { kind: 'canceled' };
const WEB_ACCEPT = 'video/mp4,video/quicktime,video/webm,video/x-msvideo,.mp4,.mov,.webm,.avi';

export function formatVideoSizeMb(bytes: number | undefined): string | null {
  if (bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

function defaultVideoName(mime: string): string {
  if (mime.includes('quicktime')) return 'workout.mov';
  if (mime.includes('webm')) return 'workout.webm';
  if (mime.includes('msvideo')) return 'workout.avi';
  return 'workout.mp4';
}

function pickVideoWeb(): Promise<VideoPickOutcome> {
  return new Promise((resolve) => {
    if (typeof document === 'undefined') {
      resolve(CANCELED);
      return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = WEB_ACCEPT;
    let settled = false;
    const finish = (outcome: VideoPickOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };
    input.onchange = () => {
      const selected = input.files?.[0];
      if (!selected) {
        finish(CANCELED);
        return;
      }
      if (selected.size > MAX_VIDEO_BYTES) {
        finish({ kind: 'error', message: VIDEO_TOO_LARGE_MESSAGE });
        return;
      }
      const mime = selected.type || 'video/mp4';
      finish({
        kind: 'picked',
        file: {
          uri: URL.createObjectURL(selected),
          name: selected.name || defaultVideoName(mime),
          type: mime,
          fileSize: selected.size,
          webFile: selected,
        },
      });
    };
    input.oncancel = () => finish(CANCELED);
    input.click();
  });
}

async function pickVideoNative(source: VideoPickSource): Promise<VideoPickOutcome> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['videos'], quality: 0.8 };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return { kind: 'error', message: VIDEO_CAMERA_PERMISSION_MESSAGE };
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    result = await ImagePicker.launchImageLibraryAsync(options);
  }
  const asset = result.canceled ? undefined : result.assets[0];
  if (asset === undefined) return CANCELED;
  if (asset.fileSize !== undefined && asset.fileSize > MAX_VIDEO_BYTES) {
    return { kind: 'error', message: VIDEO_TOO_LARGE_MESSAGE };
  }
  const mime = asset.mimeType || 'video/mp4';
  return {
    kind: 'picked',
    file: {
      uri: asset.uri,
      name: asset.fileName || defaultVideoName(mime),
      type: mime,
      fileSize: asset.fileSize,
      duration: asset.duration ?? undefined,
    },
  };
}

export async function pickVideo(source: VideoPickSource): Promise<VideoPickOutcome> {
  if (Platform.OS === 'web') return pickVideoWeb();
  return pickVideoNative(source);
}
