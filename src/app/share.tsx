import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { Button, EmptyState, Row, Section } from '@/components/ui';
import { createNote } from '@/db/notesRepo';
import { addImages, MAX_IMAGES } from '@/services/attachments';
import { addFiles } from '@/services/files';
import { clearIncomingShare, readIncomingShare, type IncomingShare } from '@/services/incomingShare';
import { useChatStore } from '@/store/chatStore';
import { useNotesStore } from '@/store/notesStore';
import { PageWidth, Spacing, useColors } from '@/theme';

/** Opened when something is shared to Nova from another app: ask about it, or keep it as a note or file. */
export default function ShareScreen() {
  // A new share while this screen is open starts it over.
  const { at } = useLocalSearchParams<{ at?: string }>();
  return <ShareContent key={at ?? ''} />;
}

function ShareContent() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  // undefined while reading.
  const [share, setShare] = useState<IncomingShare | null | undefined>(undefined);
  const [busy, setBusy] = useState<'ask' | 'note' | 'files' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    readIncomingShare().then(setShare, () => setShare(null));
  }, []);

  const finish = async (kind: 'ask' | 'note' | 'files', action: (share: IncomingShare) => Promise<void>) => {
    if (!share || busy) return;
    setBusy(kind);
    setError(null);
    try {
      await action(share);
      await clearIncomingShare().catch(() => {});
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(null);
    }
  };

  const ask = () =>
    finish('ask', async ({ text, files }) => {
      const photos = files.filter(isImage);
      const documents = files.filter((file) => !isImage(file));
      const images = photos.length ? await addImages(photos.slice(0, MAX_IMAGES).map((p) => p.uri)) : [];
      // The AI reads documents from Files, so they're kept there first.
      if (documents.length) await addFiles(db, documents);
      const about = documents.length ? `About my file${documents.length > 1 ? 's' : ''} ${documents.map((d) => `“${d.name}”`).join(', ')}: ` : '';
      await useChatStore.getState().startDraft(db, { text: text ? `${text}\n\n` : about, images });
      router.dismissTo('/');
    });

  const saveNote = () =>
    finish('note', async ({ text }) => {
      const note = await createNote(db, { title: '', body: text });
      useNotesStore.getState().changed();
      router.replace({ pathname: '/note/[id]', params: { id: String(note.id) } });
    });

  const saveFiles = () =>
    finish('files', async ({ files }) => {
      await addFiles(db, files);
      router.dismissTo('/files');
    });

  if (share === undefined) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <ActivityIndicator color={colors.textSecondary} />
      </View>
    );
  }
  if (!share) {
    return (
      <View style={[styles.center, { backgroundColor: colors.background }]}>
        <EmptyState
          icon="share"
          title="Nothing to open"
          message="Nova couldn't read what was shared. It takes text, links, photos, PDF and Word files. Other text files can be imported in the Files tab.">
          <Button title="Go to Nova" onPress={() => router.dismissTo('/')} />
        </EmptyState>
      </View>
    );
  }

  const photoCount = share.files.filter(isImage).length;
  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Section title="Shared with Nova">
        {share.text ? (
          <Text style={[styles.text, { color: colors.text }]} numberOfLines={12}>
            {share.text}
          </Text>
        ) : (
          share.files.map((file, i) => <Row key={file.uri} first={i === 0} icon={isImage(file) ? 'image' : 'fileText'} title={file.name} />)
        )}
      </Section>
      <View style={styles.actions}>
        <Button title="Ask Nova about it" icon="sparkles" loading={busy === 'ask'} disabled={!!busy} onPress={ask} />
        {photoCount > MAX_IMAGES && (
          <Text style={{ color: colors.textSecondary }}>A message holds {MAX_IMAGES} photos, so only the first {MAX_IMAGES} are attached.</Text>
        )}
        {share.text ? (
          <Button title="Save as note" icon="notes" variant="secondary" loading={busy === 'note'} disabled={!!busy} onPress={saveNote} />
        ) : (
          <Button title="Save to Files" icon="folder" variant="secondary" loading={busy === 'files'} disabled={!!busy} onPress={saveFiles} />
        )}
      </View>
      {error && (
        <Text style={{ color: colors.danger }} accessibilityLiveRegion="polite">
          {error}
        </Text>
      )}
    </ScrollView>
  );
}

const isImage = (file: { mimeType: string | null }) => !!file.mimeType?.startsWith('image/');

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.lg },
  content: { ...PageWidth, padding: Spacing.lg, gap: Spacing.xl },
  actions: { gap: Spacing.md },
  text: { fontSize: 16, lineHeight: 23, padding: Spacing.lg },
});
