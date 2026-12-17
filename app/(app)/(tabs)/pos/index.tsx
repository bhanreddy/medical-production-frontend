import { Redirect, useLocalSearchParams } from 'expo-router';
export default function Alias() {
  return <Redirect href={{ pathname: '/billing/new', params: useLocalSearchParams() }} />;
}
