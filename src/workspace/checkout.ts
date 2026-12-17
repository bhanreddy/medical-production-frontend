import { Platform } from 'react-native';
import * as Browser from 'expo-web-browser';
import { store } from '@/utils/storage';
import { useAuthStore } from '@/stores/authStore';
import { api } from './data';
import { queryClient } from '@/api/queryClient';
import { useView } from './session';
const pending = new Map<string, Promise<void>>();
function storageKey(scope: 'user' | 'clinic') {
  const u = useAuthStore.getState().user;
  return 'medpos_phonepe_' + scope + '_' + u?.id + '_' + (useView.getState().id || u?.clinicId);
}
function update(key: string, order: string) {
  if (Platform.OS === 'web') {
    if (order) sessionStorage.setItem(key, order);
    else sessionStorage.removeItem(key);
  } else if (order) store.set(key, order);
  else store.delete(key);
}
export function pendingOrder(scope: 'user' | 'clinic') {
  const key = storageKey(scope);
  return (Platform.OS === 'web' ? sessionStorage.getItem(key) : store.getString(key)) || '';
}
export async function checkout(plan_name: string) {
  const key = storageKey('clinic');
  const { data } = await api.post('/subscriptions/create', { plan_name, billing_cycle: 'monthly' });
  const { merchant_order_id, redirect_url } = data.data || {};
  if (!merchant_order_id || !redirect_url || new URL(redirect_url).protocol !== 'https:')
    throw Error('Payment server returned an invalid checkout link.');
  update(key, merchant_order_id);
  if (Platform.OS === 'web') {
    window.location.assign(redirect_url);
    return;
  }
  await Browser.openBrowserAsync(redirect_url);
  if (pendingOrder('clinic') === merchant_order_id) await verify(merchant_order_id, 'clinic');
}
export function verify(order: string, scope: 'user' | 'clinic') {
  const storage = storageKey(scope),
    key = storageKey('user') + ':' + order;
  if (!order) return Promise.reject(Error('No payment order was found.'));
  const current = pending.get(key);
  if (current) return current;
  update(storage, order);
  const work = api
    .post('/subscriptions/verify-payment', { merchant_order_id: order })
    .then(({ data }) => {
      if (!data?.data?.subscription_id) throw Error('Payment has not been confirmed.');
      if (storageKey(scope) !== storage) return;
      for (const type of ['user', 'clinic'] as const)
        if (pendingOrder(type) === order) update(storageKey(type), '');
      void queryClient.invalidateQueries({ queryKey: ['/subscriptions/current'] });
    })
    .finally(() => pending.delete(key));
  pending.set(key, work);
  return work;
}
