import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { presetById } from '@/ai/presets';
import { Chip, IconButton, Row, Section } from '@/components/ui';
import { deleteAllConversations } from '@/db/conversationsRepo';
import { deleteMemory, listMemories, type Memory } from '@/db/memoriesRepo';
import { getSetting } from '@/db/settingsRepo';
import { confirm } from '@/lib/confirm';
import { allowExactReminders, exactRemindersAllowed } from '@/services/reminders';
import { useChatStore } from '@/store/chatStore';
import { useActiveProvider, useProviderStore } from '@/store/providerStore';
import { useVoiceStore, VOICE_LANGUAGES } from '@/store/voiceStore';
import { useWakeWordStore, WAKE_LABEL } from '@/store/wakeWordStore';
import { Spacing, useColors } from '@/theme';

const SPEEDS = [
  { rate: 0.8, label: 'Slower' },
  { rate: 1, label: 'Normal' },
  { rate: 1.25, label: 'Faster' },
];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const providers = useProviderStore((s) => s.providers);
  const activeId = useProviderStore((s) => s.activeId);
  const setActive = useProviderStore((s) => s.setActive);
  const active = useActiveProvider();
  const voiceLanguage = useVoiceStore((s) => s.language);
  const voiceRate = useVoiceStore((s) => s.rate);
  const voiceChosen = useVoiceStore((s) => !!s.voiceId);
  const wakeEnabled = useWakeWordStore((s) => s.enabled);
  const wakePhrase = useWakeWordStore((s) => s.custom?.phrase ?? WAKE_LABEL);
  const [memories, setMemories] = useState<Memory[]>([]);
  // The start of the custom instructions, as a preview; empty when none are set.
  const [instructions, setInstructions] = useState('');
  // null until known, or when this build has no reminders.
  const [exactReminders, setExactReminders] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      listMemories(db).then(setMemories);
      Promise.all([getSetting(db, 'about_user'), getSetting(db, 'reply_style')]).then((texts) =>
        setInstructions(texts.filter(Boolean).join(' · ').replace(/\s+/g, ' '))
      );
      exactRemindersAllowed().then(setExactReminders, () => setExactReminders(null));
    }, [db])
  );

  const clearHistory = async () => {
    if (!(await confirm('Clear conversation history?', 'Every chat will be deleted from this phone.', 'Clear'))) return;
    await deleteAllConversations(db);
    useChatStore.getState().forget('all');
  };

  const removeMemory = async (memory: Memory) => {
    if (!(await confirm('Forget this?', `Nova will forget: “${memory.text}”`, 'Forget'))) return;
    await deleteMemory(db, memory.id);
    setMemories((list) => list.filter((m) => m.id !== memory.id));
  };

  const allowExact = async () => {
    setExactReminders(await allowExactReminders().catch(() => null));
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      <Section
        title="AI provider"
        footer="Tap a provider to chat with it. API keys stay in this phone's secure storage and are only sent to the provider they belong to.">
        {providers.map((p, i) => (
          <Row
            key={p.id}
            first={i === 0}
            icon="sparkles"
            title={p.name}
            subtitle={`${presetById(p.presetId).label} · ${p.model || 'No model chosen'}`}
            selected={p.id === activeId}
            onPress={() => setActive(db, p.id)}
            right={
              <Pressable
                onPress={() => router.push({ pathname: '/provider/[id]', params: { id: String(p.id) } })}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={`Edit ${p.name}`}>
                <Text style={[styles.edit, { color: colors.accent, backgroundColor: colors.accentSoft }]}>Edit</Text>
              </Pressable>
            }
          />
        ))}
        <Row
          first={providers.length === 0}
          icon="add"
          title="Add provider"
          onPress={() => router.push({ pathname: '/provider/[id]', params: { id: 'new' } })}
        />
      </Section>

      <Section title="Offline AI" footer="Run a model on the phone itself: works without internet and nothing is sent anywhere.">
        <Row first icon="download" title="Models on this phone" chevron onPress={() => router.push('/phone-models')} />
      </Section>

      {active && (
        <Section title="Model" footer={`Used for every new message sent through ${active.name}.`}>
          <Row first icon="thinking" title="Model" value={active.model || 'Choose'} chevron onPress={() => router.push('/models')} />
        </Section>
      )}

      <Section title="Personalisation" footer="Tell Nova about yourself and how you like replies. It reads this with every message.">
        <Row
          first
          icon="edit"
          title="Custom instructions"
          subtitle={instructions || 'Not set'}
          chevron
          onPress={() => router.push('/instructions')}
        />
      </Section>

      <Section title="Privacy" footer="What Nova's AI can see, private mode, hidden numbers and a log of everything sent.">
        <Row first icon="lock" title="AI privacy" chevron onPress={() => router.push('/ai-privacy')} />
      </Section>

      <Section
        title="Memory"
        footer="Facts Nova saved when you asked it to remember something. They are sent with every message, so Nova knows them in any chat.">
        {memories.length === 0 ? (
          <Row first icon="memory" title="Nothing remembered yet" subtitle='Try "Remember that I prefer short replies".' />
        ) : (
          memories.map((memory, i) => (
            <Row
              key={memory.id}
              first={i === 0}
              icon="memory"
              title={memory.text}
              right={
                <IconButton
                  icon="delete"
                  label={`Forget ${memory.text}`}
                  color={colors.textSecondary}
                  onPress={() => removeMemory(memory)}
                />
              }
            />
          ))
        )}
      </Section>

      <Section
        title="Voice"
        footer="The language Nova listens for when you talk to it or type by voice, and speaks its replies in. Nova replies in the language you use.">
        {VOICE_LANGUAGES.map((language, i) => (
          <Row
            key={language.code}
            first={i === 0}
            title={language.label}
            selected={language.code === voiceLanguage}
            onPress={() => useVoiceStore.getState().setLanguage(db, language.code)}
          />
        ))}
      </Section>

      <Section title="Spoken replies" footer="How Nova sounds when it talks to you or reads a reply aloud.">
        <Row first icon="voice" title="Voice" value={voiceChosen ? 'Chosen' : 'Phone default'} chevron onPress={() => router.push('/voices')} />
        <Row icon="refresh" title="Speed" />
        <View style={styles.speeds}>
          {SPEEDS.map((speed) => (
            <Chip
              key={speed.rate}
              label={speed.label}
              selected={Math.abs(speed.rate - voiceRate) < 0.01}
              onPress={() => useVoiceStore.getState().setRate(db, speed.rate)}
            />
          ))}
        </View>
      </Section>

      {process.env.EXPO_OS === 'android' && (
        <Section title="Lock screen" footer={`Talk to Nova with the screen off by saying "${wakePhrase}".`}>
          <Row first icon="voice" title="Wake word" value={wakeEnabled ? 'On' : 'Off'} chevron onPress={() => router.push('/wake-word')} />
        </Section>
      )}

      {process.env.EXPO_OS === 'android' && (
        <Section
          title="Reminders"
          footer="Lets reminders arrive at the exact minute. Without it, Android may deliver them a few minutes late to save battery.">
          <Row
            first
            icon="reminder"
            title="Exact reminder times"
            value={exactReminders === null ? 'Unavailable' : exactReminders ? 'On' : 'Off'}
            chevron={exactReminders === false}
            onPress={exactReminders === false ? allowExact : undefined}
          />
        </Section>
      )}

      <Section title="Data">
        <Row first icon="download" title="Back up and restore" chevron onPress={() => router.push('/backup')} />
        <Row icon="delete" title="Clear conversation history" destructive onPress={clearHistory} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.xl },
  edit: { fontSize: 14, fontWeight: '700', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, overflow: 'hidden' },
  speeds: { flexDirection: 'row', gap: Spacing.sm, paddingLeft: 62, paddingRight: Spacing.lg, paddingBottom: Spacing.md, marginTop: -Spacing.xs },
});
