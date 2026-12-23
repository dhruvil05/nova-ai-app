import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Note } from '@/db/notesRepo';
import { formatDate } from '@/lib/format';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

/** The title to show: the note's own, or else its first line. */
export function noteTitle(note: Pick<Note, 'title' | 'body'>) {
  return note.title.trim() || note.body.trim().split('\n')[0] || 'Untitled';
}

/** A note in the grid: title, the start of the text and the date. Notes Nova wrote are tinted; private ones have a lock. */
export const NoteCard = memo(function NoteCard({ note, onPress }: { note: Note; onPress: () => void }) {
  const colors = useColors();
  const title = noteTitle(note);
  const byNova = note.createdBy === 'ai';
  // Without a title the first line is already the heading, so the preview starts after it.
  const preview = (note.title.trim() ? note.body : note.body.trim().split('\n').slice(1).join('\n')).replace(/\s+/g, ' ').trim();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}${note.isPrivate ? ', private' : ''}${note.createdBy === 'ai' ? ', written by Nova' : ''}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: byNova ? colors.accentSoft : pressed ? colors.surfaceStrong : colors.surface },
        pressed && { opacity: 0.8 },
      ]}>
      <Text style={[styles.title, { color: colors.text }]} numberOfLines={2}>
        {title}
      </Text>
      {!!preview && (
        <Text style={[styles.preview, { color: colors.textSecondary }]} numberOfLines={5}>
          {preview}
        </Text>
      )}
      <View style={styles.footer}>
        {byNova && <Icon name="sparkles" size={15} color={colors.accent} />}
        {note.isPrivate && <Icon name="lock" size={15} color={colors.accent} />}
        <Text style={[styles.date, { color: colors.textSecondary }]} numberOfLines={1}>
          {byNova ? `Nova, ${formatDate(note.updatedAt)}` : formatDate(note.updatedAt)}
        </Text>
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flex: 1, borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm },
  title: { fontSize: 17, lineHeight: 22, fontWeight: '700', letterSpacing: -0.1 },
  preview: { fontSize: 15, lineHeight: 21 },
  // Dates line up along the bottom of a row of cards.
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 'auto' },
  date: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
});
