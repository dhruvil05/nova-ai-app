import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { Row, Section, Segmented } from '@/components/ui';
import { useVoiceStore, VOICE_LANGUAGES } from '@/store/voiceStore';
import { PageWidth, Spacing, Type, useColors } from '@/theme';

const SPEEDS = [
  { value: 0.8, label: 'Slower' },
  { value: 1, label: 'Normal' },
  { value: 1.25, label: 'Faster' },
];

/** The language Nova listens for and speaks, and how it sounds. */
export default function VoiceScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const language = useVoiceStore((s) => s.language);
  const rate = useVoiceStore((s) => s.rate);
  const voiceChosen = useVoiceStore((s) => !!s.voiceId);

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Section
        title="Language"
        footer="What Nova listens for when you talk to it or type by voice, and speaks its replies in. Nova replies in the language you use.">
        {VOICE_LANGUAGES.map((option, i) => (
          <Row
            key={option.code}
            first={i === 0}
            title={option.label}
            selected={option.code === language}
            onPress={() => useVoiceStore.getState().setLanguage(db, option.code)}
          />
        ))}
      </Section>

      <Section title="Spoken replies" footer="How Nova sounds when it talks to you or reads a reply aloud.">
        <Row first title="Nova’s voice" value={voiceChosen ? 'Chosen' : 'Phone default'} chevron onPress={() => router.push('/voices')} />
        <View style={[styles.speed, { borderTopColor: colors.border }]}>
          <Text style={[Type.headline, styles.speedTitle, { color: colors.text }]}>Speed</Text>
          <Segmented
            options={SPEEDS}
            value={SPEEDS.find((s) => Math.abs(s.value - rate) < 0.01)?.value ?? null}
            onChange={(value) => useVoiceStore.getState().setRate(db, value)}
          />
        </View>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
  speed: { borderTopWidth: 1, marginLeft: Spacing.lg, paddingRight: Spacing.lg, paddingVertical: Spacing.lg, gap: Spacing.md },
  speedTitle: { fontSize: 16 },
});
