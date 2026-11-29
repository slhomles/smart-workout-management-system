/**
 * Quyền camera cho màn AI (spec fe-ai-trainer §2.2 "Giai đoạn camera", §2.3 "Camera").
 * Mở giai đoạn camera là người dùng đã bấm "Bắt đầu tập với AI", nên xin quyền ngay một lần;
 * bị từ chối thì màn hiện nút "Cấp quyền camera" (gọi `request`) và "Mở cài đặt".
 */
import { useCallback, useEffect, useState } from 'react';
import { Linking } from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';

export type CameraAccessStatus = 'checking' | 'granted' | 'denied';

export type CameraAccess = {
  status: CameraAccessStatus;
  request: () => Promise<void>;
  openSettings: () => void;
};

export function useCameraAccess(): CameraAccess {
  const { hasPermission, requestPermission } = useCameraPermission();
  const [isChecking, setIsChecking] = useState(!hasPermission);

  useEffect(() => {
    if (hasPermission) return;
    let isMounted = true;
    // Lỗi khi xin quyền coi như bị từ chối: màn vẫn cho bấm "Cấp quyền camera" để thử lại.
    requestPermission()
      .catch(() => false)
      .then(() => {
        if (isMounted) setIsChecking(false);
      });
    return () => {
      isMounted = false;
    };
  }, [hasPermission, requestPermission]);

  const request = useCallback(async () => {
    await requestPermission();
  }, [requestPermission]);

  const openSettings = useCallback(() => {
    // Không mở được trang cài đặt thì không còn đường nào khác; màn vẫn giữ nút "Cấp quyền camera".
    Linking.openSettings().catch(() => undefined);
  }, []);

  const status: CameraAccessStatus = hasPermission ? 'granted' : isChecking ? 'checking' : 'denied';
  return { status, request, openSettings };
}
