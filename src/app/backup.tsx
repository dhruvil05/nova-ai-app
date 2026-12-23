import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AutoBackupSection } from '@/components/AutoBackupSection';
import { Text } from '@/components/Text';
import { Button, Field, Row, Section } from '@/components/ui';
import { deleteAllConversations } from '@/db/conversationsRepo';
import { getSetting, setSetting } from '@/db/settingsRepo';
import { confirm } from '@/lib/confirm';
import { BACKUPS_SUPPORTED, createBackup, deleteBackupCopy, MIN_PASSWORD, restoreBackup } from '@/services/backup';
import { restoreReminders } from '@/services/reminders';
import { useChatStore } from '@/store/chatStore';
import { useFilesStore } from '@/store/filesStore';
import { useNotesStore } from '@/store/notesStore';
import { useProviderStore } from '@/store/providerStore';
import { useVoiceIdStore } from '@/store/voiceIdStore';
import { useVoiceStore } from '@/store/voiceStore';
import { PageWidth, Spacing, useColors } from '@/theme';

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
      // Automatic backups belong to this phone (its folder and password), not to the backup.
      const autoBackup = await getSetting(db, 'auto_backup');
      await restoreBackup(db, picked.uri, restorePassword);
      await setSetting(db, 'auto_backup', autoBackup);
      const remindersBack = await restoreReminders(db).then(() => true, () => false);
      deleteBackupCopy(picked.uri);
      setPicked(null);
      setRestorePassword('');
      // Everything shown from the old data is read again.
      useChatStore.getState().forget('all');
      useNotesStore.getState().changed();
      useFilesStore.getState().changed();
      await Promise.all([useProviderStore.getState().load(db), useVoiceStore.getState().load(db), useVoiceIdStore.getState().load(db)]);
      const keys = 'API keys aren’t in backups: add them again in Settings → Providers, Web search and Wake word.';
      return `Restored. ${keys}${remindersBack ? '' : ' Your reminders couldn’t be set: allow notifications for Nova, then restore again.'}`;
    });

  const clearHistory = async () => {
    if (!(await confirm('Clear conversation history?', 'Every chat will be deleted from this phone.', 'Clear'))) return;
    await deleteAllConversations(db);
    useChatStore.getState().forget('all');
  };
  const history = (
    <Section title="History" footer="Deletes every chat from this phone. Notes, files and memories stay.">
      <Row first icon="delete" title="Clear conversation history" destructive onPress={clearHistory} />
    </Section>
  );

  if (!BACKUPS_SUPPORTED) {
    return (
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
        <Text style={[styles.text, { color: colors.textSecondary }]}>Backups work in the Android app.</Text>
        {history}
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <AutoBackupSection />

      <Section
        title="Back up once"
        footer="Saves your chats, notes, memories, reminders, settings and the text of your files in one file locked with this password. Files themselves, photos, songs and API keys aren't included.">
        <View style={styles.form}>
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" hint={`At least ${MIN_PASSWORD} characters`} />
          <Field label="Password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
          <Button title="Back up now" icon="backup" loading={busy === 'backup'} disabled={!!busy || password.length < MIN_PASSWORD} onPress={backUp} />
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
        <Text style={[styles.text, { color: message.error ? colors.danger : colors.textSecondary }]} accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      )}
      {message && !message.error && busy === null && picked === null && (
        <Button title="Done" variant="secondary" onPress={() => router.back()} />
      )}

      {history}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.xl },
  text: { fontSize: 15, lineHeight: 21, paddingHorizontal: Spacing.xs },
  form: { padding: Spacing.lg, gap: Spacing.md },
});
