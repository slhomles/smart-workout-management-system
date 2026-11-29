import { EmptyState, ErrorState, LoadingState } from '@/components/common';

import { ScanResultCard } from './ScanResultCard';
import { scanErrorMessage } from './scan-utils';
import type { ScanFlow } from './useScanFlow';

type Props = { scan: ScanFlow['scan']; onRetry: () => void };

/**
 * Vùng trạng thái của lần quét (spec fe-equipment-scanner §2.2 "4 trạng thái"): đang nhận diện, lỗi có
 * "Thử lại", không nhận ra thiết bị, hoặc thẻ kết quả. Chưa quét lần nào thì không hiện gì (trạng thái rỗng
 * chỉ có khung quét và hai nút).
 */
export function ScanStatus({ scan, onRetry }: Props) {
  if (scan.isPending) return <LoadingState label="Đang nhận diện thiết bị..." />;
  if (scan.isError) return <ErrorState message={scanErrorMessage(scan.error)} onRetry={onRetry} />;
  if (!scan.data) return null;
  if (scan.data.predicted_equipment_id === null) {
    return (
      <EmptyState
        title="Không nhận diện được thiết bị"
        message="Hãy chụp lại rõ hơn: đủ sáng, thấy toàn bộ máy"
        icon="scan-outline"
      />
    );
  }
  return <ScanResultCard result={scan.data} />;
}
