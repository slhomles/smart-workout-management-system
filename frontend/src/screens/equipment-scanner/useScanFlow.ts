/**
 * Điều phối màn quét (spec fe-equipment-scanner §2.2 "Chụp ảnh / chọn ảnh", "4 trạng thái"): chọn ảnh,
 * dòng thông báo chọn ảnh, ảnh xem trước và gửi ảnh đi nhận diện. Giữ file vừa gửi để "Thử lại" gửi lại
 * đúng file đó mà không mở lại picker.
 */
import { useState } from 'react';

import { useEquipmentScan } from '@/hooks/equipment-scanner/useEquipmentScan';
import type { PickedAsset, ScanUploadFile } from '@/types/equipment-scanner';

import { pickScanImage, type ScanSource } from './scan-picker';

export type ScanFlow = ReturnType<typeof useScanFlow>;

export function useScanFlow() {
  const scan = useEquipmentScan();
  const [pickError, setPickError] = useState<string | null>(null);
  const [asset, setAsset] = useState<PickedAsset | null>(null);
  const [lastFile, setLastFile] = useState<ScanUploadFile | null>(null);
  const { isPending, mutate } = scan;

  const runPick = async (source: ScanSource) => {
    const outcome = await pickScanImage(source);
    // Huỷ hoặc không có ảnh: giữ nguyên trạng thái hiện tại, không gọi API.
    if (outcome.kind === 'canceled') return;
    // Ảnh không hợp lệ: chỉ hiện lỗi, giữ kết quả quét trước đó (nếu có).
    if (outcome.kind === 'error') {
      setPickError(outcome.message);
      return;
    }
    setPickError(null);
    setAsset(outcome.asset);
    setLastFile(outcome.file);
    mutate(outcome.file);
  };

  const pick = (source: ScanSource) => {
    // Hai nút đã `disabled` khi đang nhận diện; chặn thêm ở đây để không thể gửi lần hai.
    if (isPending) return;
    void runPick(source);
  };

  const retry = () => {
    if (lastFile !== null) mutate(lastFile);
  };

  return { scan, pickError, asset, pick, retry };
}
