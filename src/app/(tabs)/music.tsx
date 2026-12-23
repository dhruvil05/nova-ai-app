import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { MiniPlayer } from '@/components/MiniPlayer';
import { NowPlayingCard } from '@/components/NowPlayingCard';
import { Text } from '@/components/Text';
import { TrackRow } from '@/components/TrackRow';
import { Button, EmptyState, IconButton, IconTile, SearchField, Segmented, TabHeader } from '@/components/ui';
import { getSetting, setSetting } from '@/db/settingsRepo';
import { countTracks, listAlbums, listArtists, listTracks, type AlbumSummary, type ArtistSummary, type Track } from '@/db/tracksRepo';
import { useTabBarSpace } from '@/hooks/useTabBarSpace';
import { confirm } from '@/lib/confirm';
import { findSongs } from '@/lib/musicMatch';
import { importSongs, removeImported, scanDevice } from '@/services/musicLibrary';
import { playTracks, stopPlayback, usePlayer } from '@/services/player';
import { PageWidth, Radius, Spacing, useColors } from '@/theme';

type Tab = 'songs' | 'artists' | 'albums';

const TABS: { value: Tab; label: string }[] = [
  { value: 'songs', label: 'Songs' },
  { value: 'artists', label: 'Artists' },
  { value: 'albums', label: 'Albums' },
];

/** Scrolled this far, the playing-now card is out of sight and the small player takes over. */
const PLAYING_CARD_HEIGHT = 180;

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
  const playerError = usePlayer((s) => s.error);
  const tabBarSpace = useTabBarSpace();
  const [scrolled, setScrolled] = useState(false);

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
      <TabHeader title="Music" subtitle={total ? `${total} ${total === 1 ? 'song' : 'songs'}` : undefined}>
        {!isWeb && <IconButton icon="refresh" label="Look for songs on this phone again" variant="tonal" onPress={scan} />}
        <IconButton icon="download" label="Import audio files" variant="tonal" onPress={importFiles} />
      </TabHeader>
      <FlatList
        data={empty ? [] : items}
        keyExtractor={(item) =>
          item.kind === 'track' ? `t${item.track.id}` : item.kind === 'artist' ? `a${item.artist.name}` : `b${item.album.name}`
        }
        contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace + (currentUri ? 88 : Spacing.lg) }]}
        scrollEventThrottle={100}
        onScroll={(e) => setScrolled(e.nativeEvent.contentOffset.y > PLAYING_CARD_HEIGHT)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        ListHeaderComponent={
          <View style={styles.controls}>
            <NowPlayingCard />
            {playerError && <Text style={[styles.status, { color: colors.danger }]}>{playerError}</Text>}
            {!empty && (
              <>
                <SearchField label="Search music" value={query} onChangeText={setQuery} placeholder="Songs, artists or albums" />
                <Segmented options={TABS} value={tab} onChange={setTab} />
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
              <View style={[styles.playRow, { backgroundColor: colors.surface }]}>
                <Text style={[styles.count, { color: colors.text }]}>
                  {tracks.length} {tracks.length === 1 ? 'song' : 'songs'}
                </Text>
                <Pressable
                  onPress={() => playTracks(tracks, { shuffle: true, startAt: Math.floor(Math.random() * tracks.length) })}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.shuffle, { backgroundColor: colors.accentSoft }, pressed && { opacity: 0.7 }]}>
                  <Icon name="shuffle" size={18} color={colors.accent} />
                  <Text style={[styles.shuffleText, { color: colors.text }]}>Shuffle all</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          empty ? (
            <EmptyState
              icon="music"
              title="No music yet"
              message={
                isWeb
                  ? 'The web preview can’t read a phone’s music. Import an audio file to try the player.'
                  : 'Nova plays the songs on this phone and audio files you import.'
              }>
              <View style={styles.emptyButtons}>
                {!isWeb && <Button title="Find songs on this phone" icon="search" onPress={scan} loading={busy === 'scan'} />}
                <Button title="Import audio files" icon="download" variant={isWeb ? 'primary' : 'secondary'} onPress={importFiles} loading={busy === 'import'} />
              </View>
            </EmptyState>
          ) : tracks ? (
            <Text style={[styles.empty, { color: colors.textSecondary }]}>Nothing matches.</Text>
          ) : undefined
        }
        renderItem={({ item, index }) =>
          item.kind === 'track' ? (
            <TrackRow
              track={item.track}
              current={item.track.uri === currentUri}
              last={index === items.length - 1}
              onPress={() => playTracks(tracks ?? [], { startAt: item.index })}
              onLongPress={item.track.source === 'imported' ? () => remove(item.track) : undefined}
            />
          ) : item.kind === 'artist' ? (
            <GroupRow
              icon="artist"
              first={index === 0}
              last={index === items.length - 1}
              title={item.artist.name ?? 'Unknown artist'}
              subtitle={`${item.artist.trackCount} ${item.artist.trackCount === 1 ? 'song' : 'songs'}`}
              onPress={() => openCollection('artist', item.artist.name)}
            />
          ) : (
            <GroupRow
              icon="album"
              first={index === 0}
              last={index === items.length - 1}
              title={item.album.name ?? 'Unknown album'}
              subtitle={[item.album.artist, `${item.album.trackCount} ${item.album.trackCount === 1 ? 'song' : 'songs'}`].filter(Boolean).join(' · ')}
              onPress={() => openCollection('album', item.album.name)}
            />
          )
        }
      />
      {scrolled && (
        <View style={[styles.miniPlayer, { bottom: tabBarSpace + Spacing.sm }]}>
          <MiniPlayer />
        </View>
      )}
    </SafeAreaView>
  );
}

function GroupRow({
  icon,
  title,
  subtitle,
  first,
  last,
  onPress,
}: {
  icon: 'artist' | 'album';
  title: string;
  subtitle: string;
  first: boolean;
  last: boolean;
  onPress: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}
      style={({ pressed }) => [
        styles.group,
        { backgroundColor: pressed ? colors.surfaceStrong : colors.surface },
        first && styles.first,
        last && styles.last,
      ]}>
      <IconTile icon={icon} size={46} />
      <View style={styles.groupText}>
        <Text style={[styles.groupTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[styles.groupSubtitle, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Icon name="chevronRight" size={18} color={colors.textTertiary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  list: { ...PageWidth, paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm },
  controls: { gap: Spacing.md },
  status: { fontSize: 14, lineHeight: 20, paddingHorizontal: Spacing.xs, paddingBottom: Spacing.xs },
  playRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingLeft: Spacing.lg, paddingRight: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.xs },
  count: { fontSize: 15, fontWeight: '600' },
  shuffle: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: Radius.pill, paddingHorizontal: Spacing.lg, minHeight: 44 },
  shuffleText: { fontSize: 15, fontWeight: '600' },
  miniPlayer: { position: 'absolute', left: Spacing.lg, right: Spacing.lg },
  emptyButtons: { gap: Spacing.sm, alignItems: 'stretch' },
  empty: { textAlign: 'center', marginTop: Spacing.xl, fontSize: 16 },
  group: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: Spacing.sm },
  first: { borderTopLeftRadius: Radius.lg, borderTopRightRadius: Radius.lg, paddingTop: Spacing.lg, marginTop: Spacing.md },
  last: { borderBottomLeftRadius: Radius.lg, borderBottomRightRadius: Radius.lg, paddingBottom: Spacing.lg },
  groupText: { flex: 1, gap: 2 },
  groupTitle: { fontSize: 16, fontWeight: '600' },
  groupSubtitle: { fontSize: 14 },
});
