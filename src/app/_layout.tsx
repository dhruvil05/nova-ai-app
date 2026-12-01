import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider, useSQLiteContext } from 'expo-sqlite';
import { Suspense, useEffect, type ReactNode } from 'react';
import { ActivityIndicator, useColorScheme, View } from 'react-native';

import { ConfirmDialog } from '@/components/ConfirmDialog';
import { listImageUris } from '@/db/conversationsRepo';
import { migrate } from '@/db/migrate';
import { removeUnusedImages } from '@/services/attachments';
import { readPendingFiles } from '@/services/files';
import { initReminders } from '@/services/reminders';
import { lockWhenBackgrounded } from '@/store/privacyStore';
import { useProviderStore } from '@/store/providerStore';
import { useVoiceStore } from '@/store/voiceStore';
import { initWakeWord } from '@/store/wakeWordStore';
import { Colors } from '@/theme';

export default function RootLayout() {
  useEffect(() => initReminders(), []);
  useEffect(() => lockWhenBackgrounded(), []);
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };

  return (
    <ThemeProvider value={theme}>
      <Suspense fallback={<Loading color={colors.textSecondary} background={colors.background} />}>
        <SQLiteProvider databaseName="nova.db" onInit={migrate} useSuspense>
          <LoadProviders>
            <Stack screenOptions={{ headerShadowVisible: false }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="conversations" options={{ title: 'Chats' }} />
              <Stack.Screen name="settings" options={{ title: 'Settings' }} />
              <Stack.Screen name="provider/[id]" options={{ title: 'Provider' }} />
              <Stack.Screen name="models" options={{ title: 'Choose model' }} />
              <Stack.Screen name="instructions" options={{ title: 'Custom instructions' }} />
              <Stack.Screen name="note/[id]" options={{ title: '' }} />
              <Stack.Screen name="music/collection" options={{ title: '' }} />
              <Stack.Screen name="file/[id]" options={{ title: '' }} />
              <Stack.Screen name="voices" options={{ title: 'Voice' }} />
              <Stack.Screen name="wake-word" options={{ title: 'Wake word' }} />
              <Stack.Screen name="player" options={{ headerShown: false, presentation: 'modal', animation: 'slide_from_bottom' }} />
            </Stack>
          </LoadProviders>
        </SQLiteProvider>
      </Suspense>
      {/* Used by confirm() on web; native confirmations use the system Alert. */}
      <ConfirmDialog />
    </ThemeProvider>
  );
}

function LoadProviders({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const load = useProviderStore((s) => s.load);
  useEffect(() => {
    load(db);
    useVoiceStore.getState().load(db).catch(() => {});
  }, [db, load]);
  useEffect(() => {
    // Photos picked but never sent, or left by deleted chats, are removed once per start.
    listImageUris(db)
      .then(removeUnusedImages)
      .catch(() => {});
    // Files imported just before Nova was closed still need their text read.
    readPendingFiles(db).catch(() => {});
  }, [db]);
  // Lock-screen voice: the wake word starts a voice conversation (Android, newer builds).
  useEffect(() => initWakeWord(db), [db]);
  return children;
}

function Loading({ color, background }: { color: string; background: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      <ActivityIndicator color={color} />
    </View>
  );
}
