import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useChatStore } from '@/store/chatStore';
import { useLockStore } from '@/store/lockStore';
import { useVoiceStore } from '@/store/voiceStore';
import { GradientFill, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';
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
        <View style={[styles.badgeGlow, { backgroundColor: colors.accentSoft }]}>
          <View style={[styles.badge, GradientFill]}>
            <Icon name="lock" size={28} color="#ffffff" />
          </View>
        </View>
        <Text style={[styles.title, { color: colors.text }]}>{voiceTrusted ? 'Nova recognised your voice' : 'Your phone is locked'}</Text>
        <Text style={[styles.text, styles.centered, { color: colors.textSecondary }]}>
          {voiceTrusted
            ? 'Nova can read your notes, files and chats for now. Changing or deleting anything needs your fingerprint.'
            : 'Nova can play music, set reminders, take notes and answer questions. Unlock for your notes, files, chats and memories.'}
        </Text>
        {question && (
          <View style={[styles.bubble, styles.mine, GradientFill]}>
            <Text style={[styles.text, { color: colors.onAccent }]}>{question}</Text>
          </View>
        )}
        {answer && (
          <View style={[styles.bubble, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>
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
  content: { flexGrow: 1, justifyContent: 'center', padding: Spacing.xl, gap: Spacing.lg },
  badgeGlow: { alignSelf: 'center', width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center' },
  badge: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 8px 20px rgba(113, 88, 245, 0.4)' },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.4, textAlign: 'center' },
  text: { fontSize: 16, lineHeight: 22 },
  centered: { textAlign: 'center' },
  bubble: { borderRadius: 20, paddingHorizontal: Spacing.md, paddingVertical: Spacing.sm, maxWidth: '90%', alignSelf: 'flex-start' },
  mine: { alignSelf: 'flex-end' },
  buttons: { gap: Spacing.sm },
});
