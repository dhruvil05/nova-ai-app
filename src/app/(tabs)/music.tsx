import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MiniPlayer } from '@/components/MiniPlayer';
import { TrackRow } from '@/components/TrackRow';
import { Button, Chip, Field, IconButton } from '@/components/ui';
import { getSetting, setSetting } from '@/db/settingsRepo';
import { countTracks, listAlbums, listArtists, listTracks, type AlbumSummary, type ArtistSummary, type Track } from '@/db/tracksRepo';
import { confirm } from '@/lib/confirm';
import { findSongs } from '@/lib/musicMatch';
import { importSongs, removeImported, scanDevice } from '@/services/musicLibrary';
import { playTracks, stopPlayback, usePlayer } from '@/services/player';
import { Radius, Spacing, useColors } from '@/theme';

type Tab = 'songs' | 'artists' | 'albums';

const TABS: { tab: Tab; label: string }[] = [
  { tab: 'songs', label: 'Songs' },
  { tab: 'artists', label: 'Artists' },
  { tab: 'albums', label: 'Albums' },
];

/** Waits for a pause in typing before searching. */
const SEARCH_DELAY_MS = 200;

const isWeb = process.env.EXPO_OS === 'web';

type Item = { kind: 'track'; track: Track; index: number } | { kind: 'artist'; artist: ArtistSummary } | { kind: 'album'; album: AlbumSummary };

export default function MusicScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const colors = useColors();
  const [tab, setTab] = useState<Tab>('songs');
  const [query, setQuery] = useState('');
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [artists, setArtists] = useState<ArtistSummary[]>([]);
  const [albums, setAlbums] = useState<AlbumSummary[]>([]);
  const [total, setTotal] = useState(0);
  // The search found no exact match, so the list shows close spellings.
  const [near, setNear] = useState(false);
  const [busy, setBusy] = useState<'scan' | 'import' | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  // Bumped after a scan or import, to reload the lists.
  const [version, setVersion] = useState(0);
  const currentUri = usePlayer((s) => s.queue[s.index]?.uri);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      const timer = setTimeout(
        async () => {
          const [found, artistList, albumList, count] = await Promise.all([
            query.trim() ? findSongs(db, query, { limit: 5000 }) : listTracks(db).then((tracks) => ({ tracks, exact: true })),
            listArtists(db),
            listAlbums(db),
            countTracks(db),
          ]);
          if (cancelled) return;
          setTracks(found.tracks);
          setNear(!found.exact);
          setArtists(artistList);
          setAlbums(albumList);
          setTotal(count);
        },
        query.trim() ? SEARCH_DELAY_MS : 0
      );
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
      // version is a reload signal, not read inside.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [db, query, version])
  );

  const scan = useCallback(async () => {
    setBusy('scan');
    setMessage(null);
    try {
      const { added, removed, total: found } = await scanDevice(db);
      const changes = [added && `${added} new`, removed && `${removed} removed`].filter(Boolean).join(', ');
      setMessage({ text: `Found ${found} ${found === 1 ? 'song' : 'songs'} on this phone${changes ? ` (${changes})` : ''}.` });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(null);
      setVersion((v) => v + 1);
    }
  }, [db]);

  // The first time the Music tab opens, look for songs on the phone (this asks for permission).
  useEffect(() => {
    if (isWeb) return;
    let cancelled = false;
    getSetting(db, 'music_scanned').then(async (done) => {
      if (done || cancelled) return;
      await setSetting(db, 'music_scanned', '1');
      if (!cancelled) await scan();
    });
    return () => {
      cancelled = true;
    };
  }, [db, scan]);

  const importFiles = async () => {
    setBusy('import');
    setMessage(null);
    try {
      const added = await importSongs(db);
      if (added.length) setMessage({ text: `Imported ${added.length} ${added.length === 1 ? 'song' : 'songs'}.` });
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    } finally {
      setBusy(null);
      setVersion((v) => v + 1);
    }
  };

  const remove = async (track: Track) => {
    if (track.source !== 'imported') return;
    const ok = await confirm('Remove song?', `"${track.title}" will be removed from Nova and its copy deleted.`, 'Remove');
    if (!ok) return;
    if (usePlayer.getState().queue.some((t) => t.id === track.id)) stopPlayback();
    await removeImported(db, track);
    setVersion((v) => v + 1);
  };

  const q = query.trim().toLowerCase();
  const items: Item[] =
    tab === 'songs'
      ? (tracks ?? []).map((track, index) => ({ kind: 'track', track, index }))
      : tab === 'artists'
        ? artists.filter((a) => !q || (a.name ?? 'unknown artist').toLowerCase().includes(q)).map((artist) => ({ kind: 'artist', artist }))
        : albums
            .filter((a) => !q || `${a.name ?? 'unknown album'} ${a.artist ?? ''}`.toLowerCase().includes(q))
            .map((album) => ({ kind: 'album', album }));

  const openCollection = (kind: 'artist' | 'album', name: string | null) =>
    router.push({ pathname: '/music/collection', params: name === null ? { kind } : { kind, name } });

  const empty = tracks !== null && total === 0;

  return (
    <SafeAreaView edges={['top']} style={[styles.screen, { backgroundColor: colors.background }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Music</Text>
        {!isWeb && <IconButton icon="refresh" label="Look for songs on this phone again" onPress={scan} />}
        <IconButton icon="download" label="Import audio files" onPress={importFiles} />
      </View>
      <FlatList
        data={empty ? [] : items}
        keyExtractor={(item) =>
          item.kind === 'track' ? `t${item.track.id}` : item.kind === 'artist' ? `a${item.artist.name}` : `b${item.album.name}`
        }
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={styles.controls}>
            {!empty && (
              <>
                <Field
                  label="Search music"
                  value={query}
                  onChangeText={setQuery}
                  placeholder="Song, artist or album"
                  returnKeyType="search"
                  right={query ? <IconButton icon="close" label="Clear search" color={colors.textSecondary} onPress={() => setQuery('')} /> : undefined}
                />
                <View style={styles.chips}>
                  {TABS.map((t) => (
                    <Chip key={t.tab} label={t.label} selected={t.tab === tab} onPress={() => setTab(t.tab)} />
                  ))}
                </View>
              </>
            )}
            {busy && (
              <Text style={[styles.status, { color: colors.textSecondary }]}>
                {busy === 'scan' ? 'Looking for songs on this phone…' : 'Importing…'}
              </Text>
            )}
            {message && !busy && (
              <Text style={[styles.status, { color: message.error ? colors.danger : colors.textSecondary }]}>{message.text}</Text>
            )}
            {tab === 'songs' && near && !!tracks?.length && (
              <Text style={[styles.status, { color: colors.textSecondary }]}>No exact match. Closest spellings:</Text>
            )}
            {tab === 'songs' && !!tracks?.length && (
              <View style={styles.playRow}>
                <Text style={[styles.count, { color: colors.textSecondary }]}>
                  {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                </Text>
                <Pressable
                  onPress={() => playTracks(tracks, { shuffle: true, startAt: Math.floor(Math.random() * tracks.length) })}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.shuffle, { backgroundColor: pressed ? colors.surfaceStrong : colors.surface }]}>
                  <Icon name="shuffle" size={18} color={colors.accent} />
                  <Text style={[styles.shuffleText, { color: colors.accent }]}>Shuffle</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          empty ? (
            <View style={styles.emptyBox}>
              <Icon name="music" size={40} color={colors.textSecondary} />
              <Text style={[styles.emptyTitle, { color: colors.text }]}>No music yet</Text>
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                {isWeb
                  ? 'The web preview can’t read a phone’s music. Import an audio file to try the player.'
                  : 'Nova plays the songs on this phone and audio files you import.'}
              </Text>
              {!isWeb && <Button title="Find songs on this phone" icon="search" onPress={scan} loading={busy === 'scan'} />}
              <Button title="Import audio files" icon="download" variant="secondary" onPress={importFiles} loading={busy === 'import'} />
            </View>
          ) : tracks ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>Nothing matches.</Text>
          ) : undefined
        }
        renderItem={({ item }) =>
          item.kind === 'track' ? (
            <TrackRow
              track={item.track}
              current={item.track.uri === currentUri}
              onPress={() => playTracks(tracks ?? [], { startAt: item.index })}
              onLongPress={item.track.source === 'imported' ? () => remove(item.track) : undefined}
            />
          ) : item.kind === 'artist' ? (
            <GroupRow
              icon="artist"
              title={item.artist.name ?? 'Unknown artist'}
              subtitle={`${item.artist.trackCount} ${item.artist.trackCount === 1 ? 'song' : 'songs'}`}
              onPress={() => openCollection('artist', item.artist.name)}
            />
          ) : (
            <GroupRow
              icon="album"
              title={item.album.name ?? 'Unknown album'}
              subtitle={[item.album.artist, `${item.album.trackCount} ${item.album.trackCount === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ')}
              onPress={() => openCollection('album', item.album.name)}
            />
          )
        }
      />
      <MiniPlayer />
    </SafeAreaView>
  );
}

function GroupRow({ icon, title, subtitle, onPress }: { icon: 'artist' | 'album'; title: string; subtitle: string; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      style={({ pressed }) => [styles.group, pressed && { backgroundColor: colors.surface }]}>
      <View style={[styles.groupIcon, { backgroundColor: colors.surface }]}>
        <Icon name={icon} size={22} color={colors.textSecondary} />
      </View>
      <View style={styles.groupText}>
        <Text style={[styles.groupTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.groupSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Icon name="chevronRight" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.lg, paddingRight: Spacing.sm, paddingVertical: Spacing.xs },
  title: { flex: 1, fontSize: 24, fontWeight: '700' },
  list: { paddingHorizontal: Spacing.md, paddingBottom: Spacing.xl },
  controls: { gap: Spacing.md, marginBottom: Spacing.sm, paddingHorizontal: Spacing.xs },
  chips: { flexDirection: 'row', gap: Spacing.sm },
  status: { fontSize: 14, lineHeight: 20 },
  playRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  count: { fontSize: 14 },
  shuffle: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, borderRadius: Radius.pill, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  shuffleText: { fontSize: 14, fontWeight: '700' },
  emptyBox: { alignItems: 'center', gap: Spacing.md, marginTop: Spacing.xl * 2, paddingHorizontal: Spacing.xl },
  emptyTitle: { fontSize: 18, fontWeight: '700' },
  emptyText: { fontSize: 15, lineHeight: 21, textAlign: 'center' },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 15 },
  group: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.sm, paddingHorizontal: Spacing.sm, borderRadius: Radius.md },
  groupIcon: { width: 44, height: 44, borderRadius: Radius.pill, alignItems: 'center', justifyContent: 'center' },
  groupText: { flex: 1, gap: 2 },
  groupTitle: { fontSize: 16, fontWeight: '500' },
  groupSubtitle: { fontSize: 13 },
});
