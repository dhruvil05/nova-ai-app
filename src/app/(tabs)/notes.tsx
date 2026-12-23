import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { NoteCard } from '@/components/NoteCard';
import { Text } from '@/components/Text';
import { Button, EmptyState, Hero, IconButton, SearchField, Segmented, TabHeader } from '@/components/ui';
import { countPrivateNotes, listNotes, searchNotes, type Note, type NoteFilter } from '@/db/notesRepo';
import { useTabBarSpace } from '@/hooks/useTabBarSpace';
import { useNotesStore } from '@/store/notesStore';
import { usePrivacyStore } from '@/store/privacyStore';
import { Spacing, useColors } from '@/theme';

const FILTERS: { value: NoteFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'public', label: 'Public' },
  { value: 'private', label: 'Private' },
];

/** A cell of the grid. 'space' fills the last row, so its cards keep their width. */
type Cell = { key: string; note?: Note; locked?: boolean };

/** Waits for a pause in typing before searching. */
const SEARCH_DELAY_MS = 200;

export default function NotesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const tabBarSpace = useTabBarSpace();
  const { width, fontScale } = useWindowDimensions();
  // Two cards side by side on a phone, more on a tablet, one with very large text.
  const columns = fontScale > 1.4 && width < 700 ? 1 : width >= 1000 ? 4 : width >= 700 ? 3 : 2;
  const unlocked = usePrivacyStore((s) => s.unlocked);
  const { unlock, lock } = usePrivacyStore.getState();
  const [query, setQuery] = useState('');
  const [chosenFilter, setFilter] = useState<NoteFilter>('all');
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [privateCount, setPrivateCount] = useState(0);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  // Locking again (e.g. after Nova went to the background) leaves the Private filter.
  const filter = chosenFilter === 'private' && !unlocked ? 'all' : chosenFilter;

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      // Private notes show only while unlocked; locked, they're left out of the list and search.
      const access = { includePrivate: unlocked };
      const load = (delay: number) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(async () => {
          const [list, count] = await Promise.all([
            query.trim() ? searchNotes(db, query, access, { filter }) : listNotes(db, access, { filter }),
            countPrivateNotes(db),
          ]);
          if (cancelled) return;
          setNotes(list);
          setPrivateCount(count);
        }, delay);
      };
      load(query.trim() ? SEARCH_DELAY_MS : 0);
      // An editor's last save can land just after this screen regains focus, so reload when it does.
      const unsubscribe = useNotesStore.subscribe(() => load(0));
      return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
        unsubscribe();
      };
    }, [db, query, filter, unlocked])
  );

  /** Unlocks, then runs `then`. Cancelling does nothing; other failures are shown. */
  const unlockThen = async (then?: () => void) => {
    setUnlockError(null);
    const result = await unlock();
    if (result.unlocked) then?.();
    else if (result.reason) setUnlockError(result.reason);
  };

  const chooseFilter = (next: NoteFilter) => {
    if (next === 'private' && !unlocked) unlockThen(() => setFilter('private'));
    else setFilter(next);
  };

  const openNote = (id: number | 'new') => router.push({ pathname: '/note/[id]', params: { id: String(id) } });
  const hidden = !unlocked && privateCount > 0;
  // The list reloads only when it next has focus, so a lock while it's covered must not leave private notes showing.
  const visibleNotes = unlocked ? notes : (notes?.filter((note) => !note.isPrivate) ?? null);
  const cells: Cell[] = [
    ...(hidden ? [{ key: 'locked', locked: true }] : []),
    ...(visibleNotes ?? []).map((note) => ({ key: String(note.id), note })),
  ];
  while (cells.length % columns) cells.push({ key: `space-${cells.length}` });

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <TabHeader title="Notes">
        {unlocked && privateCount > 0 && <IconButton icon="lock" label="Lock private notes" variant="tonal" onPress={lock} />}
        <IconButton icon="add" label="New note" variant="filled" onPress={() => openNote('new')} />
      </TabHeader>
      <FlatList
        // The number of columns can't change on a list that's already showing.
        key={columns}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? styles.row : undefined}
        data={cells}
        keyExtractor={(cell) => cell.key}
        contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace + Spacing.lg }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={styles.controls}>
            <SearchField label="Search notes" value={query} onChangeText={setQuery} placeholder="Search titles and notes" />
            <Segmented options={FILTERS} value={filter} onChange={chooseFilter} />
            {unlockError && <Text style={[styles.error, { color: colors.danger }]}>{unlockError}</Text>}
          </View>
        }
        ListEmptyComponent={
          visibleNotes && !hidden ? (
            query.trim() || filter !== 'all' ? (
              <Text style={[styles.empty, { color: colors.textSecondary }]}>
                {query.trim() ? 'No notes match.' : filter === 'private' ? 'No private notes.' : 'No public notes.'}
              </Text>
            ) : (
              <EmptyState icon="notes" title="No notes yet" message="Write ideas, lists and reminders. Nova can read, search and write notes for you too.">
                <Button title="Write a note" icon="add" onPress={() => openNote('new')} />
              </EmptyState>
            )
          ) : undefined
        }
        renderItem={({ item }) =>
          item.note ? (
            <NoteCard note={item.note} onPress={() => openNote(item.note!.id)} />
          ) : item.locked ? (
            <Hero style={styles.locked}>
              <Icon name="lock" size={24} color={colors.onPrimary} />
              <Text style={[styles.lockedText, { color: colors.onPrimary }]}>
                {privateCount} private {privateCount === 1 ? 'note' : 'notes'}
              </Text>
              <Button title="Unlock" variant="lime" small onPress={() => unlockThen()} />
            </Hero>
          ) : (
            <View style={styles.space} />
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { width: '100%', maxWidth: 1100, alignSelf: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.md },
  row: { gap: Spacing.md },
  // The same padding as a card, or it would end up narrower than one.
  space: { flex: 1, paddingHorizontal: Spacing.lg },
  controls: { gap: Spacing.md, marginBottom: Spacing.xs },
  locked: { flex: 1, borderRadius: 22, padding: Spacing.lg, gap: 10 },
  lockedText: { fontSize: 16, lineHeight: 21, fontWeight: '600', marginBottom: 'auto' },
  error: { fontSize: 14, lineHeight: 20 },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 16, lineHeight: 23 },
});
