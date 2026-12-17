import { Redirect } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';
import { home } from '@/workspace/session';
export default function Root() {
  const s = useAuthStore();
  return <Redirect href={!s.isAuthenticated ? '/login' : s.locked ? '/pin' : home()} />;
}
