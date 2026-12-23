import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AREAS, DEFAULT_PRIVACY, loadAiPrivacy, saveAiPrivacy, type AiPrivacy, type Area } from '@/ai/privacy';
import { Text } from '@/components/Text';
import { Hero, Row, Section, Toggle } from '@/components/ui';
import { PageWidth, Spacing, Type, useColors } from '@/theme';

export default function AiPrivacyScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [privacy, setPrivacy] = useState<AiPrivacy>(DEFAULT_PRIVACY);

  useFocusEffect(
    useCallback(() => {
      loadAiPrivacy(db).then(setPrivacy);
    }, [db])
  );

  const change = (next: Partial<AiPrivacy>) => {
    const updated = { ...privacy, ...next };
    setPrivacy(updated);
    void saveAiPrivacy(db, updated);
  };
  const toggleArea = (area: Area, on: boolean) =>
    change({ off: on ? privacy.off.filter((a) => a !== area) : [...privacy.off, area] });

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Hero style={styles.hero}>
        <View style={styles.heroRow}>
          <Text style={[Type.title, styles.heroTitle, { color: colors.onPrimary }]}>Private mode</Text>
          <Toggle onHero value={privacy.privateMode} onValueChange={(on) => change({ privateMode: on })} accessibilityLabel="Private mode" />
        </View>
        <Text style={[styles.heroText, { color: colors.onPrimaryMuted }]}>
          Nova&apos;s AI gets nothing about you: no memories, custom instructions, notes, files, past chats or reminders. Music, new notes, reminders
          and general questions still work.
        </Text>
      </Hero>

      <Section title="What Nova's AI can use" footer="Turned off, the AI can't see or change that part of Nova, and says so if you ask.">
        {(Object.keys(AREAS) as Area[]).map((area, i) => (
          <Row
            key={area}
            first={i === 0}
            title={AREAS[area]}
            right={
              <Toggle
                value={!privacy.off.includes(area)}
                onValueChange={(on) => toggleArea(area, on)}
                accessibilityLabel={`Let the AI use ${AREAS[area]}`}
              />
            }
          />
        ))}
      </Section>

      <Section
        title="Before anything is sent"
        footer="Hiding numbers masks account, card and Aadhaar numbers (9 digits or more) to their last 4 digits, and hides PAN numbers, in everything Nova sends except what you type yourself. Asking first shows a prompt before your notes, files, chats or reminders go to the AI.">
        <Row
          first
          title="Hide sensitive numbers"
          right={<Toggle value={privacy.hideNumbers} onValueChange={(on) => change({ hideNumbers: on })} accessibilityLabel="Hide sensitive numbers" />}
        />
        <Row
          title="Ask before sending my things"
          right={
            <Toggle
              value={privacy.askBeforeSending}
              onValueChange={(on) => change({ askBeforeSending: on })}
              accessibilityLabel="Ask before sending my things"
            />
          }
        />
      </Section>

      <Section title="Log" footer="Every request Nova sent to an AI provider: when, where, and what it carried.">
        <Row first icon="history" title="Sent to AI" chevron onPress={() => router.push('/ai-log')} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
  hero: { gap: Spacing.sm },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  heroTitle: { flex: 1 },
  heroText: { fontSize: 15, lineHeight: 21 },
});
