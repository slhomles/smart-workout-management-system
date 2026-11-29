/**
 * Đồng hồ đếm ngược dùng chung cho màn sẵn sàng và màn nghỉ (spec fe-workout §2.2 "Đang tập", §6 ý 6).
 * Chỉ lưu thời điểm kết thúc; mỗi giây tính lại số giây còn lại từ mốc đó (`AGENT_RESOURCES.md` §3.1), nên app
 * chạy nền hay rời màn rồi quay lại vẫn đúng giờ. Component dùng hook chỉ mount khi đồng hồ đang chạy.
 */
import { useEffect, useRef, useState } from 'react';

import { secondsLeft } from '@/screens/workout/workout-format';

const TICK_MS = 1000;

/** Số giây còn lại đến `endsAt` (ms); về 0 thì gọi `onFinish` một lần. */
export function useCountdown(endsAt: number, onFinish: () => void): number {
  const [now, setNow] = useState(() => Date.now());
  const onFinishRef = useRef(onFinish);

  useEffect(() => {
    onFinishRef.current = onFinish;
  });

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const remaining = secondsLeft(endsAt, now);

  useEffect(() => {
    if (remaining === 0) onFinishRef.current();
  }, [remaining]);

  return remaining;
}
