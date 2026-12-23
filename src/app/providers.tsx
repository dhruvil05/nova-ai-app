import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { ScrollView, StyleSheet } from 'react-native';

import { presetById } from '@/ai/presets';
import { Button, Row, Section } from '@/components/ui';
import { useProviderStore } from '@/store/providerStore';
import { PageWidth, Spacing, useColors } from '@/theme';

/** The AI services Nova can use: tap one to chat with it, edit it, or add another. */
export default function ProvidersScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const providers = useProviderStore((s) => s.providers);
  const activeId = useProviderStore((s) => s.activeId);
  const setActive = useProviderStore((s) => s.setActive);
  const edit = (id: string) => router.push({ pathname: '/provider/[id]', params: { id } });

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Section footer="Tap a provider to chat with it. API keys stay in this phone's secure storage and are only sent to the provider they belong to.">
        {providers.map((p, i) => (
          <Row
            key={p.id}
            first={i === 0}
            title={p.name}
            subtitle={`${presetById(p.presetId).label} · ${p.model || 'No model chosen'}`}
            selected={p.id === activeId}
            onPress={() => setActive(db, p.id)}
            right={<Button title="Edit" variant="secondary" small accessibilityLabel={`Edit ${p.name}`} onPress={() => edit(String(p.id))} />}
          />
        ))}
        <Row first={providers.length === 0} icon="add" title="Add provider" chevron onPress={() => edit('new')} />
      </Section>

      <Section title="Offline" footer="Run a model on the phone itself: works without internet and nothing is sent anywhere.">
        <Row first icon="phone" title="Models on this phone" chevron onPress={() => router.push('/phone-models')} />
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
});
