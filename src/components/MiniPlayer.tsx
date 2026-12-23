import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { next, previous, togglePlay, usePlayer } from '@/services/player';
import { PageWidth, Radius, Spacing, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { trackSubtitle } from './TrackRow';

/** The song playing now, with a progress line and play controls; tap it for the full player. Hidden when nothing is queued. */
export function MiniPlayer() {
  const colors = useColors();
  const router = useRouter();
  const track = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  const error = usePlayer((s) => s.error);

  if (!track) {
    return error ? <Text style={[styles.error, { color: colors.danger }]}>{error}</Text> : null;
  }
  const progress = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <View style={[styles.bar, { backgroundColor: colors.surface, boxShadow: colors.shadowStrong }]}>
      <View style={[styles.track, { backgroundColor: colors.surfaceStrong }]}>
        <View style={[styles.progress, { backgroundColor: colors.accent, width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.row}>
        {/* Tapping the song opens the full player. */}
        <Pressable
          onPress={() => router.push('/player')}
          accessibilityRole="button"
          accessibilityLabel={`Open player: ${track.title}`}
          style={styles.open}>
          <View style={[styles.art, { backgroundColor: colors.lime }]}>
            <Icon name="music" size={20} color={colors.ink} />
          </View>
          <View style={styles.text}>
            <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>
              {track.title}
            </Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
              {trackSubtitle(track)}
            </Text>
          </View>
        </Pressable>
        <Control icon="skipPrevious" label="Previous song" onPress={previous} />
        <Control icon={playing ? 'pause' : 'play'} label={playing ? 'Pause' : 'Play'} onPress={togglePlay} large />
        <Control icon="skipNext" label="Next song" onPress={next} />
      </View>
    </View>
  );
}

function Control({ icon, label, onPress, large }: { icon: IconName; label: string; onPress: () => void; large?: boolean }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.control, pressed && { backgroundColor: colors.surfaceStrong }]}>
      <Icon name={icon} size={large ? 30 : 24} color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The page around it decides where it floats.
  bar: { ...PageWidth, borderRadius: Radius.lg, overflow: 'hidden' },
  track: { height: 3 },
  progress: { height: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, padding: Spacing.sm },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  art: { width: 44, height: 44, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  title: { fontSize: 15, fontWeight: '600' },
  subtitle: { fontSize: 13 },
  control: { width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  error: { fontSize: 13, lineHeight: 18, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.sm },
});
