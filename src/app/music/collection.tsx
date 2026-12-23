import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { FlatList, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MiniPlayer } from '@/components/MiniPlayer';
import { Text } from '@/components/Text';
import { TrackRow } from '@/components/TrackRow';
import { Button } from '@/components/ui';
import { listTracks, type Track } from '@/db/tracksRepo';
import { playTracks, usePlayer } from '@/services/player';
import { PageWidth, Radius, Spacing, Type, useColors } from '@/theme';

/** One artist's or album's songs. Without a name, the songs with no artist or album tag. */
export default function CollectionScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const { kind, name } = useLocalSearchParams<{ kind: 'artist' | 'album'; name?: string }>();
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const currentUri = usePlayer((s) => s.queue[s.index]?.uri);
  const title = name ?? (kind === 'artist' ? 'Unknown artist' : 'Unknown album');

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const filter = kind === 'artist' ? { artist: name ?? null } : { album: name ?? null };
      listTracks(db, filter).then((list) => {
        if (!cancelled) setTracks(list);
      });
      return () => {
        cancelled = true;
      };
    }, [db, kind, name])
  );

  return (
    <SafeAreaView edges={['bottom']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <Stack.Screen options={{ title: '' }} />
      <FlatList
        data={tracks ?? []}
        keyExtractor={(track) => String(track.id)}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          tracks?.length ? (
            <View style={styles.header}>
              <View style={styles.hero}>
                <View style={[styles.cover, { backgroundColor: colors.primary }]}>
                  <Icon name={kind === 'artist' ? 'artist' : 'album'} size={56} color={colors.lime} />
                </View>
                <Text style={[Type.title, styles.center, { color: colors.text }]} numberOfLines={2}>
                  {title}
                </Text>
                <Text style={[styles.count, { color: colors.textSecondary }]}>
                  {kind === 'artist' ? 'Artist' : 'Album'} · {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                </Text>
              </View>
              <View style={styles.buttons}>
                <View style={styles.button}>
                  <Button title="Play" icon="play" onPress={() => playTracks(tracks, { shuffle: false })} />
                </View>
                <View style={styles.button}>
                  <Button
                    title="Shuffle"
                    icon="shuffle"
                    variant="secondary"
                    onPress={() => playTracks(tracks, { shuffle: true, startAt: Math.floor(Math.random() * tracks.length) })}
                  />
                </View>
              </View>
            </View>
          ) : undefined
        }
        ListEmptyComponent={tracks ? <Text style={[styles.empty, { color: colors.textSecondary }]}>No songs.</Text> : undefined}
        renderItem={({ item, index }) => (
          <TrackRow track={item} current={item.uri === currentUri} first={index === 0} last={index === (tracks?.length ?? 0) - 1} onPress={() => playTracks(tracks ?? [], { startAt: index })} />
        )}
      />
      <View style={styles.miniPlayer}>
        <MiniPlayer />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { ...PageWidth, paddingHorizontal: Spacing.lg, paddingBottom: Spacing.xl },
  header: { gap: Spacing.md, paddingBottom: Spacing.lg },
  hero: { alignItems: 'center', gap: Spacing.sm, paddingBottom: Spacing.md },
  cover: { width: 160, height: 160, borderRadius: Radius.xl, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm },
  center: { textAlign: 'center' },
  count: { fontSize: 15 },
  miniPlayer: { paddingHorizontal: Spacing.lg, paddingBottom: Spacing.md },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  button: { flex: 1 },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 15 },
});
