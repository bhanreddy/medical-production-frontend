import { useEffect, useState } from 'react';
import { LiquidGlassProvider } from '@/components/glass/LiquidGlass';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { Stack } from 'expo-router';
import { ToastProvider } from '@/components/ui/Toast';
import { QueryClientProvider, focusManager } from '@tanstack/react-query';
import { queryClient } from '@/api/queryClient';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { AppState, Platform, StyleSheet } from 'react-native';
import { restore, clinicView } from '@/workspace/session';
import { JetBrainsMono_500Medium } from '@expo-google-fonts/jetbrains-mono/500Medium';
import { useAuthStore } from '@/stores/authStore';
import { SecureStorage } from '@/lib/secureStorage';
import { ThemeFade } from '@/workspace/ThemeSwitch';
import { Page, Act } from '@/workspace/ui';

function QueryLifecycleProvider() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    focusManager.setFocused(AppState.currentState === null || AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) =>
      focusManager.setFocused(state === 'active'),
    );
    return () => {
      subscription.remove();
      focusManager.setFocused(undefined);
    };
  }, []);
  return null;
}

function Bootstrap() {
  const [ready, set] = useState(false);
  const retry = () => {
    set(false);
    void restore()
      .catch(() => useAuthStore.setState({ restoreError: true }))
      .finally(() => set(true));
  };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const change = (e: StorageEvent) => {
      if (!SecureStorage.usesLocalStorage() || !['med_pos_session_v2', 'med_pos_user', null].includes(e.key))
        return;
      if (e.key === 'med_pos_user' && e.oldValue === e.newValue) return;
      // Drop any cached clinic data when a different tab replaces this session.
      window.location.reload();
    };
    window.addEventListener('storage', change);
    return () => window.removeEventListener('storage', change);
  }, []);
  useEffect(retry, []);
  const error = useAuthStore((s) => s.restoreError);
  if (!ready) return null;
  if (error)
    return (
      <Page title="Restoring your session" subtitle="Your saved session couldn’t be verified.">
        <Act label="Try again" onPress={retry} />
        <Act
          label="Sign out"
          kind="quiet"
          onPress={() => {
            clinicView();
            useAuthStore.getState().logout();
          }}
        />
      </Page>
    );
  return <Stack screenOptions={{ headerShown: false, animation: 'none' }} />;
}
export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    JetBrainsMono_500Medium,
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
  });
  if (!fontsLoaded && !fontError) return null;
  return (
    <GestureHandlerRootView style={styles.container}>
      <QueryClientProvider client={queryClient}>
        <LiquidGlassProvider>
          <BottomSheetModalProvider>
            <QueryLifecycleProvider />
            <Bootstrap />
            <ThemeFade />
            <ToastProvider />
          </BottomSheetModalProvider>
        </LiquidGlassProvider>
      </QueryClientProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
