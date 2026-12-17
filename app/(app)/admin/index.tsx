import { Redirect, useLocalSearchParams } from 'expo-router';
export default function Alias() {
  return <Redirect href={{ pathname: '/admin/dashboard', params: useLocalSearchParams() }} />;
}
