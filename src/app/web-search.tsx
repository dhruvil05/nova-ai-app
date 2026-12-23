import { useEffect, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { Button, Field, Row, Section } from '@/components/ui';
import { getSearchKey, setSearchKey } from '@/lib/secrets';
import { PageWidth, Spacing, useColors } from '@/theme';

const KEY_URL = 'https://app.tavily.com';

export default function WebSearchScreen() {
  const colors = useColors();
  const [hasKey, setHasKey] = useState(false);
  const [editing, setEditing] = useState(false);
  const [key, setKey] = useState('');

  useEffect(() => {
    getSearchKey().then((saved) => setHasKey(!!saved), () => {});
  }, []);

  const save = async (value: string) => {
    await setSearchKey(value.trim());
    setHasKey(!!value.trim());
    setKey('');
    setEditing(false);
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled">
      <Section
        title="Tavily key"
        footer="Web search uses Tavily, free for 1,000 searches a month without a card. Create an account, copy your API key and paste it here. It's kept in this phone's secure storage.">
        {hasKey && !editing ? (
          <>
            <Row first icon="check" title="Web search is on" subtitle="Nova searches when a question needs current information." />
            <Row title="Replace key" chevron onPress={() => setEditing(true)} />
            <Row title="Remove key" destructive onPress={() => void save('')} />
          </>
        ) : (
          <View style={styles.box}>
            <Field label="API key" value={key} onChangeText={setKey} placeholder="tvly-…" secureTextEntry autoCapitalize="none" autoCorrect={false} />
            <Button title="Save" onPress={() => void save(key)} disabled={!key.trim()} />
            <Button title="Open Tavily" variant="secondary" onPress={() => void Linking.openURL(KEY_URL)} />
          </View>
        )}
      </Section>
      <Section title="What is sent">
        <Text style={[styles.sent, { color: colors.textSecondary }]}>
          Only the search words go to Tavily, not your chat, notes or files. Nova&apos;s AI writes them, and they show in the chat and in Settings → AI privacy → Sent to AI. With a model on this phone, searching still uses the internet. To keep the key but stop searching, turn off Web search in AI privacy.
        </Text>
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, gap: Spacing.xl },
  sent: { fontSize: 15, lineHeight: 21, padding: Spacing.lg },
  box: { padding: Spacing.lg, gap: Spacing.md },
});
