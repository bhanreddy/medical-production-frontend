import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { fetch as nativeFetch } from 'expo/fetch';
import { useQueryClient } from '@tanstack/react-query';
import { getApiBaseURL } from '@/api/client';
import { useView } from '@/workspace/session';
import { useAuthStore } from '@/stores/authStore';
import { SecureStorage } from '@/lib/secureStorage';

/** One authenticated stream per active workspace. Keep bearer credentials out of URLs. */
export function useRealtimeEvents() {
  const queryClient = useQueryClient();
  const clinic = useView((s) => s.id),
    token = useAuthStore((s) => s.token);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let delay = 5000;
    const refresh = () => {
      void queryClient.invalidateQueries({ type: 'active' });
    };
    const schedule = (wait: number) => {
      if (!signal.aborted) timer = setTimeout(connect, wait);
    };
    async function connect() {
      if (signal.aborted) return;
      try {
        const access = await SecureStorage.getAccessToken();
        if (!access || signal.aborted) return;
        const headers: Record<string, string> = {
          Authorization: 'Bearer ' + access,
          Accept: 'text/event-stream',
        };
        if (clinic) headers['x-impersonate-clinic'] = clinic;
        const fetchStream = Platform.OS === 'web' ? fetch : nativeFetch;
        const response = await fetchStream(getApiBaseURL() + '/events/stream', { headers, signal });
        if (
          !response.ok ||
          !response.body?.getReader ||
          !response.headers.get('content-type')?.includes('text/event-stream')
        ) {
          await response.body?.cancel?.();
          throw Error('Live updates unavailable');
        }
        delay = 5000;
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        let buffer = '';
        while (!signal.aborted) {
          const { done, value } = await reader.read();
          if (done || signal.aborted) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const line of lines) {
            if (!line.startsWith('data:')) continue;
            try {
              const event = JSON.parse(line.slice(5));
              if (event?.type && !['CONNECTED', 'HEARTBEAT'].includes(event.type)) refresh();
            } catch {
              /* Ignore a malformed event without dropping subsequent messages. */
            }
          }
        }
        schedule(delay);
      } catch {
        if (signal.aborted) return;
        delay = Math.min(60000, delay * 2);
        if (delay === 60000) refresh();
        schedule(delay);
      }
    }
    void connect();
    const listener = AppState.addEventListener('change', (s) => {
      if (s === 'active') refresh();
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
      listener.remove();
    };
  }, [queryClient, clinic, token]);
}
