/** Hook giữ chồng cursor cho bảng phân trang Trang trước / Trang sau (Claude_api_respone.md §5). */
import { useCallback, useState } from 'react';

type CursorState = {
  cursor: string | null;
  history: (string | null)[];
};

export type CursorPaginationState = {
  cursor: string | null;
  hasPrev: boolean;
  goNext: (nextCursor: string | null) => void;
  goPrev: () => void;
  reset: () => void;
};

const INITIAL_STATE: CursorState = { cursor: null, history: [] };

export function useCursorPagination(): CursorPaginationState {
  const [state, setState] = useState<CursorState>(INITIAL_STATE);

  const goNext = useCallback((nextCursor: string | null) => {
    if (!nextCursor) return;
    setState((prev) => ({
      cursor: nextCursor,
      history: [...prev.history, prev.cursor],
    }));
  }, []);

  const goPrev = useCallback(() => {
    setState((prev) => {
      if (prev.history.length === 0) return prev;
      const nextHistory = prev.history.slice(0, -1);
      const previousCursor = prev.history[prev.history.length - 1] ?? null;
      return { cursor: previousCursor, history: nextHistory };
    });
  }, []);

  const reset = useCallback(() => {
    setState(INITIAL_STATE);
  }, []);

  return {
    cursor: state.cursor,
    hasPrev: state.history.length > 0,
    goNext,
    goPrev,
    reset,
  };
}
