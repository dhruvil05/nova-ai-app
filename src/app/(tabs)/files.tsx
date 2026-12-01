import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FileRow } from '@/components/FileRow';
import { Icon } from '@/components/Icon';
import { Button, Chip, Field, IconButton } from '@/components/ui';
import { listFiles, type FileAuthor, type FileSummary } from '@/db/filesRepo';
import { importFiles } from '@/services/files';
import { useFilesStore } from '@/store/filesStore';
import { Spacing, useColors } from '@/theme';

type Filter = 'all' | FileAuthor;

const FILTERS: { filter: Filter; label: string }[] = [
  { filter: 'all', label: 'All' },
  { filter: 'user', label: 'Imported' },
  { filter: 'ai', label: 'From Nova' },
];

/** Waits for a pause in typing before searching. */
const SEARCH_DELAY_MS = 200;

export default function FilesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [files, setFiles] = useState<FileSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [importing, setImporting] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const load = (delay: number) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(async () => {
          const [list, all] = await Promise.all([
            listFiles(db, { query, createdBy: filter === 'all' ? undefined : filter }),
            listFiles(db, { limit: 1 }),
          ]);
          if (cancelled) return;
          setFiles(list);
          setTotal(all.length);
        }, delay);
      };
      load(query.trim() ? SEARCH_DELAY_MS : 0);
      // Text is read in the background after an import, so reload as each file finishes.
      const unsubscribe = useFilesStore.subscribe(() => load(0));
      return () => {
        cancelled = true;
        if (timer) clearTimeout(timer);
        unsubscribe();
      };
    }, [db, query, filter])
  );

  const importNew = async () => {
    setImporting(true);
    setMessage(null);
    try {
      const added = await importFiles(db);
      if (added.length) setMessage({ text: `Imported ${added.length} ${added.length === 1 ? 'file' : 'files'}.` });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setImporting(false);
    }
  };

  const open = (id: number) => router.push({ pathname: '/file/[id]', params: { id: String(id) } });
  const empty = files !== null && total === 0;

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Files</Text>
        <IconButton icon="download" label="Import files" onPress={importNew} />
      </View>
      <FlatList
        data={empty ? [] : (files ?? [])}
        keyExtractor={(file) => String(file.id)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={styles.controls}>
            {files !== null && !empty && (
              <>
                <Field
                  label="Search files"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="A name or words inside"
                  returnKeyType="search"
                  right={query ? <IconButton icon="close" label="Clear search" color={colors.textSecondary} onPress={() => setQuery('')} /> : undefined}
                />
                <View style={styles.chips}>
                  {FILTERS.map((f) => (
                    <Chip key={f.filter} label={f.label} selected={f.filter === filter} onPress={() => setFilter(f.filter)} />
                  ))}
                </View>
              </>
            )}
            {importing && <Text style={[styles.status, { color: colors.textSecondary }]}>Importing…</Text>}
            {message && !importing && (
              <Text style={[styles.status, { color: message.error ? colors.danger : colors.textSecondary }]}>{message.text}</Text>
            )}
          </View>
        }
        ListEmptyComponent={
          empty ? (
            <View style={styles.emptyBox}>
              <Icon name="folder" size={40} color={colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No files yet</Text>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                Import PDF, Word and text files. Nova reads their text, so you can ask the AI about them.
              </Text>
              <Button title="Import files" icon="download" onPress={importNew} loading={importing} />
            </View>
          ) : files ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>
              {query.trim() ? 'No files match.' : filter === 'ai' ? 'Nova hasn’t written any files yet.' : 'No files here.'}
            </Text>
          ) : undefined
        }
        renderItem={({ item }) => <FileRow file={item} onPress={() => open(item.id)} />}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.lg, paddingRight: Spacing.sm, paddingVertical: Spacing.xs },
  title: { flex: 1, fontSize: 24, fontWeight: '700' },
  list: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl, gap: Spacing.sm },
  controls: { gap: Spacing.md, marginBottom: Spacing.xs },
  chips: { flexDirection: 'row', gap: Spacing.sm },
  status: { fontSize: 14, lineHeight: 20 },
  emptyBox: { alignItems: 'center', gap: Spacing.md, marginTop: Spacing.xl * 2, paddingHorizontal: Spacing.xl },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 15 },
});
