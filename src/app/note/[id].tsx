import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, StyleSheet, View } from 'react-native';

import { noteTitle } from '@/components/NoteCard';
import { Text, TextInput } from '@/components/Text';
import { Badge, Button, EmptyState, IconButton } from '@/components/ui';
import { createNote, deleteNote, getNote, updateNote, type Note } from '@/db/notesRepo';
import { confirm } from '@/lib/confirm';
import { goBack } from '@/lib/navigation';
import { useNotesStore } from '@/store/notesStore';
import { usePrivacyStore } from '@/store/privacyStore';
import { noWebOutline, PageWidth, Spacing, useColors } from '@/theme';

/** Saves this long after typing stops (spec §10.1). */
const AUTOSAVE_MS = 500;
/** The editor is the user's own view, so private notes are included. */
const ACCESS = { includePrivate: true };

/** Opens a note (id = "new" for a blank one) in the editor once it has loaded. */
export default function NoteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const db = useSQLiteContext();
  const colors = useColors();
  const [loaded, setLoaded] = useState<{ id: string; note: Note | null } | null>(null);

  useEffect(() => {
    if (id === 'new') return;
    let cancelled = false;
    getNote(db, Number(id), ACCESS).then((note) => !cancelled && setLoaded({ id, note }));
    return () => {
      cancelled = true;
    };
  }, [db, id]);

  if (id === 'new') return <NoteEditor key="new" initial={null} />;
  const current = loaded?.id === id ? loaded : null;
  if (!current?.note) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        {current ? (
          <Text style={{ color: colors.textSecondary }}>This note no longer exists.</Text>
        ) : (
          <ActivityIndicator color={colors.textSecondary} />
        )}
      </View>
    );
  }
  return <NoteEditor key={current.note.id} initial={current.note} />;
}

type Draft = Pick<Note, 'title' | 'body' | 'isPrivate'>;

function NoteEditor({ initial }: { initial: Note | null }) {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [draft, setDraft] = useState<Draft>({
    title: initial?.title ?? '',
    body: initial?.body ?? '',
    isPrivate: initial?.isPrivate ?? false,
  });
  const [status, setStatus] = useState<'saved' | 'saving' | 'failed' | null>(initial ? 'saved' : null);
  const unlocked = usePrivacyStore((s) => s.unlocked);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  // Saving works from refs, so the save that runs when leaving still sees the latest text.
  const noteId = useRef(initial?.id ?? null);
  const latest = useRef(draft);
  const dirty = useRef(false);
  const deleted = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());

  /** Writes the latest text. Saves run one after another, so a new note is only created once. */
  const save = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    queue.current = queue.current.then(async () => {
      if (!dirty.current || deleted.current) return;
      dirty.current = false;
      const next = latest.current;
      try {
        if (noteId.current === null) {
          // A new note that is still empty isn't worth keeping.
          if (!next.title.trim() && !next.body.trim()) return setStatus(null);
          noteId.current = (await createNote(db, next)).id;
        } else {
          await updateNote(db, noteId.current, next, ACCESS);
        }
        setStatus('saved');
        useNotesStore.getState().changed();
      } catch {
        dirty.current = true;
        setStatus('failed');
      }
    });
    return queue.current;
  }, [db]);

  // Save whatever is left when the editor closes.
  useEffect(() => () => void save(), [save]);

  const change = (changes: Partial<Draft>) => {
    latest.current = { ...latest.current, ...changes };
    dirty.current = true;
    setDraft(latest.current);
    setStatus('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, AUTOSAVE_MS);
  };

  /** Unlocks private notes. Cancelling does nothing; other failures are shown. */
  const tryUnlock = async (promptMessage?: string) => {
    setUnlockError(null);
    const result = await usePrivacyStore.getState().unlock(promptMessage);
    if (!result.unlocked && result.reason) setUnlockError(result.reason);
    return result.unlocked;
  };

  // Making a note private unlocks first (spec §10.1); otherwise it would lock itself away at once.
  const togglePrivate = async () => {
    const makePrivate = !latest.current.isPrivate;
    if (makePrivate && !(await tryUnlock('Unlock to make this note private'))) return;
    change({ isPrivate: makePrivate });
  };

  const remove = async () => {
    if (noteId.current !== null) {
      const title = noteTitle(latest.current);
      if (!(await confirm('Delete note?', `"${title}" will be deleted from this phone.`))) return;
      deleted.current = true;
      await queue.current;
      await deleteNote(db, noteId.current, ACCESS);
      useNotesStore.getState().changed();
    }
    goBack(router);
  };

  // Locked again while open (e.g. after Nova went to the background): hide the text until unlocked.
  if (draft.isPrivate && !unlocked) {
    return (
      <>
        <Stack.Screen options={{ headerRight: () => null }} />
        <View style={[styles.center, { backgroundColor: colors.background }]}>
          <EmptyState icon="lock" title="This note is private" message="Unlock with your fingerprint, face or screen lock to read it.">
            {unlockError && <Text style={[styles.lockedBody, { color: colors.danger }]}>{unlockError}</Text>}
            <Button title="Unlock" icon="lockOpen" onPress={() => tryUnlock()} />
          </EmptyState>
        </View>
      </>
    );
  }

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <View style={styles.headerActions}>
              <IconButton
                icon={draft.isPrivate ? 'lock' : 'lockOpen'}
                label={draft.isPrivate ? 'Make public' : 'Make private'}
                variant={draft.isPrivate ? 'filled' : 'tonal'}
                onPress={togglePrivate}
              />
              <IconButton icon="delete" label="Delete note" variant="tonal" onPress={remove} />
            </View>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={[styles.screen, { backgroundColor: colors.background }]}
        behavior={process.env.EXPO_OS === 'web' ? undefined : 'padding'}>
        <TextInput
          value={draft.title}
          onChangeText={(title) => change({ title })}
          placeholder="Title"
          placeholderTextColor={colors.textTertiary}
          autoFocus={!initial}
          style={[styles.title, noWebOutline, { color: colors.text }]}
          accessibilityLabel="Title"
        />
        <View style={styles.meta}>
          {draft.isPrivate && <Badge label="Private · Nova can't see this note" icon="lock" tone="accent" />}
          {initial?.createdBy === 'ai' && <Badge label="Written by Nova" icon="sparkles" />}
          {status && (
            <Text style={[styles.metaText, { color: status === 'failed' ? colors.danger : colors.textSecondary }]}>
              {status === 'saving' ? 'Saving…' : status === 'saved' ? '✓ Saved' : "Couldn't save"}
            </Text>
          )}
        </View>
        <TextInput
          value={draft.body}
          onChangeText={(body) => change({ body })}
          placeholder="Start writing…"
          placeholderTextColor={colors.textTertiary}
          multiline
          style={[styles.body, noWebOutline, { color: colors.text }]}
          accessibilityLabel="Note"
        />
      </KeyboardAvoidingView>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  lockedBody: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  headerActions: { flexDirection: 'row', gap: Spacing.sm, marginRight: process.env.EXPO_OS === 'web' ? Spacing.lg : 0 },
  title: { ...PageWidth, fontSize: 28, fontWeight: '700', letterSpacing: -0.6, paddingVertical: Spacing.sm },
  meta: { ...PageWidth, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: Spacing.sm, minHeight: 26, marginBottom: Spacing.sm },
  metaText: { fontSize: 14, fontWeight: '500' },
  body: { ...PageWidth, flex: 1, fontSize: 17, lineHeight: 26, textAlignVertical: 'top', paddingBottom: Spacing.xl },
});
