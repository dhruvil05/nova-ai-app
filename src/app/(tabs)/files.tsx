import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FileRow } from '@/components/FileRow';
import { Button, Chip, EmptyState, IconButton, SearchField, TabHeader } from '@/components/ui';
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
      <TabHeader title="Files" subtitle={total ? `${total} ${total === 1 ? 'document' : 'documents'}` : undefined}>
        <IconButton icon="download" label="Import files" variant="tonal" onPress={importNew} />
      </TabHeader>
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
                <SearchField label="Search files" value={query} onChangeText={setQuery} placeholder="Search names or words inside" />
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
            <EmptyState
              icon="folder"
              title="No files yet"
              message="Import PDF, Word and text files, or photos of documents. Nova reads their text, even from scans, so you can ask the AI about them.">
              <Button title="Import files" icon="download" onPress={importNew} loading={importing} />
            </EmptyState>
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
  list: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, paddingBottom: Spacing.xl, gap: Spacing.md },
  controls: { gap: Spacing.md, marginBottom: Spacing.xs },
  chips: { flexDirection: 'row', gap: Spacing.sm },
  status: { fontSize: 14, lineHeight: 20 },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 15 },
});
