import '@/lib/i18n';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';

import { Confetti } from '@/components/confetti';
import { ErrorScreen } from '@/components/error-screen';
import { FaceLock } from '@/components/face-lock';
import { Intro } from '@/components/intro';
import { ProNudge } from '@/components/pro-nudge';
import { Colors, isDark } from '@/constants/theme';
import { catchCrashes } from '@/lib/crash';
import { startBackup } from '@/lib/backup';
import { initPro } from '@/lib/pro';
import { listenForPushTaps } from '@/lib/push';
import { syncReminders } from '@/lib/reminders';
import { watchMoments } from '@/lib/moments';
import { useStore } from '@/lib/store';
import { syncWidgets } from '@/lib/widgets';
import { syncHealth } from '@/lib/health';
import { syncAssistant } from '@/lib/assistant';

SplashScreen.preventAutoHideAsync();
catchCrashes();

// Expo Router shows this when any screen throws.
export const ErrorBoundary = ErrorScreen;

export default function RootLayout() {
  const hydrated = useStore((s) => s.hydrated);
  useEffect(() => {
    if (!hydrated) return;
    SplashScreen.hideAsync();
    initPro().catch(() => {});
    syncReminders().catch(() => {});
    const stopTaps = listenForPushTaps();
    const stopMoments = watchMoments();
    const stopWidgets = syncWidgets();
    const stopHealth = syncHealth();
    const stopBackup = startBackup();
    const stopAssistant = syncAssistant();
    // Re-plan the streak saver whenever the food log changes.
    let timer: ReturnType<typeof setTimeout>;
    const unsub = useStore.subscribe((s, prev) => {
      if (s.days !== prev.days && s.reminders.streak) {
        clearTimeout(timer);
        timer = setTimeout(() => syncReminders().catch(() => {}), 1000);
      }
    });
    return () => { unsub(); clearTimeout(timer); stopTaps(); stopBackup(); stopMoments(); stopWidgets(); stopHealth(); stopAssistant(); };
  }, [hydrated]);
  if (!hydrated) return null;

  const sheet = { presentation: 'modal' as const, animation: Platform.OS === 'android' ? 'slide_from_bottom' as const : 'default' as const, contentStyle: { backgroundColor: Colors.surface } };
  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      {/* Android gets the smooth iPhone-style slide between pages; iPhone keeps its own. */}
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Colors.bg }, animation: Platform.OS === 'android' ? 'ios_from_right' : 'default' }}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="onboarding" options={{ gestureEnabled: false }} />
        <Stack.Screen name="recipe/[id]" options={sheet} />
        <Stack.Screen name="write-recipe" options={sheet} />
        <Stack.Screen name="ai-recipe" options={sheet} />
        {/* Someone's profile opens as a full page you're on, not a pop-up sheet (Aviv 2026-12-10). */}
        <Stack.Screen name="person/[id]" />
        <Stack.Screen name="scan" options={sheet} />
        <Stack.Screen name="snap" options={sheet} />
        <Stack.Screen name="people" options={sheet} />
        <Stack.Screen name="follows" options={sheet} />
        <Stack.Screen name="weight" options={sheet} />
        <Stack.Screen name="weight-progress" options={sheet} />
        <Stack.Screen name="settings" options={sheet} />
        <Stack.Screen name="goals" options={sheet} />
        <Stack.Screen name="edit-profile" options={sheet} />
        <Stack.Screen name="pro" options={sheet} />
        <Stack.Screen name="voice-log" options={sheet} />
        <Stack.Screen name="coach" options={sheet} />
        <Stack.Screen name="fridge" options={sheet} />
        <Stack.Screen name="share-stats" options={sheet} />
        <Stack.Screen name="shortcuts" options={sheet} />
        <Stack.Screen name="live-snap" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="more" options={sheet} />
        <Stack.Screen name="menu" options={sheet} />
        <Stack.Screen name="import-recipe" options={sheet} />
        <Stack.Screen name="meal-plan" options={sheet} />
        <Stack.Screen name="lighter/[id]" options={sheet} />
        <Stack.Screen name="badges" options={sheet} />
        <Stack.Screen name="challenges" options={sheet} />
        <Stack.Screen name="challenge/[id]" options={sheet} />
        <Stack.Screen name="classes" options={sheet} />
        <Stack.Screen name="chefs" options={sheet} />
        <Stack.Screen name="portions" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="cook/[id]" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="wrapped" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="watch" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="story/[id]" options={{ presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="search" options={{ animation: 'fade' }} />
        <Stack.Screen name="verification" options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: Colors.surface }, headerTintColor: Colors.ink }} />
        <Stack.Screen name="inbox" options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: Colors.bg }, headerTintColor: Colors.ink }} />
        <Stack.Screen name="chat/[id]" />
        <Stack.Screen name="bitey" />
        <Stack.Screen name="activity" options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: Colors.bg }, headerTintColor: Colors.ink }} />
        <Stack.Screen name="blocked" options={sheet} />
        <Stack.Screen name="sign-in" options={sheet} />
        <Stack.Screen name="record-video" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="gallery" options={{ presentation: 'fullScreenModal', animation: 'slide_from_bottom' }} />
        <Stack.Screen name="boards" options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: Colors.bg }, headerTintColor: Colors.ink }} />
        <Stack.Screen name="board/[id]" options={{ headerShown: true, title: '', headerShadowVisible: false, headerStyle: { backgroundColor: Colors.bg }, headerTintColor: Colors.ink }} />
      </Stack>
      <ProNudge />
      <Intro />
      <Confetti />
      <FaceLock />
    </>
  );
}
