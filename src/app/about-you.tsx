import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { IconButton, Row, Section } from '@/components/ui';
import { deleteMemory, listMemories, type Memory } from '@/db/memoriesRepo';
import { getSetting } from '@/db/settingsRepo';
import { confirm } from '@/lib/confirm';
import { PageWidth, Spacing, useColors } from '@/theme';

/** What Nova knows about the user: their own instructions, and what it was asked to remember. */
export default function AboutYouScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [memories, setMemories] = useState<Memory[]>([]);
  // The start of the custom instructions, as a preview; empty when none are set.
  const [instructions, setInstructions] = useState('');

  useFocusEffect(
    useCallback(() => {
      listMemories(db).then(setMemories);
      Promise.all([getSetting(db, 'about_user'), getSetting(db, 'reply_style')]).then((texts) =>
        setInstructions(texts.filter(Boolean).join(' · ').replace(/\s+/g, ' '))
      );
    }, [db])
  );

  const removeMemory = async (memory: Memory) => {
    if (!(await confirm('Forget this?', `Nova will forget: “${memory.text}”`, 'Forget'))) return;
    await deleteMemory(db, memory.id);
    setMemories((list) => list.filter((m) => m.id !== memory.id));
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Section footer="Tell Nova about yourself and how you like replies. It reads this with every message.">
        <Row
          first
          icon="edit"
          title="Custom instructions"
          subtitle={instructions || 'Not set'}
          chevron
          onPress={() => router.push('/instructions')}
        />
      </Section>

      <Section
        title="Memories"
        footer="Facts Nova saved when you asked it to remember something. They are sent with every message, so Nova knows them in any chat.">
        {memories.length === 0 ? (
          <Row first icon="memory" title="Nothing remembered yet" subtitle='Try "Remember that I prefer short replies".' />
        ) : (
          memories.map((memory, i) => (
            <Row
              key={memory.id}
              first={i === 0}
              title={memory.text}
              wrap
              right={<IconButton icon="delete" label={`Forget ${memory.text}`} color={colors.textSecondary} onPress={() => removeMemory(memory)} />}
            />
          ))
        )}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
});
