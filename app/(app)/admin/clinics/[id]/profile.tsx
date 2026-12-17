import { useLocalSearchParams } from 'expo-router';
import { Profile } from '@/workspace/Profile';
export default function Edit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Profile adminId={id} />;
}
