import { Redirect, useLocalSearchParams } from 'expo-router';
export default function Alias() {
  return <Redirect href={{ pathname: '/purchases/new', params: useLocalSearchParams() }} />;
}
