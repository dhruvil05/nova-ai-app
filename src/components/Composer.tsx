import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { useHover } from '@/hooks/useHover';
import { MAX_IMAGES, pickImages, type ImageAttachment } from '@/services/attachments';
import { startDictation, type Dictation } from '@/services/dictation';
import { useVoiceStore } from '@/store/voiceStore';
import { GradientFill, noWebOutline, Radius, Spacing, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';

const LINE_HEIGHT = 22;
const PADDING_Y = 9;
const MIN_HEIGHT = LINE_HEIGHT + PADDING_Y * 2;
const MAX_HEIGHT = LINE_HEIGHT * 6 + PADDING_Y * 2;

interface Props {
  busy: boolean;
  disabled?: boolean;
  onSend: (text: string, images: ImageAttachment[]) => void;
  onStop: () => void;
  /** Text to start with, such as a message being edited. Read once, so give the Composer a new key to change it. */
  initialText?: string;
  /** Shows that sending will replace the user's last message, with a way to cancel. */
  editing?: boolean;
  onCancelEdit?: () => void;
}

export function Composer({ busy, disabled, onSend, onStop, initialText = '', editing, onCancelEdit }: Props) {
  const colors = useColors();
  const [text, setText] = useState(initialText);
  const [height, setHeight] = useState(MIN_HEIGHT);
  const [focused, setFocused] = useState(false);
  const [images, setImages] = useState<ImageAttachment[]>([]);
  // A problem to show above the box, such as a missing permission.
  const [notice, setNotice] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const dictation = useRef<Dictation | null>(null);
  // Each voice-typing session gets a number, so words arriving after Send or Stop are ignored.
  const session = useRef(0);
  const { hovered, hoverProps } = useHover();
  const canSend = !busy && !disabled && (text.trim().length > 0 || images.length > 0);
  // An edit changes the text only; the message keeps its photos.
  const canAttach = !disabled && !editing && images.length < MAX_IMAGES;

  // Stop listening when the composer goes away.
  useEffect(() => () => dictation.current?.abort(), []);

  const endDictation = () => {
    session.current++;
    dictation.current?.abort();
    dictation.current = null;
    setListening(false);
  };

  const send = () => {
    if (!canSend) return;
    if (listening) endDictation();
    onSend(text, images);
    setText('');
    setImages([]);
    setNotice(null);
    setHeight(MIN_HEIGHT);
  };

  const attach = async () => {
    setNotice(null);
    try {
      const picked = await pickImages(MAX_IMAGES - images.length);
      setImages((current) => [...current, ...picked].slice(0, MAX_IMAGES));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };

  const listen = async () => {
    setNotice(null);
    setListening(true);
    const id = ++session.current;
    const before = text.trim();
    try {
      dictation.current = await startDictation({
        language: useVoiceStore.getState().language,
        onText: (heard) => {
          if (session.current === id) setText([before, heard].filter(Boolean).join(' '));
        },
        onEnd: (error) => {
          if (session.current !== id) return;
          dictation.current = null;
          setListening(false);
          if (error) setNotice(error);
        },
      });
    } catch (error) {
      if (session.current === id) setListening(false);
      setNotice(error instanceof Error ? error.message : String(error));
    }
  };

  // The round button: stop the reply, stop listening, send, or start voice typing.
  const mode = busy ? 'stop' : listening ? 'listening' : canSend || editing || disabled ? 'send' : 'mic';

  const borderColor = focused ? colors.accent : hovered && !disabled ? colors.borderStrong : colors.border;

  return (
    <View style={[styles.bar, { backgroundColor: colors.background }]}>
      {editing && (
        <View style={styles.editBar}>
          <Icon name="edit" size={14} color={colors.textSecondary} />
          <Text style={[styles.editText, { color: colors.textSecondary }]}>Editing your message</Text>
          <Pressable onPress={onCancelEdit} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel editing">
            <Text style={[styles.editCancel, { color: colors.accent }]}>Cancel</Text>
          </Pressable>
        </View>
      )}
      {images.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {images.map((image, i) => (
            <View key={image.uri}>
              <Image source={{ uri: image.uri }} style={[styles.thumb, { backgroundColor: colors.surfaceStrong }]} contentFit="cover" />
              <Pressable
                onPress={() => setImages((current) => current.filter((_, j) => j !== i))}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={`Remove photo ${i + 1}`}
                style={[styles.removeThumb, { backgroundColor: colors.text }]}>
                <Icon name="close" size={12} color={colors.background} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
      {notice && <Text style={[styles.notice, { color: colors.danger }]}>{notice}</Text>}
      <View
        {...hoverProps}
        style={[
          styles.field,
          { backgroundColor: colors.surface, borderColor, boxShadow: colors.shadowStrong },
          focused && { borderColor: colors.accent },
          disabled && styles.disabled,
        ]}>
        {!editing && (
          <Pressable
            onPress={attach}
            disabled={!canAttach}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={images.length ? `Attach more photos (${images.length} of ${MAX_IMAGES})` : 'Attach photos'}
            style={({ pressed }) => [styles.attach, { opacity: !canAttach ? 0.4 : pressed ? 0.6 : 1 }]}>
            <Icon name="image" size={22} color={colors.textSecondary} />
          </Pressable>
        )}
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={listening ? 'Listening…' : 'Message Nova'}
          placeholderTextColor={colors.textTertiary}
          multiline
          editable={!disabled}
          autoFocus={editing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          // Grow with the text, up to six lines, then scroll.
          onContentSizeChange={(e) =>
            setHeight(Math.min(MAX_HEIGHT, Math.max(MIN_HEIGHT, Math.ceil(e.nativeEvent.contentSize.height))))
          }
          onKeyPress={(e) => {
            // On web, Enter sends and Shift+Enter adds a line.
            const native = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (native.key === 'Enter' && !native.shiftKey && process.env.EXPO_OS === 'web') {
              e.preventDefault();
              send();
            }
          }}
          style={[styles.input, noWebOutline, { color: colors.text, height }]}
          accessibilityLabel="Message"
        />
        <RoundButton
          mode={mode}
          active={mode !== 'send' || canSend}
          onPress={{ stop: onStop, listening: () => (dictation.current ? dictation.current.stop() : endDictation()), send, mic: listen }[mode]}
        />
      </View>
    </View>
  );
}

type Mode = 'stop' | 'listening' | 'send' | 'mic';

const BUTTON: Record<Mode, { icon: IconName; label: string }> = {
  stop: { icon: 'stop', label: 'Stop reply' },
  listening: { icon: 'mic', label: 'Stop voice typing' },
  send: { icon: 'send', label: 'Send message' },
  mic: { icon: 'mic', label: 'Voice typing' },
};

function RoundButton({ mode, active, onPress }: { mode: Mode; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const [hovered, setHovered] = useState(false);
  const brand = mode === 'listening' || (mode === 'send' && active);
  const background = mode === 'stop' ? colors.text : brand ? colors.accent : colors.surfaceStrong;
  const color = mode === 'stop' ? colors.background : brand ? colors.onAccent : colors.textSecondary;
  const { icon, label } = BUTTON[mode];

  return (
    <Pressable
      onPress={onPress}
      disabled={!active}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: active && hovered ? 0.85 : 1 },
        brand && { ...GradientFill, boxShadow: '0px 4px 12px rgba(113, 88, 245, 0.4)' },
        active && pressed && { transform: [{ scale: 0.9 }] },
      ]}>
      <Icon name={icon} size={mode === 'stop' ? 16 : 18} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.xs,
    paddingBottom: Spacing.md,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.sm,
    borderRadius: 26,
    borderWidth: 1,
    paddingLeft: Spacing.sm,
    paddingRight: 6,
    paddingVertical: 6,
  },
  disabled: { opacity: 0.6 },
  attach: { width: 34, height: 36, marginBottom: (MIN_HEIGHT - 36) / 2, alignItems: 'center', justifyContent: 'center' },
  thumbs: { gap: Spacing.sm, paddingHorizontal: Spacing.xs, paddingTop: 6, paddingBottom: Spacing.sm },
  thumb: { width: 64, height: 64, borderRadius: Radius.md },
  removeThumb: { position: 'absolute', top: -6, right: -6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  notice: { fontSize: 13, lineHeight: 18, paddingHorizontal: Spacing.sm, paddingBottom: Spacing.sm },
  editBar: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs, paddingHorizontal: Spacing.sm, paddingBottom: Spacing.sm },
  editText: { flex: 1, fontSize: 13 },
  editCancel: { fontSize: 13, fontWeight: '700' },
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: LINE_HEIGHT,
    paddingTop: PADDING_Y,
    paddingBottom: PADDING_Y,
    paddingHorizontal: 0,
    textAlignVertical: 'top',
  },
  button: {
    width: 36,
    height: 36,
    marginBottom: (MIN_HEIGHT - 36) / 2,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
