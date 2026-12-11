/**
 * Hook bật/tắt giữ sáng màn hình theo giai đoạn tập của màn AI (spec fe-ai-trainer-ux-v3 §2.2).
 * Bật khi ở camera/căn khung/đang tập; tắt khi rời sang tổng kết hoặc unmount.
 */
import { useEffect, useMemo } from 'react';

import { createKeepAwakeAdapter, TRAINER_KEEP_AWAKE_TAG } from './keep-awake';

export function useKeepAwake(isActive: boolean): void {
  const adapter = useMemo(() => createKeepAwakeAdapter(), []);

  useEffect(() => {
    if (!isActive) return undefined;
    void adapter.activate(TRAINER_KEEP_AWAKE_TAG);
    return () => {
      void adapter.deactivate(TRAINER_KEEP_AWAKE_TAG);
    };
  }, [adapter, isActive]);
}
