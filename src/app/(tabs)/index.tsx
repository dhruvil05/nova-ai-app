import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useMemo, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Composer } from '@/components/Composer';
import { Icon, type IconName } from '@/components/Icon';
import { MessageBubble, type MessageBubbleProps } from '@/components/MessageBubble';
import { Text } from '@/components/Text';
import { VoiceBar } from '@/components/VoiceBar';
import { Button, EmptyState, IconButton } from '@/components/ui';
import { toolResultsAfter, type Message } from '@/db/conversationsRepo';
import { useKeyboardShown, useTabBarSpace } from '@/hooks/useTabBarSpace';
import { awaitsReply, useChatStore } from '@/store/chatStore';
import { useActiveProvider, useProviderStore } from '@/store/providerStore';
import { useVoiceStore } from '@/store/voiceStore';
import { PageWidth, Radius, Spacing, Type, useColors } from '@/theme';

type Item = { key: string; bubble: MessageBubbleProps };

/** Starters shown on an empty chat; each one sends its prompt. */
const STARTERS: { icon: IconName; title: string; prompt: string }[] = [
  { icon: 'notes', title: 'Summarise my latest notes', prompt: 'Summarise my most recent notes.' },
  { icon: 'reminder', title: 'Remind me tomorrow at 9', prompt: 'Remind me tomorrow at 9 am to check my plans for the day.' },
  { icon: 'music', title: 'Play something calm', prompt: 'Play some calm music from my library.' },
  { icon: 'folder', title: 'What’s in my files?', prompt: 'What files do I have, and what are they about?' },
];

/** Sent when the user taps Continue under a reply that was cut off. */
const CONTINUE_PROMPT = 'Continue from where you stopped.';

export default function ChatScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const provider = useActiveProvider();
  const providersLoaded = useProviderStore((s) => s.loaded);
  const { messages, streaming, error, send, retry, regenerate, editLast, stop, open, warmUp, conversationId, draft } = useChatStore();

  // A model on the phone reads the prompt and tools while the user is still typing.
  const phoneModel = provider?.kind === 'device' ? provider.model : null;
  useFocusEffect(
    useCallback(() => {
      if (phoneModel) warmUp(db, phoneModel, conversationId);
    }, [phoneModel, conversationId, warmUp, db])
  );
  const busy = streaming !== null;
  // The message box sits above the floating tab bar, which leaves while the keyboard is up.
  const tabBarSpace = useTabBarSpace();
  const bottomSpace = useKeyboardShown() ? 0 : tabBarSpace;
  const voiceActive = useVoiceStore((s) => s.active);
  const voiceError = useVoiceStore((s) => s.error);
  const readingId = useVoiceStore((s) => s.readingId);
  const continueReply = useCallback(() => send(db, CONTINUE_PROMPT), [db, send]);
  const regenerateReply = useCallback(() => regenerate(db), [db, regenerate]);

  // Editing ends by itself once a reply starts or the message is gone (another chat was opened).
  const [editing, setEditing] = useState<Message | null>(null);
  const editTarget = editing && !busy && messages.some((m) => m.id === editing.id) ? editing : null;

  // Saved messages, with each tool result folded into the card of the call that asked for it.
  const saved = useMemo(() => {
    const lastUser = messages.findLastIndex((m) => m.role === 'user');
    const list: Item[] = [];
    messages.forEach((m, i) => {
      if (m.role === 'user') {
        list.push({
          key: String(m.id),
          bubble: { role: 'user', text: m.text, images: m.images, onEdit: i === lastUser && !busy ? () => setEditing(m) : undefined },
        });
      } else if (m.role === 'assistant') {
        const results = toolResultsAfter(messages, i);
        const isLast = i === messages.length - 1;
        list.push({
          key: String(m.id),
          bubble: {
            role: 'assistant',
            text: m.text,
            model: m.model,
            reasoning: m.reasoning,
            cutOff: m.cutOff,
            toolsUnsupported: m.toolsUnsupported,
            onContinue: m.cutOff && isLast && !busy ? continueReply : undefined,
            onRegenerate: isLast && !busy ? regenerateReply : undefined,
            // In a voice conversation replies are spoken anyway.
            onReadAloud: voiceActive ? undefined : () => useVoiceStore.getState().readAloud(m.id, m.text),
            reading: readingId === m.id,
            tools: m.toolCalls?.map((call) => ({
              call,
              result: results.get(call.id)?.result,
              running: busy && i > lastUser && !results.has(call.id),
            })),
          },
        });
      }
    });
    return list;
  }, [messages, busy, continueReply, regenerateReply, voiceActive, readingId]);

  // The list is inverted so it stays pinned to the newest message.
  const items = useMemo(() => {
    const toolsRunning = saved.some((item) => item.bubble.tools?.some((tool) => tool.running));
    // While tools run their cards show progress, so an empty draft needs no spinner of its own.
    const showDraft = streaming !== null && (!!streaming.text || !!streaming.reasoning || !toolsRunning);
    const list = showDraft
      ? [...saved, { key: 'streaming', bubble: { role: 'assistant', text: streaming.text, reasoning: streaming.reasoning, pending: true } } satisfies Item]
      : [...saved];
    return list.reverse();
  }, [saved, streaming]);

  const needsSetup = providersLoaded && !provider;
  const canRetry = !busy && !!error && awaitsReply(messages);

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <IconButton icon="history" label="Past chats" variant="tonal" onPress={() => router.push('/conversations')} />
        <Pressable
          style={({ pressed }) => [styles.titleWrap, pressed && { opacity: 0.6 }]}
          onPress={() => router.push(provider ? '/models' : '/settings')}
          accessibilityRole="button"
          accessibilityLabel={provider ? `Change model. Using ${provider.model || 'no model yet'} from ${provider.name}` : 'Choose provider and model'}>
          <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
            {provider ? provider.model.replace(/\.gguf$/i, '') || 'Choose a model' : 'Nova'}
          </Text>
          {provider && <Icon name="chevronDown" size={18} color={colors.textSecondary} />}
        </Pressable>
        <IconButton icon="newChat" label="New chat" variant="tonal" onPress={() => open(db, null)} />
        <IconButton icon="settings" label="Settings" variant="tonal" onPress={() => router.push('/settings')} />
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={process.env.EXPO_OS === 'web' ? undefined : 'padding'}>
        {needsSetup ? (
          <View style={styles.center}>
            <EmptyState
              icon="sparkles"
              title="Connect an AI service"
              message="Add your API key for OpenAI, Anthropic, Gemini, OpenRouter, Groq, or any service with an OpenAI-compatible base URL.">
              <Button title="Add provider" icon="add" onPress={() => router.push({ pathname: '/provider/[id]', params: { id: 'new' } })} />
            </EmptyState>
          </View>
        ) : items.length === 0 ? (
          <ScrollView contentContainerStyle={styles.welcome} keyboardShouldPersistTaps="handled">
            <Text style={[Type.largeTitle, styles.greeting, { color: colors.text }]} accessibilityRole="header">
              How can I help?
            </Text>
            <Text style={[Type.body, styles.greetingSub, { color: colors.textSecondary }]}>
              Ask anything, or let Nova handle your notes, music, files and reminders.
            </Text>
            <View style={styles.starters}>
              {STARTERS.map((starter) => (
                <Pressable
                  key={starter.title}
                  onPress={() => send(db, starter.prompt)}
                  disabled={busy}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.starter,
                    { backgroundColor: pressed ? colors.surfaceStrong : colors.surface },
                  ]}>
                  <View style={[styles.starterIcon, { backgroundColor: colors.accentSoft }]}>
                    <Icon name={starter.icon} size={21} color={colors.accent} />
                  </View>
                  <Text style={[styles.starterText, { color: colors.text }]} numberOfLines={3}>
                    {starter.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
        ) : (
          <FlatList
            inverted
            data={items}
            keyExtractor={(item) => item.key}
            renderItem={({ item }) => <MessageBubble {...item.bubble} />}
            contentContainerStyle={styles.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
          />
        )}

        {error && (
          <View style={[styles.error, { backgroundColor: colors.dangerSurface }]}>
            <Icon name="error" size={18} color={colors.danger} />
            <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
            {canRetry && (
              <Pressable onPress={() => retry(db)} accessibilityRole="button" hitSlop={8}>
                <Text style={[styles.retry, { color: colors.danger }]}>Retry</Text>
              </Pressable>
            )}
          </View>
        )}

        {voiceError && !voiceActive && (
          <Pressable onPress={() => useVoiceStore.getState().clearError()} accessibilityRole="button" style={styles.voiceError}>
            <Text style={[styles.voiceErrorText, { color: colors.danger }]}>{voiceError}</Text>
          </Pressable>
        )}
        <View style={{ paddingBottom: bottomSpace }}>
        {voiceActive ? (
          <VoiceBar />
        ) : (
          <Composer
            // A new key starts the composer over, with the edited message's text, something shared, or empty.
            key={editTarget ? `edit-${editTarget.id}` : draft ? `draft-${draft.id}` : 'new'}
            initialText={editTarget ? editTarget.text : draft?.text}
            initialImages={editTarget ? undefined : draft?.images}
            editing={!!editTarget}
            onCancelEdit={() => setEditing(null)}
            busy={busy}
            disabled={needsSetup}
            onSend={(text, images) => {
              if (editTarget) {
                setEditing(null);
                editLast(db, text);
              } else {
                send(db, text, images);
              }
            }}
            onStop={stop}
            // A spoken conversation; the mic beside it types by voice instead.
            onTalk={needsSetup ? undefined : () => useVoiceStore.getState().start(db)}
          />
        )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  voiceError: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  voiceErrorText: { fontSize: 14, lineHeight: 20 },
  screen: { flex: 1 },
  flex: { flex: 1 },
  header: { ...PageWidth, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm },
  titleWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, minHeight: 44 },
  title: { fontSize: 17, fontWeight: '700', flexShrink: 1 },
  list: { ...PageWidth, padding: Spacing.lg, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  welcome: { ...PageWidth, flexGrow: 1, justifyContent: 'center', padding: Spacing.lg, gap: Spacing.sm },
  greeting: { paddingHorizontal: Spacing.xs },
  greetingSub: { paddingHorizontal: Spacing.xs, marginBottom: Spacing.lg },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  starter: { flexBasis: '47%', flexGrow: 1, borderRadius: Radius.lg, padding: Spacing.lg, gap: 14 },
  starterIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  starterText: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  error: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginHorizontal: Spacing.lg, marginBottom: Spacing.sm, padding: Spacing.md, borderRadius: Radius.md },
  errorText: { flex: 1, fontSize: 14, lineHeight: 19 },
  retry: { fontSize: 15, fontWeight: '700' },
});
