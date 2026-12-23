import Constants from 'expo-constants';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { loadAiPrivacy, type AiPrivacy } from '@/ai/privacy';
import { Text } from '@/components/Text';
import { Button, Hero, Row, Section, Tile } from '@/components/ui';
import { listMemories } from '@/db/memoriesRepo';
import { getSetting } from '@/db/settingsRepo';
import { formatDate } from '@/lib/format';
import { getSearchKey } from '@/lib/secrets';
import { loadAutoBackup } from '@/services/autoBackup';
import { useActiveProvider, useProviderStore } from '@/store/providerStore';
import { useVoiceStore, VOICE_LANGUAGES } from '@/store/voiceStore';
import { useWakeWordStore, WAKE_LABEL } from '@/store/wakeWordStore';
import { PageWidth, Spacing, Type, useColors } from '@/theme';

const ON_ANDROID = process.env.EXPO_OS === 'android';

function privacyState(privacy: AiPrivacy) {
  if (privacy.privateMode) return 'Private mode on';
  if (privacy.off.length) return `${privacy.off.length} kept from the AI`;
  return privacy.hideNumbers ? 'Numbers hidden' : 'Everything allowed';
}

/** What Nova is set to do, at a glance. Every option is one page further in. */
export default function SettingsScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const active = useActiveProvider();
  const phoneModel = useProviderStore((s) => s.providers.some((p) => p.kind === 'device' && p.model));
  const language = useVoiceStore((s) => s.language);
  const wakeEnabled = useWakeWordStore((s) => s.enabled);
  const wakePhrase = useWakeWordStore((s) => s.custom?.phrase ?? WAKE_LABEL);
  const [aboutYou, setAboutYou] = useState<{ memories: number; instructions: boolean } | null>(null);
  const [searchKey, setSearchKey] = useState(false);
  const [privacy, setPrivacy] = useState<AiPrivacy | null>(null);
  const [fallback, setFallback] = useState(false);
  // undefined until known, null when automatic backups are off.
  const [lastBackup, setLastBackup] = useState<string | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      Promise.all([listMemories(db), getSetting(db, 'about_user'), getSetting(db, 'reply_style')]).then(([memories, about, style]) =>
        setAboutYou({ memories: memories.length, instructions: !!(about || style) })
      );
      getSearchKey().then((key) => setSearchKey(!!key), () => {});
      loadAiPrivacy(db).then(setPrivacy);
      getSetting(db, 'offline_fallback').then((v) => setFallback(v === '1'));
      if (ON_ANDROID) {
        loadAutoBackup(db).then(
          (backup) => setLastBackup(!backup ? null : backup.error ? 'Needs attention' : backup.last ? `On, ${formatDate(backup.last)}` : 'On'),
          () => setLastBackup(null)
        );
      }
    }, [db])
  );

  const onPhone = active?.kind === 'device';
  const where = onPhone
    ? 'On this phone, works without internet'
    : `${active?.name}${fallback && phoneModel ? ', with an offline model as backup' : ''}`;
  const webSearch = searchKey && !privacy?.off.includes('web');
  const memories = aboutYou?.memories ?? 0;

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic">
      {active ? (
        <Hero>
          <View style={styles.heroText}>
            <Text style={[styles.small, { color: colors.onPrimaryMuted }]}>Nova is using</Text>
            <Text style={[Type.title, { color: colors.onPrimary }]} numberOfLines={2}>
              {active.model.replace(/\.gguf$/i, '') || 'No model chosen'}
            </Text>
            <Text style={[styles.small, { color: colors.onPrimaryMuted }]}>{where}</Text>
          </View>
          <View style={styles.heroButtons}>
            <Button title={active.model ? 'Change model' : 'Choose model'} variant="lime" small onPress={() => router.push('/models')} />
            <Button title="Providers" variant="onHero" small onPress={() => router.push('/providers')} />
          </View>
        </Hero>
      ) : (
        <Hero>
          <View style={styles.heroText}>
            <Text style={[Type.title, { color: colors.onPrimary }]}>Connect an AI service</Text>
            <Text style={[styles.small, { color: colors.onPrimaryMuted }]}>
              Use your own key for OpenAI, Anthropic, Gemini and others, or run a model on this phone.
            </Text>
          </View>
          <View style={styles.heroButtons}>
            <Button
              title="Add provider"
              variant="lime"
              small
              onPress={() => router.push({ pathname: '/provider/[id]', params: { id: 'new' } })}
            />
            <Button title="On this phone" variant="onHero" small onPress={() => router.push('/phone-models')} />
          </View>
        </Hero>
      )}

      <View style={styles.tiles}>
        <Tile
          icon="person"
          title="About you"
          state={memories ? `${memories} ${memories === 1 ? 'memory' : 'memories'}` : aboutYou?.instructions ? 'Instructions set' : 'Not set'}
          onPress={() => router.push('/about-you')}
        />
        <Tile icon="web" title="Web search" state={webSearch ? 'On' : 'Off'} on={webSearch} onPress={() => router.push('/web-search')} />
        <Tile
          icon="voice"
          title="Voice"
          state={VOICE_LANGUAGES.find((l) => l.code === language)?.label ?? language}
          onPress={() => router.push('/voice')}
        />
        {ON_ANDROID && (
          <Tile
            icon="mic"
            title="Wake word"
            state={wakeEnabled ? `On, “${wakePhrase}”` : 'Off'}
            on={wakeEnabled}
            onPress={() => router.push('/wake-word')}
          />
        )}
        <Tile
          icon="shield"
          title="AI privacy"
          state={privacy ? privacyState(privacy) : ''}
          on={!!privacy && (privacy.privateMode || privacy.hideNumbers || privacy.off.length > 0)}
          onPress={() => router.push('/ai-privacy')}
        />
        <Tile icon="backup" title="Backup" state={lastBackup ?? 'Not automatic'} on={!!lastBackup} onPress={() => router.push('/backup')} />
      </View>

      <Section>
        <Row
          first
          icon="reminder"
          title="Reminders and updates"
          value={`v${Constants.expoConfig?.version ?? ''}`}
          chevron
          onPress={() => router.push('/reminders-updates')}
        />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.md },
  heroText: { gap: 2 },
  small: { fontSize: 15, lineHeight: 21 },
  heroButtons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
});
