/**
 * Điểm vào duy nhất của phần native camera/MediaPipe (spec fe-ai-trainer §2.3 "Camera", §6 ý 5).
 * Màn hình import từ đây để test `jest.mock('@/screens/ai-trainer/camera')` thay được nguyên module.
 */
export { PoseCamera, type PoseCameraProps } from './PoseCamera';
export { useCameraAccess, type CameraAccess, type CameraAccessStatus } from './useCameraAccess';
