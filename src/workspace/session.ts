import { create } from 'zustand';
import { Platform } from 'react-native';
import { router } from 'expo-router';
import { api, type Row } from './data';
import { queryClient } from '@/api/queryClient';
import { setClinicContext } from '@/api/client';
import { SecureStorage } from '@/lib/secureStorage';
import { useAuthStore } from '@/stores/authStore';
import { accountHome } from './work/policy';
import { useCartStore } from '@/stores/cartStore';
import { createClient, type Session } from '@supabase/supabase-js';
import 'react-native-url-polyfill/auto';

const getView = () => {
  try {
    return Platform.OS === 'web' ? JSON.parse(sessionStorage.getItem('medpos-view') || 'null') : null;
  } catch {
    return null;
  }
};
export const useView = create<{ id: string; name: string }>(() => getView() || { id: '', name: '' });
function clearWorkspace() {
  void queryClient.cancelQueries();
  queryClient.clear();
  useCartStore.getState().clearCart();
}
export function clinicView(id = '', name = '') {
  if (id && useAuthStore.getState().user?.role !== 'SUPER_ADMIN') return;
  clearWorkspace();
  setClinicContext(id);
  useView.setState({ id, name });
  if (Platform.OS === 'web') {
    if (id) sessionStorage.setItem('medpos-view', JSON.stringify({ id, name }));
    else sessionStorage.removeItem('medpos-view');
  }
}
export function logout() {
  clinicView();
  useAuthStore.getState().logout();
  router.replace('/login');
}
// Only carry the two supported checkout callbacks through login or device unlock.
export function paymentDestination(value?: string) {
  if (typeof value !== 'string') return;
  const [path, query] = value.split('?');
  if (path !== '/settings/billing' && path !== '/payment-return') return;
  const params = new URLSearchParams(query);
  const order = params.get('merchantOrderId') || params.get('merchant_order_id');
  return {
    pathname: path as '/settings/billing' | '/payment-return',
    params: { merchantOrderId: order || '' },
  };
}
export function home() {
  return accountHome(useAuthStore.getState().user?.role, !!useView.getState().id);
}
export async function restore(onHydrated?: () => void) {
  const auth = useAuthStore.getState();
  const saved = await auth.hydrateAuthFromSecureStorage();
  if (!saved) {
    setClinicContext('');
    useView.setState({ id: '', name: '' });
    return;
  }
  const state = useAuthStore.getState();
  setClinicContext('');
  if (state.user?.id && state.user.role && state.user.role !== 'SUPER_ADMIN') {
    onHydrated?.();
  }
  const revision = SecureStorage.getRevision();
  try {
    const {
      data: { user },
    } = await api.get('/auth/me');
    if (revision !== SecureStorage.getRevision()) return;
    if (!user?.id || !user.role || (state.user && user.id !== state.user.id)) {
      useAuthStore.setState({ restoreError: true });
      return;
    }
    if (user.role === 'SUPER_ADMIN' && state.user?.role === 'SUPER_ADMIN')
      setClinicContext(useView.getState().id);
    else if (useView.getState().id)
      clinicView();
    else if (
      state.user &&
      (user.role !== state.user.role || (user.clinic_id || '') !== state.user.clinicId)
    )
      clearWorkspace();
    state.setUser({
      id: user.id,
      role: user.role,
      name: user.full_name || state.user?.name || user.name || user.email || 'User',
      email: user.email || state.user?.email,
      clinicId: user.clinic_id || '',
    });
  } catch (e: any) {
    if (revision !== SecureStorage.getRevision()) return;
    if (!state.user || state.user.role === 'SUPER_ADMIN' || (e.response && e.response.status < 500))
      useAuthStore.setState({ restoreError: true });
  }
}
let client: ReturnType<typeof createClient> | undefined;
export async function signIn(email: string, password: string, remember: boolean) {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL,
    key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw Error('Sign-in is not configured.');
  client ??= createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.session) throw error || Error('Sign-in failed');
  await startSession(data.session, remember);
}
export async function startSession(session: Session, remember = true) {
  const { access_token, refresh_token, user } = session;
  await SecureStorage.setSessionPersistence(remember);
  await SecureStorage.saveTokens(access_token, refresh_token, 'supabase');
  try {
    const profile: Row = (await api.get('/auth/me')).data.user;
    if (profile?.id !== user.id || !profile.role)
      throw Error('Your workspace profile could not be verified.');
    clinicView();
    const account = {
      id: user.id,
      name: user.user_metadata?.full_name || profile.name || user.email?.split('@')[0],
      email: user.email || profile.email,
      role: profile.role,
      clinicId: profile.clinic_id || '',
    };
    await SecureStorage.saveUser(account);
    useAuthStore.setState({
      user: account,
      workplaceId: undefined,
      token: access_token,
      isBooting: false,
      isAuthenticated: true,
      locked: Platform.OS!=='web',
      canEnrollPin: Platform.OS!=='web',
      restoreError: false,
    });
  } catch (e) {
    await SecureStorage.clearAll();
    throw e;
  }
}
