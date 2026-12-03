/**
 * Hàm thuần của màn quét thiết bị (spec fe-equipment-scanner §2.3 "Hàm thuần").
 * Không gọi API, không đọc state; màn hình và hook dùng lại để test được riêng.
 */
// Chỉ import kiểu: hàm thuần không nạp module native của picker.
import type { ImagePickerOptions } from 'expo-image-picker';

import { PERMISSION_DENIED_MESSAGE } from '@/screens/auth/form-errors';
import { getErrorCode, getErrorMessage } from '@/services/api/errors';
import type {
  EquipmentPrediction,
  PickedAsset,
  ScanMimeType,
  ScanUploadResult,
} from '@/types/equipment-scanner';
import { formatNumber } from '@/utils/format';

// Ngưỡng khớp backend (spec equipment-recognition §6 ý 3): client chặn trước các ca chắc chắn bị 422 (spec §6 ý 7).
export const MAX_SCAN_BYTES = 10_485_760;

/** `exif: false` vì không cần metadata ảnh; `quality < 1` để picker iOS thường trả JPEG thay vì HEIC. */
export const PICKER_OPTIONS: ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };

/** Tên buổi tạo mới khi chưa có buổi `in_progress` (spec §6 ý 11; ≤ 150 ký tự theo backend). */
export const SCAN_SESSION_NAME = 'Buổi tập hôm nay';

const UNSUPPORTED_FORMAT_MESSAGE = 'Chỉ hỗ trợ ảnh JPEG hoặc PNG';
const FILE_TOO_LARGE_MESSAGE = 'Ảnh vượt quá 10 MB';
const UNKNOWN_CONFIDENCE_LABEL = 'Độ tin cậy chưa xác định';
const SESSION_ENDED_MESSAGE = 'Buổi tập vừa kết thúc. Hãy bấm thêm lại để tạo buổi mới';

const FILE_EXTENSION_PATTERN = /\.([a-z0-9]+)$/i;
const EXTENSION_MIME_TYPES: Record<string, ScanMimeType> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const DEFAULT_FILE_NAMES: Record<ScanMimeType, string> = {
  'image/jpeg': 'scan.jpg',
  'image/png': 'scan.png',
  'image/webp': 'scan.webp',
};

// Rẽ nhánh theo `error.code`, KHÔNG theo `message` (Claude_api_respone.md §3; spec §6 ý 5).
const SCAN_ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  ['validation_error', 'Ảnh không hợp lệ. Hãy chụp lại bằng ảnh JPEG hoặc PNG dưới 10 MB'],
  ['service_unavailable', 'Dịch vụ nhận diện đang bận, vui lòng thử lại sau ít phút'],
  ['permission_denied', PERMISSION_DENIED_MESSAGE],
]);

const ADD_ERROR_MESSAGES: ReadonlyMap<string, string> = new Map([
  ['session_not_in_progress', SESSION_ENDED_MESSAGE],
  ['workout_session_not_found', SESSION_ENDED_MESSAGE],
  ['session_already_in_progress', 'Bạn vừa bắt đầu một buổi tập khác. Hãy bấm thêm lại'],
  ['exercise_not_found', 'Bài tập này không còn trong thư viện'],
  ['permission_denied', PERMISSION_DENIED_MESSAGE],
]);

function typeFromExtension(path: string): string | null {
  const cleanPath = path.split(/[?#]/, 1)[0] ?? '';
  const extension = FILE_EXTENSION_PATTERN.exec(cleanPath)?.[1]?.toLowerCase();
  return extension === undefined ? null : (EXTENSION_MIME_TYPES[extension] ?? null);
}

/** `mimeType` thắng; thiếu thì suy từ đuôi `fileName`, thiếu nữa thì từ `uri`. Android có thể trả `image/jpg`. */
function resolveType(asset: PickedAsset): string | null {
  if (asset.mimeType) {
    const mimeType = (asset.mimeType.split(';')[0] ?? '').trim().toLowerCase();
    return mimeType === 'image/jpg' ? 'image/jpeg' : mimeType;
  }
  return typeFromExtension(asset.fileName ?? '') ?? typeFromExtension(asset.uri);
}

function isScanMimeType(type: string | null): type is ScanMimeType {
  return type === 'image/jpeg' || type === 'image/png' || type === 'image/webp';
}

/** Không có `fileSize` thì bỏ qua: backend vẫn là nơi kiểm cuối (spec §6 ý 7). */
function isTooLarge(fileSize: number | null | undefined): boolean {
  return fileSize !== null && fileSize !== undefined && fileSize > MAX_SCAN_BYTES;
}

export function toScanUpload(asset: PickedAsset): ScanUploadResult {
  const type = resolveType(asset);
  if (!isScanMimeType(type)) return { ok: false, error: UNSUPPORTED_FORMAT_MESSAGE };
  if (isTooLarge(asset.fileSize)) return { ok: false, error: FILE_TOO_LARGE_MESSAGE };
  return { ok: true, file: { uri: asset.uri, name: asset.fileName || DEFAULT_FILE_NAMES[type], type } };
}

function percent(confidence: number): string {
  return formatNumber(confidence * 100, 0) + '%';
}

/** Độ tin cậy do server trả, client chỉ hiển thị (spec §6 ý 9). */
export function confidenceLabel(confidence: number | null): string {
  return confidence === null ? UNKNOWN_CONFIDENCE_LABEL : 'Độ tin cậy ' + percent(confidence);
}

export function predictionLine(p: EquipmentPrediction): string {
  return p.equipment_name + ' · ' + percent(p.confidence);
}

/** Mã không có trong bảng thì dùng `getErrorMessage` (lỗi mạng ra "Không kết nối được máy chủ"). */
function messageByCode(messages: ReadonlyMap<string, string>, err: unknown): string {
  const code = getErrorCode(err);
  const message = code === null ? undefined : messages.get(code);
  return message ?? getErrorMessage(err);
}

export function scanErrorMessage(err: unknown): string {
  return messageByCode(SCAN_ERROR_MESSAGES, err);
}

export function addErrorMessage(err: unknown): string {
  return messageByCode(ADD_ERROR_MESSAGES, err);
}
