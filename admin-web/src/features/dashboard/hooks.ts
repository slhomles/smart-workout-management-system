/** Hooks TanStack Query và prefers-reduced-motion cho trang Tổng quan. */
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { fetchSystemSummary } from './api';
import type { SystemSummaryParams, SystemSummaryResponse } from './types';
import { REDUCED_MOTION_QUERY, getPrefersReducedMotion } from './utils';

export const SYSTEM_SUMMARY_QUERY_KEY = ['dashboard', 'system-summary'] as const;

export function useSystemSummary(
  params: SystemSummaryParams,
  options?: { enabled?: boolean },
) {
  return useQuery<SystemSummaryResponse>({
    queryKey: [...SYSTEM_SUMMARY_QUERY_KEY, params.from ?? null, params.to ?? null],
    queryFn: () => fetchSystemSummary(params),
    enabled: options?.enabled ?? true,
  });
}

export function usePrefersReducedMotion(): boolean {
  const [isReducedMotion, setIsReducedMotion] = useState<boolean>(getPrefersReducedMotion);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mediaQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setIsReducedMotion(event.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
    };
  }, []);

  return isReducedMotion;
}
