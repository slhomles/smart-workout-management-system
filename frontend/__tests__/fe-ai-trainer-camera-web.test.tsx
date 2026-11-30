import { render, renderHook } from '@testing-library/react-native';

import {
  PoseCamera,
  useCameraAccess,
  WEB_CAMERA_UNSUPPORTED_MESSAGE,
} from '@/screens/ai-trainer/camera/index.web';

describe('Bản web dự phòng của camera AI (index.web.ts)', () => {
  it('WEB-01 useCameraAccess trả về denied và các hàm rỗng an toàn', async () => {
    const { result } = await renderHook(() => useCameraAccess());

    expect(result.current.status).toBe('denied');
    await expect(result.current.request()).resolves.toBeUndefined();
    expect(() => result.current.openSettings()).not.toThrow();
  });

  it('WEB-02 PoseCamera không render và báo lỗi không hỗ trợ trên web', async () => {
    const onPose = jest.fn();
    const onError = jest.fn();
    await render(<PoseCamera facing="front" isActive onPose={onPose} onError={onError} />);

    expect(onError).toHaveBeenCalledWith(WEB_CAMERA_UNSUPPORTED_MESSAGE);
    expect(onPose).not.toHaveBeenCalled();
  });
});
