import { memo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import type { FileKind, FileSummary } from '@/db/filesRepo';
import { formatDate, formatSize } from '@/lib/format';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export const KIND_ICON: Record<FileKind, IconName> = { pdf: 'filePdf', docx: 'fileWord', txt: 'fileText', image: 'image', other: 'fileText' };
export const KIND_LABEL: Record<FileKind, string> = { pdf: 'PDF', docx: 'Word', txt: 'Text', image: 'Photo', other: 'File' };

/** "PDF · 2.4 MB · 14 pages · 3 Dec", leaving out what isn't known. */
export function fileDetails(file: FileSummary) {
  return [
    KIND_LABEL[file.kind],
    formatSize(file.size),
    file.pages && `${file.pages} ${file.pages === 1 ? 'page' : 'pages'}`,
    formatDate(file.createdAt),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** A file in the list: type, name, details, and whether Nova could read its text. */
export const FileRow = memo(function FileRow({ file, onPress }: { file: FileSummary; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${file.name}, ${fileDetails(file)}${file.createdBy === 'ai' ? ', written by Nova' : ''}`}
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? colors.surfaceStrong : colors.surface },
        pressed && { opacity: 0.9 },
      ]}>
      <View style={[styles.icon, { backgroundColor: file.kind === 'pdf' ? colors.dangerSurface : colors.accentSoft }]}>
        <Icon name={KIND_ICON[file.kind]} size={22} color={file.kind === 'pdf' ? colors.danger : colors.accent} />
      </View>
      <View style={styles.text}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
            {file.name}
          </Text>
          {file.createdBy === 'ai' && <Icon name="sparkles" size={16} color={colors.accent} />}
        </View>
        <Text style={[styles.details, { color: colors.textSecondary }]} numberOfLines={1}>
          {file.createdBy === 'ai' ? `Nova · ${fileDetails(file)}` : fileDetails(file)}
        </Text>
        {file.status === 'pending' && (
          <View style={styles.status}>
            <ActivityIndicator size="small" color={colors.textSecondary} />
            <Text style={[styles.statusText, { color: colors.textSecondary }]}>Reading text…</Text>
          </View>
        )}
        {file.status === 'failed' && (
          <Text style={[styles.statusText, { color: colors.textSecondary }]} numberOfLines={2}>
            {file.error ?? 'Nova couldn’t read the text of this file.'}
          </Text>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: Spacing.md, borderRadius: Radius.lg, padding: 14, alignItems: 'center' },
  icon: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { flexShrink: 1, fontSize: 16, fontWeight: '600' },
  details: { fontSize: 14 },
  status: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  statusText: { fontSize: 14, lineHeight: 19 },
});
