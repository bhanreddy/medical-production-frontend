import { useEffect, useRef, useCallback } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuthStore } from '@/stores/authStore';
import { queryClient } from '@/api/queryClient';
import { logout } from '../session';

const timeout = 5 * 60 * 1000;
export function useIdleLock(enabled: boolean) {
  const last = useRef(Date.now());
  const check = useCallback(() => {
    if (Date.now() - last.current < timeout) return false;
    if (Platform.OS === 'web') logout();
    else {
      useAuthStore.setState({ locked: true });
      void queryClient.cancelQueries();
      queryClient.clear();
    }
    return true;
  }, []);
  const touch = useCallback(() => {
    if (!check()) last.current = Date.now();
  }, [check]);
  useEffect(() => {
    if (!enabled) return;
    last.current = Date.now();
    const timer = setInterval(check, 5000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    const events = ['pointerdown', 'keydown', 'wheel'];
    if (Platform.OS === 'web') for (const name of events) window.addEventListener(name, touch, true);
    return () => {
      clearInterval(timer);
      sub.remove();
      if (Platform.OS === 'web') for (const name of events) window.removeEventListener(name, touch, true);
    };
  }, [enabled, check, touch]);
  return touch;
}
