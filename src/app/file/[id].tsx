import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fileDetails, KIND_ICON } from '@/components/FileRow';
import { Icon } from '@/components/Icon';
import { Button, Field } from '@/components/ui';
import { getFile, type FileRecord } from '@/db/filesRepo';
import { confirm } from '@/lib/confirm';
import { deleteFile, openFile, renameFile, shareFile } from '@/services/files';
import { useFilesStore } from '@/store/filesStore';
import { Radius, Spacing, useColors } from '@/theme';

/** Very long text is cut on screen, like the AI's read_file, so a big PDF doesn't stall the screen. */
const SHOWN_CHARS = 20_000;

export default function FileScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const fileId = Number(id);
  const [file, setFile] = useState<FileRecord | null | undefined>(undefined);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const load = () =>
        getFile(db, fileId).then((record) => {
          if (!cancelled) setFile(record);
        });
      load();
      // The text may still be being read; show it as soon as it's ready.
      const unsubscribe = useFilesStore.subscribe(load);
      return () => {
        cancelled = true;
        unsubscribe();
      };
    }, [db, fileId])
  );

  const run = async (action: () => Promise<void>) => {
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    }
  };

  if (file === undefined) return <View style={[styles.screen, { backgroundColor: colors.background }]} />;
  if (file === null) {
    return (
      <View style={[styles.screen, styles.center, { backgroundColor: colors.background }]}>
        <Stack.Screen options={{ title: '' }} />
        <Text style={{ color: colors.textSecondary }}>This file no longer exists.</Text>
      </View>
    );
  }

  const remove = () =>
    run(async () => {
      if (!(await confirm('Delete file?', `"${file.name}" will be deleted from Nova.`, 'Delete'))) return;
      await deleteFile(db, file.id);
      if (router.canGoBack()) router.back();
      else router.replace('/files');
    });

  const saveName = () =>
    run(async () => {
      await renameFile(db, file.id, renaming ?? '');
      setRenaming(null);
    });

  const text = file.text ?? '';
  const cut = text.length > SHOWN_CHARS;

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: file.name }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.top}>
          <View style={[styles.icon, { backgroundColor: colors.surface }]}>
            <Icon name={KIND_ICON[file.kind]} size={28} color={file.kind === 'pdf' ? colors.danger : colors.accent} />
          </View>
          <View style={styles.topText}>
            <Text style={[styles.name, { color: colors.text }]} selectable>
              {file.name}
            </Text>
            <Text style={[styles.details, { color: colors.textSecondary }]}>
              {fileDetails(file)}
              {file.createdBy === 'ai' ? ' · Written by Nova' : ''}
            </Text>
          </View>
        </View>

        {renaming !== null ? (
          <View style={styles.rename}>
            <Field label="Name" value={renaming} onChangeText={setRenaming} autoFocus returnKeyType="done" onSubmitEditing={saveName} />
            <View style={styles.actions}>
              <View style={styles.action}>
                <Button title="Save" onPress={saveName} />
              </View>
              <View style={styles.action}>
                <Button title="Cancel" variant="secondary" onPress={() => setRenaming(null)} />
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.actions}>
            {file.kind !== 'txt' && (
              <View style={styles.action}>
                <Button title="Open" icon="openExternal" onPress={() => run(() => openFile(file))} />
              </View>
            )}
            <View style={styles.action}>
              <Button title="Share" icon="share" variant="secondary" onPress={() => run(() => shareFile(file))} />
            </View>
            <View style={styles.action}>
              <Button title="Rename" icon="edit" variant="secondary" onPress={() => setRenaming(file.name)} />
            </View>
            <View style={styles.action}>
              <Button title="Delete" icon="delete" variant="danger" onPress={remove} />
            </View>
          </View>
        )}
        {message && <Text style={[styles.message, { color: colors.danger }]}>{message}</Text>}

        <Text style={[styles.section, { color: colors.text }]}>{file.kind === 'txt' ? 'Text' : 'Text Nova can read'}</Text>
        {file.status === 'pending' ? (
          <View style={styles.pending}>
            <ActivityIndicator color={colors.textSecondary} />
            <Text style={{ color: colors.textSecondary }}>Reading text…</Text>
          </View>
        ) : file.status === 'failed' ? (
          <View style={[styles.box, { backgroundColor: colors.surface }]}>
            <Text style={[styles.boxText, { color: colors.textSecondary }]}>{file.error ?? 'Nova couldn’t read the text of this file.'}</Text>
          </View>
        ) : (
          <View style={[styles.box, { backgroundColor: colors.surface }]}>
            {cut && (
              <Text style={[styles.note, { color: colors.textSecondary }]}>
                Showing the first {SHOWN_CHARS.toLocaleString()} of {text.length.toLocaleString()} characters.
              </Text>
            )}
            <Text style={[styles.boxText, { color: colors.text }]} selectable>
              {cut ? text.slice(0, SHOWN_CHARS) : text || '(empty)'}
            </Text>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  top: { flexDirection: 'row', gap: Spacing.md, alignItems: 'center' },
  icon: { width: 56, height: 56, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  topText: { flex: 1, gap: 4 },
  name: { fontSize: 18, fontWeight: '700' },
  details: { fontSize: 13 },
  rename: { gap: Spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  action: { flexGrow: 1, minWidth: 140 },
  message: { fontSize: 14, lineHeight: 20 },
  section: { fontSize: 17, fontWeight: '700' },
  pending: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  box: { borderRadius: Radius.md, padding: Spacing.lg, gap: Spacing.sm },
  note: { fontSize: 13, fontStyle: 'italic' },
  boxText: { fontSize: 15, lineHeight: 22 },
});
