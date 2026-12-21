import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient as api } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { useUIStore } from '@/stores/uiStore';
import { useAuthStore } from '@/stores/authStore';
export { date, day, formatTime12, isDay } from './dates';
export { api };
export type Row = Record<string, any>;
export const keyOf = (row: Row) => String(row.id || row._local_id || '');
export const money = (n: unknown = 0) =>
  '₹' + Number(n ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const msg = (err: any): string => {
  const value = err?.response?.data?.error;
  return String(
    value?.message ||
      (typeof value === 'string' && value) ||
      err?.response?.data?.message ||
      err?.message ||
      'Something went wrong. Try again.',
  );
};
export const notify = (text: string, type: 'error' | 'success' | 'info' = 'success') =>
  useUIStore.getState().addToast(text, type);
export const roles = () => useAuthStore.getState().user?.role;
export function useRole() {
  return useAuthStore((s) => s.user?.role);
}
export async function read<T = Row>(path: string, params?: Row, signal?: AbortSignal): Promise<T> {
  const { data } = await api.get(path, { params, signal });
  return data?.data ?? data;
}
export async function pages(path: string, params: Row = {}, signal?: AbortSignal) {
  const rows: Row[] = [];
  for (let page = 1; page <= 1000; page++) {
    const { data } = await api.get(path, { params: { ...params, page, limit: 100 }, signal });
    const list = data.data ?? data;
    if (!Array.isArray(list)) throw new Error('Unexpected list from ' + path);
    rows.push(...list);
    const total = data.pagination?.totalPages ?? data.pagination?.total_pages;
    if (
      total != null
        ? page >= total
        : data.pagination?.total != null
          ? rows.length >= data.pagination.total
          : list.length < 100 || !data.pagination
    )
      return rows;
    if (!list.length) break;
  }
  throw new Error('Could not load the complete report. Narrow the date range and retry.');
}
export function useGet<T = Row>(path: string, params?: Row, enabled = true) {
  return useQuery({
    queryKey: [path, params],
    enabled: enabled && !!path,
    queryFn: ({ signal }) => read<T>(path, params, signal),
  });
}
export function usePages(path: string, params?: Row, enabled = true) {
  return useQuery({
    queryKey: [path, 'all', params],
    enabled,
    queryFn: ({ signal }) => pages(path, params, signal),
  });
}
export function useDelay<T>(value: T, ms = 220) {
  const [v, set] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => set(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
export function useJob() {
  const busy = useRef(false),
    [pending, set] = useState(false),
    [error, fail] = useState('');
  async function run(job: () => Promise<unknown>, success?: string, onDone?: () => void) {
    if (busy.current) return;
    busy.current = true;
    set(true);
    fail('');
    try {
      await job();
      if (success) {
        notify(success);
        void queryClient.invalidateQueries({ type: 'active' });
      }
      onDone?.();
    } catch (e) {
      fail(msg(e));
    } finally {
      busy.current = false;
      set(false);
    }
  }
  return { pending, error, run, clear: () => fail('') };
}
export function useKeys(handler: (event: KeyboardEvent) => void) {
  const ref = useRef(handler);
  ref.current = handler;
  useFocusEffect(
    useCallback(() => {
      if (typeof document === 'undefined') return;
      const key = (e: KeyboardEvent) => {
        if (!e.defaultPrevented && !e.repeat && !e.isComposing) ref.current(e);
      };
      document.addEventListener('keydown', key, true);
      return () => document.removeEventListener('keydown', key, true);
    }, []),
  );
}
