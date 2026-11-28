/**
 * Giá trị trễ `delayMs` sau lần đổi cuối (spec fe-exercise-wiki §2.2 ý 2, §2.3 "Hook"): ô tìm kiếm chỉ đưa
 * từ khoá vào tham số khi người dùng ngừng gõ, để không gọi API mỗi phím (spec §6 ý 11).
 */
import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
