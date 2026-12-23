import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { formatDuration } from '@/lib/format';
import { next, previous, togglePlay, usePlayer } from '@/services/player';
import { Radius, Spacing, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';
import { trackSubtitle } from './TrackRow';
import { Hero } from './ui';

/** The song playing now, at the top of the Music tab. Tap the song for the full player. Hidden when nothing is queued. */
export function NowPlayingCard() {
  const colors = useColors();
  const router = useRouter();
  const track = usePlayer((s) => s.queue[s.index]);
  const playing = usePlayer((s) => s.playing);
  const position = usePlayer((s) => s.position);
  const duration = usePlayer((s) => s.duration);
  if (!track) return null;
  const progress = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <Hero style={styles.card}>
      <Pressable
        onPress={() => router.push('/player')}
        accessibilityRole="button"
        accessibilityLabel={`Open player: ${track.title}`}
        style={styles.song}>
        <View style={[styles.cover, { backgroundColor: colors.lime }]}>
          <Icon name="music" size={32} color={colors.ink} />
        </View>
        <View style={styles.text}>
          <Text style={[styles.small, { color: colors.onPrimaryMuted }]}>{playing ? 'Playing now' : 'Paused'}</Text>
          <Text style={[styles.title, { color: colors.onPrimary }]} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={[styles.artist, { color: colors.onPrimaryMuted }]} numberOfLines={1}>
            {trackSubtitle(track)}
          </Text>
        </View>
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.fill, { backgroundColor: colors.lime, width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.controls}>
        <Text style={[styles.time, { color: colors.onPrimaryMuted }]}>{formatDuration(position)}</Text>
        <Control icon="skipPrevious" label="Previous song" color={colors.onPrimary} onPress={previous} />
        <Pressable
          onPress={togglePlay}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause' : 'Play'}
          style={({ pressed }) => [styles.play, { backgroundColor: colors.lime }, pressed && styles.pressed]}>
          <Icon name={playing ? 'pause' : 'play'} size={26} color={colors.ink} />
        </Pressable>
        <Control icon="skipNext" label="Next song" color={colors.onPrimary} onPress={next} />
        <Text style={[styles.time, styles.end, { color: colors.onPrimaryMuted }]}>{duration > 0 ? formatDuration(duration) : ''}</Text>
      </View>
    </Hero>
  );
}

function Control({ icon, label, color, onPress }: { icon: IconName; label: string; color: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.control, pressed && styles.pressed]}>
      <Icon name={icon} size={26} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: Spacing.lg, gap: 14 },
  song: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  cover: { width: 72, height: 72, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  small: { fontSize: 14, fontWeight: '500' },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.2 },
  artist: { fontSize: 15 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.28)' },
  fill: { height: 4, borderRadius: 2 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  time: { flex: 1, fontSize: 14, fontWeight: '500', fontVariant: ['tabular-nums'] },
  end: { textAlign: 'right' },
  play: { width: 64, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  control: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
});
