import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { fileDetails, KIND_ICON } from '@/components/FileRow';
import { Icon, type IconName } from '@/components/Icon';
import { Badge, Button, Field } from '@/components/ui';
import { getFile, setFileHiddenFromAi, type FileRecord } from '@/db/filesRepo';
import { confirm } from '@/lib/confirm';
import { deleteFile, openFile, renameFile, shareFile } from '@/services/files';
import { useFilesStore } from '@/store/filesStore';
import { GradientFill, Radius, Spacing, Type, useColors } from '@/theme';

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

  const toggleAi = () =>
    run(async () => {
      await setFileHiddenFromAi(db, file.id, !file.hiddenFromAi);
      setFile({ ...file, hiddenFromAi: !file.hiddenFromAi });
    });

  const text = file.text ?? '';
  const cut = text.length > SHOWN_CHARS;

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: file.name }} />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.top, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>
          <View style={[styles.icon, { backgroundColor: file.kind === 'pdf' ? colors.dangerSurface : colors.accentSoft }]}>
            <Icon name={KIND_ICON[file.kind]} size={34} color={file.kind === 'pdf' ? colors.danger : colors.accent} />
          </View>
          <Text style={[styles.name, { color: colors.text }]} selectable>
            {file.name}
          </Text>
          <Text style={[styles.details, { color: colors.textSecondary }]}>{fileDetails(file)}</Text>
          {(file.createdBy === 'ai' || file.hiddenFromAi) && (
            <View style={styles.badges}>
              {file.createdBy === 'ai' && <Badge label="Written by Nova" icon="sparkles" tone="accent" />}
              {file.hiddenFromAi && <Badge label="Hidden from AI" icon="hide" />}
            </View>
          )}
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
          <View style={styles.tiles}>
            {file.kind !== 'txt' && <ActionTile icon="openExternal" label="Open" primary onPress={() => run(() => openFile(file))} />}
            <ActionTile icon="share" label="Share" onPress={() => run(() => shareFile(file))} />
            <ActionTile icon="edit" label="Rename" onPress={() => setRenaming(file.name)} />
            <ActionTile
              icon={file.hiddenFromAi ? 'show' : 'hide'}
              label={file.hiddenFromAi ? 'Show to AI' : 'Hide from AI'}
              onPress={toggleAi}
            />
            <ActionTile icon="delete" label="Delete" destructive onPress={remove} />
          </View>
        )}
        {message && <Text style={[styles.message, { color: colors.danger }]}>{message}</Text>}

        <Text style={[Type.caption, styles.section, { color: colors.textSecondary }]}>{file.kind === 'txt' ? 'Text' : 'Text Nova can read'}</Text>
        {file.status === 'pending' ? (
          <View style={styles.pending}>
            <ActivityIndicator color={colors.textSecondary} />
            <Text style={{ color: colors.textSecondary }}>Reading text…</Text>
          </View>
        ) : file.status === 'failed' ? (
          <View style={[styles.box, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>
            <Text style={[styles.boxText, { color: colors.textSecondary }]}>{file.error ?? 'Nova couldn’t read the text of this file.'}</Text>
          </View>
        ) : (
          <View style={[styles.box, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>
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

/** A round quick action with its label underneath. */
function ActionTile({
  icon,
  label,
  onPress,
  primary,
  destructive,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  primary?: boolean;
  destructive?: boolean;
}) {
  const colors = useColors();
  const tint = primary ? colors.onAccent : destructive ? colors.danger : colors.accent;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.tile, pressed && { transform: [{ scale: 0.94 }] }]}>
      <View
        style={[
          styles.tileCircle,
          primary ? GradientFill : { backgroundColor: destructive ? colors.dangerSurface : colors.surface, boxShadow: colors.shadow },
        ]}>
        <Icon name={icon} size={22} color={tint} />
      </View>
      <Text style={[styles.tileLabel, { color: destructive ? colors.danger : colors.text }]} numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center' },
  content: { padding: Spacing.lg, gap: Spacing.lg },
  top: { alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.lg, padding: Spacing.xl },
  icon: { width: 72, height: 72, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  name: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3, textAlign: 'center' },
  details: { fontSize: 13, textAlign: 'center' },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: Spacing.sm, marginTop: Spacing.xs },
  tiles: { flexDirection: 'row', justifyContent: 'space-around', gap: Spacing.xs },
  tile: { flex: 1, alignItems: 'center', gap: 6, maxWidth: 80 },
  tileCircle: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  tileLabel: { fontSize: 12, fontWeight: '600', textAlign: 'center' },
  rename: { gap: Spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  action: { flexGrow: 1, minWidth: 140 },
  message: { fontSize: 14, lineHeight: 20 },
  section: { marginLeft: Spacing.sm, marginBottom: -Spacing.sm },
  pending: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  box: { borderRadius: Radius.lg, padding: Spacing.lg, gap: Spacing.sm },
  note: { fontSize: 13, fontStyle: 'italic' },
  boxText: { fontSize: 15, lineHeight: 22 },
});
