import { memo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Track } from '@/db/tracksRepo';
import { formatDuration } from '@/lib/format';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

/** "Artist · Album", leaving out whichever is missing. */
export function trackSubtitle(track: Pick<Track, 'artist' | 'album'>) {
  return [track.artist ?? 'Unknown artist', track.album].filter(Boolean).join(' · ');
}

/**
 * A song in a list: title, artist and album, length. The song playing now is shown in the accent colour.
 * Rows sit together on one card, so the first and last round its corners.
 */
export const TrackRow = memo(function TrackRow({
  track,
  current,
  first,
  last,
  onPress,
  onLongPress,
}: {
  track: Track;
  current?: boolean;
  first?: boolean;
  last?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}) {
  const colors = useColors();
  const subtitle = trackSubtitle(track);
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={`${track.title}, ${subtitle}${current ? ', playing now' : ''}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? colors.surfaceStrong : colors.surface },
        first && styles.first,
        last && styles.last,
      ]}>
      <View style={[styles.art, { backgroundColor: current ? colors.lime : colors.accentSoft }]}>
        <Icon name={current ? 'voice' : 'music'} size={20} color={current ? colors.ink : colors.accent} />
      </View>
      <View style={styles.text}>
        <Text style={[styles.title, { color: current ? colors.accent : colors.text }]} numberOfLines={1}>
          {track.title}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {track.source === 'imported' ? `${subtitle} · Imported` : subtitle}
        </Text>
      </View>
      {!!track.durationMs && (
        <Text style={[styles.duration, { color: colors.textSecondary }]}>{formatDuration(track.durationMs / 1000)}</Text>
      )}
    </Pressable>
  );
});

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.lg },
  first: { borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingTop: Spacing.lg },
  last: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, paddingBottom: Spacing.lg },
  art: { width: 46, height: 46, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '600' },
  subtitle: { fontSize: 14 },
  duration: { fontSize: 14, fontVariant: ['tabular-nums'] },
});
