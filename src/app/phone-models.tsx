import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { Badge, Button, IconButton, Row, Section, Toggle } from '@/components/ui';
import { createProvider, updateProvider } from '@/db/providersRepo';
import { getSetting, setSetting } from '@/db/settingsRepo';
import { confirm } from '@/lib/confirm';
import { downloadCheck, formatSize, importDeviceModel, RECOMMENDED, type RecommendedModel } from '@/services/deviceModels';
import { usePhoneModelsStore } from '@/store/phoneModelsStore';
import { useActiveProvider, useProviderStore } from '@/store/providerStore';
import { PageWidth, Radius, Spacing, Type, useColors } from '@/theme';

const ON_WEB = Platform.OS === 'web';

/** Download, choose and delete the model files Nova runs on the phone itself. */
export default function PhoneModelsScreen() {
  const db = useSQLiteContext();
  const colors = useColors();
  const { files, downloads, refresh, download, pause, resume, cancel, remove } = usePhoneModelsStore();
  const active = useActiveProvider();
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [fallback, setFallback] = useState(false);
  const phoneProvider = useProviderStore((s) => s.providers.find((p) => p.kind === 'device' && p.model));

  useEffect(() => {
    void refresh();
    void getSetting(db, 'offline_fallback').then((v) => setFallback(v === '1'));
  }, [refresh, db]);

  const toggleFallback = (on: boolean) => {
    setFallback(on);
    void setSetting(db, 'offline_fallback', on ? '1' : null);
  };

  const inUse = (file: string) => active?.kind === 'device' && active.model === file;
  const others = files.filter((f) => !RECOMMENDED.some((m) => m.file === f.id));

  /** Makes the "On this phone" provider use this file, creating it the first time, and chats through it. */
  const use = async (file: string, label: string) => {
    const { providers, load, setActive } = useProviderStore.getState();
    const existing = providers.find((p) => p.kind === 'device');
    let id = existing?.id;
    if (id === undefined) {
      id = await createProvider(db, { name: 'On this phone', presetId: 'phone', kind: 'device', baseUrl: '', model: file });
    } else {
      await updateProvider(db, id, { model: file });
    }
    await load(db);
    await setActive(db, id);
    setMessage({ text: `Nova now answers with ${label}, on this phone. Switch back any time in Settings → Providers.` });
  };

  const start = async (model: RecommendedModel) => {
    setMessage(null);
    const check = await downloadCheck(model);
    if (check.error) return setMessage({ text: check.error, error: true });
    if (check.warning && !(await confirm('Download anyway?', check.warning, 'Download'))) return;
    await download(model.file);
  };

  const del = async (file: string, label: string) => {
    if (!(await confirm('Delete model?', `${label} is removed from this phone. You can download or import it again later.`, 'Delete'))) return;
    await remove(file);
    if (inUse(file)) setMessage({ text: 'The model in use was deleted. Choose another one, or another provider in Settings.' });
  };

  const importFile = async () => {
    setMessage(null);
    try {
      const name = await importDeviceModel();
      if (name) await refresh();
    } catch (error) {
      setMessage({ text: error instanceof Error ? error.message : String(error), error: true });
    }
  };

  return (
    <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Text style={[Type.body, { color: colors.textSecondary }]}>
        These models run on the phone itself: Nova works without internet and nothing you ask is sent anywhere. Replies are slower than online
        models, and the first one takes a while as the model loads.
      </Text>
      {ON_WEB && <Text style={[Type.body, { color: colors.warning }]}>Models on this phone work only in the Android app.</Text>}

      <Section title="Recommended" footer="Downloaded from Hugging Face. Keep Nova open until a download finishes.">
        {RECOMMENDED.map((model, i) => {
          const have = files.some((f) => f.id === model.file);
          const state = downloads[model.file];
          return (
            <View key={model.file} style={[styles.model, i > 0 && { borderTopWidth: 1, borderColor: colors.border }]}>
              <View style={styles.titleLine}>
                <Text style={[Type.headline, { color: colors.text, flex: 1 }]}>{model.title}</Text>
                {inUse(model.file) ? <Badge label="In use" tone="accent" /> : have && <Badge label="Downloaded" />}
              </View>
              <Text style={[Type.subhead, { color: colors.textSecondary }]}>
                {model.description} {formatSize(model.bytes)}.
              </Text>

              {state?.status === 'active' || state?.status === 'paused' ? (
                <View style={styles.progressBlock}>
                  <View style={[styles.track, { backgroundColor: colors.accentSoft }]}>
                    <View style={[styles.fill, { width: `${Math.round(state.fraction * 100)}%`, backgroundColor: colors.accent }]} />
                  </View>
                  <View style={styles.actions}>
                    <Text style={[Type.subhead, { color: colors.textSecondary, flex: 1 }]} accessibilityLiveRegion="polite">
                      {state.status === 'paused' ? 'Paused' : 'Downloading'} · {Math.round(state.fraction * 100)}% of {formatSize(model.bytes)}
                    </Text>
                    {state.status === 'active' ? (
                      <Button title="Pause" variant="secondary" small onPress={() => void pause(model.file)} />
                    ) : (
                      <Button title="Resume" variant="secondary" small onPress={() => void resume(model.file)} />
                    )}
                    <IconButton icon="close" label={`Cancel ${model.title} download`} color={colors.textSecondary} onPress={() => void cancel(model.file)} />
                  </View>
                </View>
              ) : have ? (
                <View style={styles.actions}>
                  {!inUse(model.file) && <Button title="Use" small onPress={() => void use(model.file, model.title)} />}
                  <IconButton icon="delete" label={`Delete ${model.title}`} color={colors.danger} onPress={() => void del(model.file, model.title)} />
                </View>
              ) : (
                <View style={styles.progressBlock}>
                  {state?.status === 'error' && <Text style={[Type.subhead, { color: colors.danger }]}>{state.error}</Text>}
                  <Button
                    title={state?.status === 'error' ? 'Try again' : `Download · ${formatSize(model.bytes)}`}
                    icon="download"
                    variant="secondary"
                    disabled={ON_WEB}
                    onPress={() => void start(model)}
                  />
                </View>
              )}
            </View>
          );
        })}
      </Section>

      <Section title="Your own models" footer="Any GGUF chat model you downloaded yourself, for example from huggingface.co. Small models (1–4B, Q4) work best.">
        {others.map((f, i) => (
          <Row
            key={f.id}
            first={i === 0}
            icon="thinking"
            title={f.name ?? f.id}
            selected={inUse(f.id)}
            onPress={() => void use(f.id, f.id)}
            right={<IconButton icon="delete" label={`Delete ${f.id}`} color={colors.danger} onPress={() => void del(f.id, f.id)} />}
          />
        ))}
        <Row first={others.length === 0} icon="add" title="Import a model file (.gguf)" onPress={() => void importFile()} />
      </Section>

      <Section
        title="No internet"
        footer={
          phoneProvider
            ? `When your online AI can't be reached, Nova answers with ${phoneProvider.model.replace(/\.gguf$/i, '')} instead.`
            : 'Download or import a model and tap Use first.'
        }>
        <Row
          first
          icon="sparkles"
          title="Use the phone model when offline"
          right={<Toggle value={fallback && !!phoneProvider} disabled={!phoneProvider} onValueChange={toggleFallback} accessibilityLabel="Use the phone model when offline" />}
        />
      </Section>

      {message && (
        <Text style={[Type.body, { color: message.error ? colors.danger : colors.textSecondary }]} accessibilityLiveRegion="polite">
          {message.text}
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...PageWidth, padding: Spacing.lg, gap: Spacing.xl, paddingBottom: Spacing.xxl },
  model: { padding: Spacing.lg, gap: Spacing.sm },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  progressBlock: { gap: Spacing.sm, marginTop: Spacing.xs },
  actions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xs },
  track: { height: 8, borderRadius: Radius.sm, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: Radius.sm },
});
