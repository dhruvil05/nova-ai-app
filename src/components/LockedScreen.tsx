import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useChatStore } from '@/store/chatStore';
import { useLockStore } from '@/store/lockStore';
import { useVoiceStore } from '@/store/voiceStore';
import { PageWidth, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';
import { Button } from './ui';
import { VoiceBar } from './VoiceBar';

/**
 * Covers the whole app while the phone is locked and Nova is showing over
 * the lock screen, so whoever is holding the phone sees only this voice
 * chat: never the tabs, notes, files or other chats.
 */
export function LockedScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const unlocking = useLockStore((s) => s.unlocking);
  // Re-read whenever the store changes, including when the trust runs out.
  const voiceTrusted = useLockStore((s) => s.voiceTrusted());
  const active = useVoiceStore((s) => s.active);
  const voiceError = useVoiceStore((s) => s.error);
  const { conversationId, restrictedChatId, messages, streaming, error } = useChatStore();
  // Only what was said since the phone was locked, unless Voice ID recognised the owner.
  const ownChat = conversationId !== null && (conversationId === restrictedChatId || voiceTrusted);
  const question = ownChat ? messages.findLast((m) => m.role === 'user')?.text : undefined;
  const answer = ownChat ? streaming?.text || messages.findLast((m) => m.role === 'assistant' && m.text.trim())?.text : undefined;
  const problem = error ?? voiceError;

  return (
    <View
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }]}
      // Takes every touch, so nothing behind it can be reached.
      onStartShouldSetResponder={() => true}
      accessibilityViewIsModal>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.badge, { backgroundColor: voiceTrusted ? colors.lime : colors.accentSoft }]}>
          <Icon name={voiceTrusted ? 'lockOpen' : 'lock'} size={32} color={voiceTrusted ? colors.ink : colors.accent} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{voiceTrusted ? 'Nova recognised your voice' : 'Your phone is locked'}</Text>
        <Text style={[styles.text, styles.centered, { color: colors.textSecondary }]}>
          {voiceTrusted
            ? 'Nova can read your notes, files and chats for now. Changing or deleting anything needs your fingerprint.'
            : 'Nova can play music, set reminders, take notes and answer questions. Unlock for your notes, files, chats and memories.'}
        </Text>
        {question && (
          <View style={[styles.bubble, styles.mine, { backgroundColor: colors.primary }]}>
            <Text style={[styles.text, { color: colors.onPrimary }]}>{question}</Text>
          </View>
        )}
        {answer && (
          <View style={[styles.bubble, { backgroundColor: colors.surface }]}>
            <Text style={[styles.text, { color: colors.text }]}>{answer}</Text>
          </View>
        )}
        {problem && <Text style={[styles.text, { color: colors.danger }]}>{problem}</Text>}
        <View style={styles.buttons}>
          {!active && <Button title="Talk to Nova" icon="voice" onPress={() => useVoiceStore.getState().start(db)} />}
          <Button
            title="Unlock for full access"
            icon="lock"
            variant="secondary"
            loading={unlocking}
            onPress={() => void useLockStore.getState().requestUnlock()}
          />
        </View>
      </ScrollView>
      {active && <VoiceBar />}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, flexGrow: 1, justifyContent: 'center', padding: Spacing.xl, gap: Spacing.lg },
  badge: { alignSelf: 'center', width: 80, height: 80, borderRadius: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  text: { fontSize: 16, lineHeight: 23 },
  centered: { textAlign: 'center' },
  bubble: { borderRadius: 22, borderBottomLeftRadius: 6, paddingHorizontal: Spacing.lg, paddingVertical: 11, maxWidth: '90%', alignSelf: 'flex-start' },
  mine: { alignSelf: 'flex-end', borderBottomLeftRadius: 22, borderBottomRightRadius: 6 },
  buttons: { gap: Spacing.sm },
});
