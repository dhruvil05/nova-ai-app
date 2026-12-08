import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, Field, Section } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import { BACKUPS_SUPPORTED, createBackup, deleteBackupCopy, MIN_PASSWORD, restoreBackup } from '@/services/backup';
import { useChatStore } from '@/store/chatStore';
import { useFilesStore } from '@/store/filesStore';
import { useNotesStore } from '@/store/notesStore';
import { useProviderStore } from '@/store/providerStore';
import { useVoiceIdStore } from '@/store/voiceIdStore';
import { useVoiceStore } from '@/store/voiceStore';
import { Spacing, useColors } from '@/theme';

export default function BackupScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [picked, setPicked] = useState<{ uri: string; name: string } | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const run = async (kind: 'backup' | 'restore', action: () => Promise<string | null>) => {
    setBusy(kind);
    setMessage(null);
    try {
      const done = await action();
      if (done) setMessage({ text: done });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(null);
    }
  };

  const backUp = () =>
    run('backup', async () => {
      if (password !== again) throw new Error('The two passwords are different.');
      const uri = await createBackup(db, password);
      try {
        const Sharing = await import('expo-sharing');
        await Sharing.shareAsync(uri, { mimeType: 'application/octet-stream', dialogTitle: 'Save Nova backup' });
      } finally {
        // Only the copy the user saved or sent is kept.
        deleteBackupCopy(uri);
      }
      setPassword('');
      setAgain('');
      return 'Backup made. Keep the password safe: without it the backup can’t be opened.';
    });

  const choose = async () => {
    const DocumentPicker = await import('expo-document-picker');
    const result = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    if (!result.canceled) setPicked({ uri: result.assets[0].uri, name: result.assets[0].name });
  };

  const restore = () =>
    run('restore', async () => {
      if (!picked) return null;
      const ok = await confirm(
        'Replace everything?',
        'Your chats, notes, memories, reminders and settings on this phone are replaced by the backup. This can’t be undone.',
        'Restore'
      );
      if (!ok) return null;
      await restoreBackup(db, picked.uri, restorePassword);
      deleteBackupCopy(picked.uri);
      setPicked(null);
      setRestorePassword('');
      // Everything shown from the old data is read again.
      useChatStore.getState().forget('all');
      useNotesStore.getState().changed();
      useFilesStore.getState().changed();
      await Promise.all([useProviderStore.getState().load(db), useVoiceStore.getState().load(db), useVoiceIdStore.getState().load(db)]);
      return 'Restored. API keys aren’t in backups: add them again in Settings → AI provider and Wake word.';
    });

  if (!BACKUPS_SUPPORTED) {
    return (
      <View style={[styles.content, { backgroundColor: colors.background, flex: 1 }]}>
        <Text style={{ color: colors.textSecondary }}>Backups work in the Android app.</Text>
      </View>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Section
        title="Back up"
        footer="Saves your chats, notes, memories, reminders, settings and the text of your files in one file locked with this password. Files themselves, photos, songs and API keys aren't included.">
        <View style={styles.form}>
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" hint={`At least ${MIN_PASSWORD} characters`} />
          <Field label="Password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
          <Button title="Back up" icon="download" loading={busy === 'backup'} disabled={!!busy || password.length < MIN_PASSWORD} onPress={backUp} />
        </View>
      </Section>

      <Section title="Restore" footer="Replaces what's on this phone with a backup. You need the password it was made with.">
        <View style={styles.form}>
          <Button title={picked ? picked.name : 'Choose backup file'} icon="folder" variant="secondary" disabled={!!busy} onPress={() => void choose()} />
          {picked && (
            <>
              <Field label="Backup password" value={restorePassword} onChangeText={setRestorePassword} secureTextEntry autoCapitalize="none" />
              <Button title="Restore" variant="danger" loading={busy === 'restore'} disabled={!!busy || !restorePassword} onPress={restore} />
            </>
          )}
        </View>
      </Section>

      {message && (
        <Text style={{ color: message.error ? colors.danger : colors.textSecondary }} accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      )}
      {message && !message.error && busy === null && picked === null && (
        <Button title="Done" variant="secondary" onPress={() => router.back()} />
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.xl },
  form: { padding: Spacing.md, gap: Spacing.md },
});
