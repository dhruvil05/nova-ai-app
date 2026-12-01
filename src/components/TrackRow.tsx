import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Track } from '@/db/tracksRepo';
import { formatDuration } from '@/lib/format';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon } from './Icon';

/** "Artist · Album", leaving out whichever is missing. */
export function trackSubtitle(track: Pick<Track, 'artist' | 'album'>) {
  return [track.artist ?? 'Unknown artist', track.album].filter(Boolean).join(' · ');
}

/** A song in a list: title, artist and album, length. The song playing now is shown in the accent colour. */
export const TrackRow = memo(function TrackRow({
  track,
  current,
  onPress,
  onLongPress,
}: {
  track: Track;
  current?: boolean;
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
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}>
      <View style={[styles.art, { backgroundColor: current ? colors.accent : colors.surface }]}>
        <Icon name="music" size={20} color={current ? colors.onAccent : colors.textSecondary} />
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
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.sm, borderRadius: Radius.md },
  art: { width: 44, height: 44, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '500' },
  subtitle: { fontSize: 13 },
  duration: { fontSize: 13, fontVariant: ['tabular-nums'] },
});
