import { WorkerSessionScreen } from '@/components/WorkerSessionScreen';
import { AppStoreProvider, useAppStore } from '@/store/appStore';
import { useFrameworkReady } from '@/hooks/useFrameworkReady';
import { palette } from '@/theme';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootGate() {
  const { storageLoaded, hasConfirmedSession } = useAppStore();

  if (!storageLoaded) {
    return null;
  }

  if (!hasConfirmedSession) {
    return (
      <>
        <WorkerSessionScreen />
        <StatusBar style="dark" />
      </>
    );
  }

  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: palette.background } }}>
        <Stack.Screen name="+not-found" />
      </Stack>
      <StatusBar style="dark" />
    </>
  );
}

export default function RootLayout() {
  useFrameworkReady();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <AppStoreProvider>
      <RootGate />
    </AppStoreProvider>
  );
}
