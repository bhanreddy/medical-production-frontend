import React, { createContext, useContext, useLayoutEffect, useState } from 'react';
import { Redirect, usePathname } from 'expo-router';
import { selectBranch } from '@/api/client';
import { queryClient } from '@/api/queryClient';
import { useCartStore } from '@/stores/cartStore';
import { useResource } from '../owner/api';
import { Act, Page, Status, T } from '../ui';
import { useAuthStore } from '@/stores/authStore';
import { logout } from '../session';
import { type Place, type Access, permits, staffHome } from './policy';

const Context = createContext<{ active?: Place; places: Place[]; switchTo: (place: Place) => void }>({
  places: [],
  switchTo: () => {},
});
export const useWork = () => useContext(Context);
export function useShopAction(permission: string) {
  const role = useAuthStore((s) => s.user?.role);
  const { active } = useWork();
  return active ? active.permissions.includes(permission) : role === 'SUPER_ADMIN';
}
function clearWorkplace() {
  void queryClient.cancelQueries({ predicate: (q) => !q.queryKey.includes('/auth/access') });
  queryClient.removeQueries({ predicate: (q) => !q.queryKey.includes('/auth/access') });
  useCartStore.getState().clearCart();
}
export function AccessBoundary({ children, managing }: { children: React.ReactNode; managing: boolean }) {
  const path = usePathname();
  const id = useAuthStore((s) => s.workplaceId);
  const owner = useAuthStore((s) => s.user?.role === 'OWNER');
  const [switching, setSwitching] = useState(false);
  const q = useResource<Access>('/auth/access', undefined, true, 120000);
  const places = (owner ? q.data?.staff_workplaces : q.data?.workplaces) || [];
  const active = managing ? undefined : places.find((w) => w.branch_id === id) || places[0];
  function switchTo(place: Place) {
    if (!places.includes(place) || place === active) return;
    setSwitching(true);
    useAuthStore.setState({ workplaceId: place.branch_id });
  }
  const [revision, setRevision] = useState('');
  const key = managing ? 'owner' : (active?.branch_id || '') + q.data?.version;
  useLayoutEffect(() => {
    if (!managing && (!q.data || q.error)) return;
    selectBranch(active?.branch_id || '');
    if (revision && revision !== key) clearWorkplace();
    setRevision(key);
    return () => selectBranch('');
  }, [key, q.error]);
  // Commit the selected branch before navigating. Otherwise the old workplace
  // can reject the new route while Expo Router is handling the transition.
  const home = active && staffHome(active);
  useLayoutEffect(() => {
    if (switching && path === home) setSwitching(false);
  }, [switching, path, home]);
  // Keep the same navigator when switching between management and a staff branch.
  // Remounting it during navigation resets the current route to the app root.
  const workspace = (
    <Context.Provider key={owner ? 'owner' : key} value={{ active, places, switchTo }}>
      {children}
    </Context.Provider>
  );
  if (managing) return workspace;
  if (q.error || q.isPending || (revision !== key && revision !== 'owner'))
    return (
      <Page title="Workspace access">
        <Status query={q} />
        <Act label="Sign out" onPress={logout} />
      </Page>
    );
  if (!active && owner)
    return <Redirect href={path === '/dashboard' || path === '/work' ? '/owner' : '/403'} />;
  if (!active)
    return (
      <Page title="No workplace assigned">
        <T>Ask the owner to assign an active business and branch.</T>
        <Act label="Sign out" onPress={logout} />
      </Page>
    );
  if ((switching || path === '/work') && home && home !== path) return <Redirect href={home} />;
  if (!permits(active, path)) return <Redirect href="/403" />;
  return workspace;
}
