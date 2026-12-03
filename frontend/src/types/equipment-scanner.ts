/**
 * Kiểu dữ liệu `/ai/equipment-scans` (spec fe-equipment-scanner §2.3 "Kiểu"), khớp
 * `backend/app/schemas/equipment_scan.py`. Giữ snake_case như JSON; `id` lần quét là UUID `string`,
 * ID danh mục (`*_equipment_id`, `exercise_id`) là `number` (frontend-standards §3); `scanned_at` là chuỗi ISO.
 */

/** `ScanFeedback` của `app/models/enums.py`. */
export type ScanFeedback = 'correct' | 'incorrect';

export type EquipmentPrediction = {
  equipment_id: number;
  equipment_code: string;
  equipment_name: string;
  confidence: number;
};

export type SuggestedExercise = {
  exercise_id: number;
  slug: string;
  exercise_name: string;
  difficulty_rank: number;
};

/** `EquipmentScanResponse`: top-1 có thể `null` khi model không nhận ra thiết bị nào. */
export type EquipmentScan = {
  id: string;
  model_name: string;
  model_version: string;
  latency_ms: number | null;
  scanned_at: string;
  predicted_equipment_id: number | null;
  predicted_equipment_code: string | null;
  predicted_equipment_name: string | null;
  confidence: number | null;
  /** Ngưỡng do server quyết định; client chỉ đọc (spec §6 ý 9). */
  is_confident: boolean;
  feedback: ScanFeedback | null;
  corrected_equipment_id: number | null;
  resolved_equipment_id: number | null;
  predictions: EquipmentPrediction[];
  suggested_exercises: SuggestedExercise[];
};

export type ScanMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Phần file của multipart: FormData của React Native gửi object `{ uri, name, type }` thành file. */
export type ScanUploadFile = { uri: string; name: string; type: ScanMimeType };

/** Tập con của `ImagePickerAsset` (`expo-image-picker`) để hàm thuần test được. */
export type PickedAsset = {
  uri: string;
  mimeType?: string | null;
  fileName?: string | null;
  fileSize?: number | null;
};

export type ScanUploadResult = { ok: true; file: ScanUploadFile } | { ok: false; error: string };
