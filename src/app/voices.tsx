import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { Row, Section } from '@/components/ui';
import { speak, stopSpeaking, voicesFor, type VoiceOption } from '@/services/speech';
import { useVoiceStore, VOICE_LANGUAGES } from '@/store/voiceStore';
import { PageWidth, Spacing, useColors } from '@/theme';

/** What a voice says when chosen, so you can hear it. */
const SAMPLE: Record<string, string> = {
  'en-IN': "Hi, I'm Nova. This is how I'll sound when I read my replies.",
  'hi-IN': 'नमस्ते, मैं नोवा हूँ। मैं अपने जवाब इस आवाज़ में पढ़ूँगी।',
  'gu-IN': 'નમસ્તે, હું નોવા છું. હું મારા જવાબ આ અવાજમાં વાંચીશ.',
};

/** Android voice names like "en-in-x-ene-network" mean little, so voices are numbered with what's useful to know. */
function describe(voice: VoiceOption) {
  const notes = [voice.enhanced && 'Higher quality', /network/i.test(voice.id) && 'Needs internet'].filter(Boolean);
  return notes.join(' · ');
}

/** The phone's text-to-speech voices for the voice language; tap one to choose it and hear it. */
export default function VoicesScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const language = useVoiceStore((s) => s.language);
  const voiceId = useVoiceStore((s) => s.voiceId);
  const rate = useVoiceStore((s) => s.rate);
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const languageLabel = VOICE_LANGUAGES.find((l) => l.code === language)?.label ?? language;

  useEffect(() => {
    let cancelled = false;
    voicesFor(language)
      .then((list) => !cancelled && setVoices(list))
      .catch(() => !cancelled && setVoices([]));
    return () => {
      cancelled = true;
      void stopSpeaking();
    };
  }, [language]);

  const choose = async (id: string | undefined) => {
    setError(null);
    await useVoiceStore.getState().setVoice(db, id);
    await stopSpeaking();
    speak(SAMPLE[language] ?? SAMPLE['en-IN'], { language, rate, voice: id }).catch((e) =>
      setError(e instanceof Error ? e.message : String(e))
    );
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Section
        title={`${languageLabel} voices`}
        footer="Tap a voice to choose it and hear a sample. These are the phone's own voices; more can be installed in the phone's text-to-speech settings.">
        <Row first title="Phone default" subtitle="Whatever the phone uses for this language" selected={!voiceId} onPress={() => choose(undefined)} />
        {voices?.map((voice, i) => (
          <Row
            key={voice.id}
            title={`Voice ${i + 1}`}
            subtitle={[describe(voice), voice.name].filter(Boolean).join(' · ')}
            selected={voice.id === voiceId}
            onPress={() => choose(voice.id)}
          />
        ))}
      </Section>
      {voices === null && <ActivityIndicator color={colors.textSecondary} />}
      {voices?.length === 0 && (
        <View style={styles.note}>
          <Text style={[styles.noteText, { color: colors.textSecondary }]}>
            This phone has no {languageLabel} voices of its own, so the default is used. To add one: phone Settings → Text-to-speech output → Speech Services by Google → Install voice data.
          </Text>
        </View>
      )}
      {error && <Text style={[styles.noteText, { color: colors.danger }]}>{error}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, gap: Spacing.lg },
  note: { paddingHorizontal: Spacing.xs },
  noteText: { fontSize: 15, lineHeight: 21 },
});
