import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Figtree_700Bold } from '@expo-google-fonts/figtree/700Bold';
import { useFonts } from 'expo-font';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider, useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { Suspense, use, useEffect, type ReactNode } from 'react';
import { ActivityIndicator, AppState, useColorScheme, View } from 'react-native';

import { setRequestGuard } from '@/ai/llm';
import { requestGuard } from '@/ai/privacy';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { HeaderBack } from '@/components/HeaderBack';
import { ICON_FONT } from '@/components/Icon';
import { LockedScreen } from '@/components/LockedScreen';
import { listImageUris } from '@/db/conversationsRepo';
import { DATABASE_NAME, encryptOldDatabase, unlockDatabase } from '@/db/encryption';
import { migrate } from '@/db/migrate';
import { removeUnusedImages } from '@/services/attachments';
import { runAutoBackup } from '@/services/autoBackup';
import { readPendingFiles } from '@/services/files';
import { initReminders } from '@/services/reminders';
import { initLock, useLockStore } from '@/store/lockStore';
import { lockWhenBackgrounded } from '@/store/privacyStore';
import { useProviderStore } from '@/store/providerStore';
import { useVoiceIdStore } from '@/store/voiceIdStore';
import { useVoiceStore } from '@/store/voiceStore';
import { initWakeWord } from '@/store/wakeWordStore';
import { Colors, FONT } from '@/theme';

// Stays up until the fonts are ready, so text and icons never change shape on screen.
void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  useEffect(() => initReminders(), []);
  useEffect(() => lockWhenBackgrounded(), []);
  const [fontLoaded, fontError] = useFonts([
    {
      fontFamily: FONT,
      fontDefinitions: [
        { path: Figtree_400Regular, weight: 400 },
        { path: Figtree_500Medium, weight: 500 },
        { path: Figtree_600SemiBold, weight: 600 },
        { path: Figtree_700Bold, weight: 700 },
      ],
    },
    ICON_FONT,
  ]);
  // Without the fonts Nova still opens, in the phone's own.
  const ready = fontLoaded || !!fontError;
  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const colors = Colors[scheme];
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, primary: colors.accent, background: colors.background, card: colors.background, text: colors.text, border: colors.border },
  };

  if (!ready) return null;
  return (
    <ThemeProvider value={theme}>
      <Suspense fallback={<Loading color={colors.textSecondary} background={colors.background} />}>
        <WaitFor promise={databaseReady}>
        <SQLiteProvider databaseName={DATABASE_NAME} onInit={openDatabase} useSuspense>
          <LoadProviders>
            <LockGuard>
              <Stack
                screenOptions={{
                  headerShadowVisible: false,
                  headerTitleStyle: { fontFamily: FONT, fontWeight: '700', fontSize: 22 },
                  headerTitleAlign: 'left',
                  headerLeft: () => <HeaderBack />,
                  contentStyle: { backgroundColor: colors.background },
                }}>
                <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                <Stack.Screen name="conversations" options={{ title: 'Past chats' }} />
                <Stack.Screen name="settings" options={{ title: 'Settings' }} />
                <Stack.Screen name="providers" options={{ title: 'Providers' }} />
                <Stack.Screen name="about-you" options={{ title: 'About you' }} />
                <Stack.Screen name="voice" options={{ title: 'Voice' }} />
                <Stack.Screen name="reminders-updates" options={{ title: 'Reminders and updates' }} />
                <Stack.Screen name="provider/[id]" options={{ title: 'Provider' }} />
                <Stack.Screen name="models" options={{ title: 'Choose model' }} />
                <Stack.Screen name="phone-models" options={{ title: 'Models on this phone' }} />
                <Stack.Screen name="instructions" options={{ title: 'Custom instructions' }} />
                <Stack.Screen name="note/[id]" options={{ title: '' }} />
                <Stack.Screen name="music/collection" options={{ title: '' }} />
                <Stack.Screen name="file/[id]" options={{ title: '' }} />
                <Stack.Screen name="voices" options={{ title: 'Nova’s voice' }} />
                <Stack.Screen name="wake-word" options={{ title: 'Wake word' }} />
                <Stack.Screen name="ai-privacy" options={{ title: 'AI privacy' }} />
                <Stack.Screen name="ai-log" options={{ title: 'Sent to AI' }} />
                <Stack.Screen name="backup" options={{ title: 'Backup and history' }} />
                <Stack.Screen name="web-search" options={{ title: 'Web search' }} />
                <Stack.Screen name="share" options={{ title: 'Share to Nova' }} />
                <Stack.Screen name="talk" options={{ headerShown: false }} />
                <Stack.Screen name="player" options={{ headerShown: false, presentation: 'modal', animation: 'slide_from_bottom' }} />
              </Stack>
            </LockGuard>
          </LoadProviders>
        </SQLiteProvider>
        </WaitFor>
      </Suspense>
      {/* Used by confirm() on web; native confirmations use the system Alert. */}
      <ConfirmDialog />
    </ThemeProvider>
  );
}

// Started once: the old plain database is encrypted before anything opens it.
const databaseReady = encryptOldDatabase();

async function openDatabase(db: SQLiteDatabase) {
  await unlockDatabase(db);
  await migrate(db);
}

/** Suspends until `promise` settles; a failure goes to the error screen. */
function WaitFor({ promise, children }: { promise: Promise<void>; children: ReactNode }) {
  use(promise);
  return children;
}

function LoadProviders({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const load = useProviderStore((s) => s.load);
  useEffect(() => {
    load(db);
    useVoiceStore.getState().load(db).catch(() => {});
    useVoiceIdStore.getState().load(db).catch(() => {});
  }, [db, load]);
  useEffect(() => {
    // Every request to an AI provider passes through here: hidden numbers and the Sent to AI log.
    setRequestGuard(requestGuard(db));
    return () => setRequestGuard(null);
  }, [db]);
  useEffect(() => {
    // Photos picked but never sent, or left by deleted chats, are removed once per start.
    listImageUris(db)
      .then(removeUnusedImages)
      .catch(() => {});
    // Files imported just before Nova was closed still need their text read.
    readPendingFiles(db).catch(() => {});
  }, [db]);
  useEffect(() => {
    // Automatic backups run when Nova is opened, if one is due; a problem shows on the backup screen.
    const backUp = () => void runAutoBackup(db).catch(() => {});
    backUp();
    const subscription = AppState.addEventListener('change', (state) => state === 'active' && backUp());
    return () => subscription.remove();
  }, [db]);
  // Lock-screen voice: the wake word starts a voice conversation (Android, newer builds).
  useEffect(() => initWakeWord(db), [db]);
  useEffect(() => initLock(), []);
  return children;
}

/**
 * While the phone is locked (Nova showing over the lock screen after the
 * wake word), the app is covered by the locked screen and hidden from
 * screen readers, so only the voice chat can be used.
 */
function LockGuard({ children }: { children: ReactNode }) {
  const locked = useLockStore((s) => s.locked);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }} importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
        {children}
      </View>
      {locked && <LockedScreen />}
    </View>
  );
}

function Loading({ color, background }: { color: string; background: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: background }}>
      <ActivityIndicator color={color} />
    </View>
  );
}
