import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { friendlyTime } from '@/ai/tools/tool';
import { Button, Field, Row, Section, Segmented } from '@/components/ui';
import { confirm } from '@/lib/confirm';
import {
  changeAutoBackup,
  folderName,
  KEEP,
  loadAutoBackup,
  pickBackupFolder,
  runAutoBackup,
  turnOffAutoBackup,
  turnOnAutoBackup,
  type AutoBackup,
  type BackupEvery,
} from '@/services/autoBackup';
import { MIN_PASSWORD } from '@/services/backup';
import { Spacing, useColors } from '@/theme';

import { Text } from './Text';

const EVERY: { value: BackupEvery; label: string }[] = [
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
];

/** Automatic backups on the backup screen: off, a password and folder to set; on, what happened last and the options. */
export function AutoBackupSection() {
  const db = useSQLiteContext();
  const colors = useColors();
  // undefined until loaded.
  const [config, setConfig] = useState<AutoBackup | null | undefined>(undefined);
  const [every, setEvery] = useState<BackupEvery>('daily');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    loadAutoBackup(db).then(setConfig, () => setConfig(null));
  }, [db]);

  const run = async (action: () => Promise<AutoBackup | null | undefined>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await action();
      if (next !== undefined) setConfig(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () =>
    run(async () => {
      if (password !== again) throw new Error('The two passwords are different.');
      const folder = await pickBackupFolder();
      if (!folder) return undefined;
      const next = await turnOnAutoBackup(db, folder, every, password);
      setPassword('');
      setAgain('');
      return next;
    });

  const changeFolder = () =>
    run(async () => {
      const folder = await pickBackupFolder();
      if (!folder) return undefined;
      await changeAutoBackup(db, { folder });
      return runAutoBackup(db, { force: true });
    });

  const turnOff = async () => {
    if (!(await confirm('Turn off automatic backups?', 'Backups already made stay in the folder.', 'Turn off'))) return;
    await run(async () => {
      await turnOffAutoBackup(db);
      return null;
    });
  };

  if (config === undefined) return null;
  const chosen = config?.every ?? every;
  const howOften = (
    <Segmented
      options={EVERY}
      value={chosen}
      onChange={(next) => (config ? void run(() => changeAutoBackup(db, { every: next })) : setEvery(next))}
    />
  );
  const problem = error ?? config?.error;

  return (
    <Section
      title="Automatic backups"
      footer={`Nova backs up when you open it, and keeps the last ${KEEP}. The folder is usually on this phone, so copy a backup to a computer or cloud drive now and then in case the phone is lost. You need the password to restore, so remember it: Nova can't show it to you.`}>
      {config ? (
        <>
          <Row first icon="check" title="Last backup" value={config.last ? friendlyTime(config.last) : 'Not yet'} />
          <Row icon="folder" title="Folder" value={folderName(config.folder)} chevron onPress={busy ? undefined : changeFolder} />
          <View style={styles.box}>
            {howOften}
            <Button title="Back up now" icon="download" loading={busy} disabled={busy} onPress={() => run(() => runAutoBackup(db, { force: true }))} />
          </View>
          <Row title="Turn off automatic backups" destructive onPress={busy ? undefined : turnOff} />
        </>
      ) : (
        <View style={styles.box}>
          {howOften}
          <Field label="Backup password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" hint={`At least ${MIN_PASSWORD} characters`} />
          <Field label="Backup password again" value={again} onChangeText={setAgain} secureTextEntry autoCapitalize="none" />
          <Button title="Choose folder and turn on" icon="folder" loading={busy} disabled={busy || password.length < MIN_PASSWORD} onPress={turnOn} />
        </View>
      )}
      {problem && (
        <Text style={[styles.problem, { color: colors.danger }]} accessibilityLiveRegion="polite">
          {problem}
        </Text>
      )}
    </Section>
  );
}

const styles = StyleSheet.create({
  box: { padding: Spacing.lg, gap: Spacing.md },
  problem: { fontSize: 14, lineHeight: 19, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
});
