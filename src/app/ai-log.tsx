import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { clearAiLog, listAiLog, type AiLogEntry } from '@/ai/privacy';
import { Row, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { formatDate } from '@/lib/format';
import { PageWidth, Spacing, useColors } from '@/theme';

export default function AiLogScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const [entries, setEntries] = useState<AiLogEntry[]>([]);

  useFocusEffect(
    useCallback(() => {
      listAiLog(db).then(setEntries);
    }, [db])
  );

  const clear = async () => {
    if (!(await confirm('Clear the log?', 'The list of what was sent is deleted. Nothing already sent can be taken back.', 'Clear'))) return;
    await clearAiLog(db);
    setEntries([]);
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Section footer="The latest 200 requests: where each went, the model, and what it carried. Kept only on this phone.">
        {entries.length === 0 ? (
          <Row first title="Nothing has been sent yet" />
        ) : (
          entries.map((entry, i) => (
            <Row
              key={entry.id}
              first={i === 0}
              title={`${entry.host} · ${entry.model}`}
              subtitle={`${formatDate(entry.sentAt)} · ${entry.detail} · ${entry.chars.toLocaleString()} characters`}
            />
          ))
        )}
      </Section>
      {entries.length > 0 && (
        <Section>
          <Row first icon="delete" title="Clear log" destructive onPress={clear} />
        </Section>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, gap: Spacing.xl },
});
