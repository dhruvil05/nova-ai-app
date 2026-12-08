import { useSQLiteContext } from 'expo-sqlite';
import { StyleSheet, Text, View } from 'react-native';

import { confirm } from '@/lib/confirm';
import { useVoiceStore } from '@/store/voiceStore';
import { STRICTNESS, useVoiceIdStore } from '@/store/voiceIdStore';
import { GradientFill, Spacing, useColors } from '@/theme';

import { Button, Chip, Row, Section } from './ui';

/** Read aloud while Nova learns the voice. Any speech works; this just gives something to say. */
const PASSAGE =
  'Nova, this is my voice. I use you for my notes, my music and my files. When my phone is locked and I ask you something, listen to how I speak and answer only me. Today is a good day to keep my things private.';

const percent = (score: number) => `${Math.round(score * 100)}%`;

/** Voice ID setup on the Wake word screen: learn the owner's voice, test it, choose how strict. */
export function VoiceIdSection({ hasKey }: { hasKey: boolean }) {
  const db = useSQLiteContext();
  const colors = useColors();
  const { available, hasProfile, enrolling, progress, threshold, testing, lastScore, error } = useVoiceIdStore();
  const store = useVoiceIdStore.getState();
  const footer =
    'Your voice profile stays on this phone and is never backed up, and each request is deleted once checked. A recording of your voice could fool Voice ID, so changing or deleting things still needs your fingerprint.';

  if (available === null) return null;
  if (!available) {
    return (
      <Section title="Voice ID">
        <Row
          first
          icon="voice"
          title="Not available on this phone"
          subtitle="Voice ID needs Android 13 or later. While the phone is locked, Nova asks for your fingerprint for private requests instead."
        />
      </Section>
    );
  }

  const remove = async () => {
    if (await confirm('Remove Voice ID?', 'Nova will forget your voice. While the phone is locked, private requests will need your fingerprint.', 'Remove')) {
      store.remove();
    }
  };

  const testResult =
    lastScore === undefined
      ? null
      : lastScore === null
        ? 'Not enough speech to tell. Try a longer sentence.'
        : lastScore >= threshold
          ? `${percent(lastScore)} match: recognised as you.`
          : `${percent(lastScore)} match: not recognised at this strictness.`;

  return (
    <>
      <Section
        title="Voice ID"
        footer={`When the phone is locked and Nova recognises your voice, it can read your notes, files and chats without your fingerprint for 2 minutes. ${footer}`}>
        {enrolling ? (
          <View style={styles.box}>
            <Text style={[styles.text, { color: colors.textSecondary }]}>
              Somewhere quiet, read this aloud at your normal pace. Keep talking about anything until it reaches 100%.
            </Text>
            <Text style={[styles.passage, { color: colors.text }]}>“{PASSAGE}”</Text>
            <View style={[styles.track, { backgroundColor: colors.surfaceStrong }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(progress) }}>
              <View style={[styles.fill, { ...GradientFill, width: `${Math.min(100, progress)}%` }]} />
            </View>
            <Text style={[styles.text, { color: colors.textSecondary }]}>Learning your voice… {Math.round(progress)}%</Text>
            <Button title="Stop" variant="secondary" onPress={store.stopEnrollment} />
          </View>
        ) : !hasProfile ? (
          <Row
            first
            icon="voice"
            title="Set up Voice ID"
            subtitle={hasKey ? 'About 20 seconds of speaking' : 'Add your Picovoice AccessKey below first'}
            chevron={hasKey}
            onPress={hasKey ? () => void store.startEnrollment() : undefined}
          />
        ) : (
          <>
            <Row first icon="check" title="Voice ID is on" subtitle="Nova knows your voice" />
            <Row
              title={testing ? 'Listening… say a sentence' : 'Test my voice'}
              subtitle={testResult ?? 'Say a sentence and see how well it matches'}
              chevron={!testing}
              onPress={testing ? undefined : () => void store.test(useVoiceStore.getState().language)}
            />
            <Row title="Record my voice again" chevron onPress={() => void store.startEnrollment()} />
            <Row title="Remove Voice ID" destructive onPress={() => void remove()} />
          </>
        )}
      </Section>
      {error && <Text style={[styles.text, { color: colors.danger }]}>{error}</Text>}

      {hasProfile && !enrolling && (
        <Section title="Voice ID strictness" footer={STRICTNESS.find((s) => Math.abs(s.value - threshold) < 0.01)?.hint}>
          <View style={styles.chips}>
            {STRICTNESS.map((level) => (
              <Chip
                key={level.value}
                label={level.label}
                selected={Math.abs(level.value - threshold) < 0.01}
                onPress={() => void store.setThreshold(db, level.value)}
              />
            ))}
          </View>
        </Section>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: { padding: Spacing.md, gap: Spacing.md },
  text: { fontSize: 15, lineHeight: 21 },
  passage: { fontSize: 17, lineHeight: 25 },
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: '100%' },
  chips: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md },
});
