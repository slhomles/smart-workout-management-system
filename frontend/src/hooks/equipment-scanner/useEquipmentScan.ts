/**
 * `POST /ai/equipment-scans` (spec fe-equipment-scanner §2.3 "Hook"). Không cache vì mỗi lần quét là
 * một bản ghi mới phía server.
 */
import { useMutation } from '@tanstack/react-query';

import { createEquipmentScan } from '@/services/equipment-scanner';

export function useEquipmentScan() {
  return useMutation({ mutationFn: createEquipmentScan });
}
