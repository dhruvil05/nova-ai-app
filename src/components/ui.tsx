import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  View,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { useHover } from '@/hooks/useHover';
import { noWebOutline, Radius, Spacing, Type, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text, TextInput } from './Text';

/** Shared building blocks: every screen is made from these so the app looks like one thing. */

/** A large screen title, used at the top of each tab: its own actions on the right, then Settings. */
export function TabHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.tabHeader}>
      <View style={styles.tabHeaderText}>
        <Text style={[Type.largeTitle, { color: colors.text }]} accessibilityRole="header">
          {title}
        </Text>
        {subtitle && <Text style={[Type.subhead, { color: colors.textSecondary }]}>{subtitle}</Text>}
      </View>
      <View style={styles.tabHeaderActions}>
        {children}
        <IconButton icon="settings" label="Settings" variant="tonal" onPress={() => router.push('/settings')} />
      </View>
    </View>
  );
}

/** The solid green card for the one thing that matters most on a page. Text on it is `onPrimary`; buttons use the lime variant. */
export function Hero({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[styles.hero, { backgroundColor: colors.primary }, style]}>{children}</View>;
}

/** A shortcut to a settings page that also says how things stand. The icon turns lime while the feature is on. */
export function Tile({ icon, title, state, on, onPress }: { icon: IconName; title: string; state: string; on?: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${state}`}
      style={({ pressed }) => [styles.tile, { backgroundColor: pressed ? colors.surfaceStrong : colors.surface }]}>
      <View style={[styles.tileIcon, { backgroundColor: on ? colors.lime : colors.accentSoft }]}>
        <Icon name={icon} size={21} color={on ? colors.ink : colors.accent} />
      </View>
      <View style={styles.tileText}>
        <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={1}>
          {title}
        </Text>
        <Text style={[Type.subhead, { color: colors.textSecondary }]} numberOfLines={1}>
          {state}
        </Text>
      </View>
    </Pressable>
  );
}

export function Section({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      {title && (
        <Text style={[Type.label, styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">
          {title}
        </Text>
      )}
      <View style={[styles.sectionCard, { backgroundColor: colors.surface }]}>{children}</View>
      {footer && <Text style={[styles.footer, { color: colors.textSecondary }]}>{footer}</Text>}
    </View>
  );
}

/** A tinted circle holding an icon; red for destructive rows. */
export function IconTile({ icon, destructive, size = 38 }: { icon: IconName; destructive?: boolean; size?: number }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.iconTile,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: destructive ? colors.dangerSurface : colors.accentSoft },
      ]}>
      <Icon name={icon} size={Math.round(size * 0.52)} color={destructive ? colors.danger : colors.accent} />
    </View>
  );
}

interface RowProps {
  title: string;
  subtitle?: string;
  value?: string;
  icon?: IconName;
  selected?: boolean;
  destructive?: boolean;
  chevron?: boolean;
  onPress?: () => void;
  right?: ReactNode;
  first?: boolean;
  /** Shows all of a long title, such as a memory. */
  wrap?: boolean;
  /** For a row that opens more options below it: whether they're showing. */
  expanded?: boolean;
}

export function Row({ title, subtitle, value, icon, selected, destructive, chevron, onPress, right, first, wrap, expanded }: RowProps) {
  const colors = useColors();
  const tint = destructive ? colors.danger : colors.text;
  // `right` sits beside the pressable area, not inside it, so it can hold its own buttons.
  return (
    <View style={styles.rowOuter}>
      {!first && <View style={[styles.divider, { left: icon ? 66 : Spacing.lg, backgroundColor: colors.border }]} />}
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityState={selected !== undefined || expanded !== undefined ? { selected, expanded } : undefined}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceStrong }]}>
        {icon && <IconTile icon={icon} destructive={destructive} />}
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: tint }]} numberOfLines={wrap ? undefined : 2}>
            {title}
          </Text>
          {subtitle && (
            <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]} numberOfLines={3}>
              {subtitle}
            </Text>
          )}
        </View>
        {value && (
          <Text style={[styles.rowValue, { color: colors.textSecondary }]} numberOfLines={1}>
            {value}
          </Text>
        )}
        {selected && (
          <View style={[styles.check, { backgroundColor: colors.primary }]}>
            <Icon name="check" size={14} color={colors.onPrimary} />
          </View>
        )}
        {expanded !== undefined ? (
          <Icon name={expanded ? 'chevronUp' : 'chevronDown'} size={20} color={colors.textTertiary} />
        ) : (
          chevron && <Icon name="chevronRight" size={20} color={colors.textTertiary} />
        )}
      </Pressable>
      {right && <View style={styles.rowRight}>{right}</View>}
    </View>
  );
}

export function Field({
  label,
  hint,
  right,
  ...input
}: TextInputProps & { label: string; hint?: string; right?: ReactNode }) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  const { hovered, hoverProps } = useHover();
  const borderColor = focused ? colors.accent : hovered ? colors.borderStrong : colors.border;
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, { color: colors.textSecondary }]}>{label}</Text>
      <View
        {...hoverProps}
        style={[
          styles.fieldBox,
          { backgroundColor: colors.surface, borderColor },
        ]}>
        <TextInput
          placeholderTextColor={colors.textTertiary}
          autoCapitalize="none"
          autoCorrect={false}
          {...input}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={[styles.fieldInput, input.multiline && styles.fieldMultiline, noWebOutline, { color: colors.text }]}
          accessibilityLabel={label}
        />
        {right}
      </View>
      {hint && <Text style={[styles.hint, { color: colors.textSecondary }]}>{hint}</Text>}
    </View>
  );
}

/** A rounded search box with a magnifier and a clear button. */
export function SearchField({
  label,
  value,
  onChangeText,
  placeholder,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
}) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={[
        styles.search,
        { backgroundColor: colors.surface, borderColor: focused ? colors.accent : colors.surface },
      ]}>
      <Icon name="search" size={18} color={colors.textTertiary} />
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={label}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.searchInput, noWebOutline, { color: colors.text }]}
      />
      {value ? (
        <Pressable
          onPress={() => onChangeText('')}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          style={[styles.searchClear, { backgroundColor: colors.surfaceStrong }]}>
          <Icon name="close" size={14} color={colors.textSecondary} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function Button({
  title,
  onPress,
  variant = 'primary',
  loading,
  disabled,
  icon,
  small,
  accessibilityLabel,
}: {
  title: string;
  onPress: () => void;
  /** lime and onHero are for buttons on a green Hero card. */
  variant?: 'primary' | 'secondary' | 'danger' | 'lime' | 'onHero';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
  small?: boolean;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const [background, foreground] = {
    primary: [colors.primary, colors.onPrimary],
    secondary: [colors.accentSoft, colors.text],
    danger: [colors.dangerSurface, colors.danger],
    lime: [colors.lime, colors.ink],
    onHero: ['rgba(255, 255, 255, 0.14)', colors.onPrimary],
  }[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      hitSlop={small ? 4 : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        small && styles.buttonSmall,
        { backgroundColor: background, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        pressed && { transform: [{ scale: 0.98 }] },
      ]}>
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          {icon && <Icon name={icon} size={18} color={foreground} />}
          <Text style={[styles.buttonText, small && styles.buttonTextSmall, { color: foreground }]} numberOfLines={2}>
            {title}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/** One choice out of two to four, side by side: filters, tabs inside a page, Low / Medium / High. */
export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { value: T; label: string }[];
  /** null when none of the options is the current one. */
  value: T | null;
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View style={[styles.segments, { backgroundColor: colors.accentSoft }]}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            onPress={() => onChange(option.value)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={({ pressed }) => [styles.segment, selected && { backgroundColor: colors.primary }, pressed && !selected && { opacity: 0.6 }]}>
            <Text style={[styles.segmentText, { color: selected ? colors.onPrimary : colors.text }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A pill for picking one option when there are too many for a Segmented control. */
export function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => [
        styles.chip,
        selected
          ? { backgroundColor: colors.primary }
          : { backgroundColor: colors.surface },
        pressed && { opacity: 0.8 },
      ]}>
      <Text style={[styles.chipText, { color: selected ? colors.onPrimary : colors.text }]}>{label}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  color,
  variant = 'plain',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  color?: string;
  /** plain: bare icon. tonal: round button on the page. filled: the page's main action. */
  variant?: 'plain' | 'tonal' | 'filled';
}) {
  const colors = useColors();
  const tint = color ?? (variant === 'filled' ? colors.onPrimary : colors.text);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.iconButton,
        variant === 'tonal' && { backgroundColor: colors.surface },
        variant === 'filled' && { backgroundColor: colors.primary },
        pressed && (variant === 'filled' ? { opacity: 0.8 } : { backgroundColor: colors.surfaceStrong }),
      ]}>
      <Icon name={icon} size={22} color={tint} />
    </Pressable>
  );
}

/** A friendly placeholder for an empty list: icon, title, text and an optional action. */
export function EmptyState({
  icon,
  title,
  message,
  children,
}: {
  icon: IconName;
  title: string;
  message?: string;
  children?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={styles.empty}>
      <View style={[styles.emptyIcon, { backgroundColor: colors.accentSoft }]}>
        <Icon name={icon} size={32} color={colors.accent} />
      </View>
      <Text style={[Type.title, styles.center, { color: colors.text }]}>{title}</Text>
      {message && <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{message}</Text>}
      {children && <View style={styles.emptyAction}>{children}</View>}
    </View>
  );
}

/** An on/off switch. `onHero` is for the green Hero card, where it turns lime. */
export function Toggle({ onHero, ...props }: SwitchProps & { onHero?: boolean }) {
  const colors = useColors();
  const off = onHero ? 'rgba(255, 255, 255, 0.3)' : colors.borderStrong;
  const thumb = onHero && props.value ? colors.ink : '#FFFFFF';
  return (
    <Switch
      trackColor={{ false: off, true: onHero ? colors.lime : colors.primary }}
      thumbColor={thumb}
      {...(process.env.EXPO_OS === 'web' ? { activeThumbColor: thumb } : {})}
      ios_backgroundColor={off}
      {...props}
    />
  );
}

/** A small rounded label, e.g. a file kind or "Private". */
export function Badge({ label, icon, tone = 'neutral' }: { label: string; icon?: IconName; tone?: 'neutral' | 'accent' | 'danger' }) {
  const colors = useColors();
  const [background, foreground] =
    tone === 'accent'
      ? [colors.accentSoft, colors.accent]
      : tone === 'danger'
        ? [colors.dangerSurface, colors.danger]
        : [colors.surfaceStrong, colors.textSecondary];
  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      {icon && <Icon name={icon} size={12} color={foreground} />}
      <Text style={[styles.badgeText, { color: foreground }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tabHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
  tabHeaderText: { flex: 1, gap: 2 },
  tabHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  hero: { borderRadius: Radius.xl, padding: 20, gap: Spacing.lg },
  tile: { flexGrow: 1, flexBasis: '47%', minWidth: 140, borderRadius: Radius.lg, padding: Spacing.lg, gap: 14 },
  tileIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  tileText: { gap: 2 },
  tileTitle: { fontSize: 16, fontWeight: '600' },
  section: { gap: 10 },
  sectionTitle: { marginLeft: Spacing.xs },
  sectionCard: { borderRadius: Radius.lg, overflow: 'hidden' },
  footer: { fontSize: 14, lineHeight: 20, marginHorizontal: Spacing.xs },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  rowOuter: { flexDirection: 'row', alignItems: 'center' },
  divider: { position: 'absolute', top: 0, right: 0, height: 1 },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: 13, minHeight: 60 },
  rowRight: { paddingRight: Spacing.md },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, lineHeight: 21, fontWeight: '600' },
  rowSubtitle: { fontSize: 14, lineHeight: 19 },
  rowValue: { fontSize: 15, maxWidth: '50%' },
  check: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  fieldWrap: { gap: 6 },
  label: { fontSize: 14, fontWeight: '600', marginLeft: Spacing.xs },
  fieldBox: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, borderWidth: 1.5, paddingRight: Spacing.xs },
  fieldInput: { flex: 1, fontSize: 16, paddingHorizontal: Spacing.lg, paddingVertical: 13 },
  fieldMultiline: { minHeight: 112, lineHeight: 23, textAlignVertical: 'top' },
  hint: { fontSize: 14, lineHeight: 19, marginHorizontal: Spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.pill, borderWidth: 1.5, paddingLeft: Spacing.lg, paddingRight: Spacing.sm, minHeight: 50 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 12 },
  searchClear: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  button: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, minHeight: 52, paddingVertical: 12, paddingHorizontal: Spacing.xl },
  buttonSmall: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 18 },
  buttonText: { fontSize: 16, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  buttonTextSmall: { fontSize: 15 },
  segments: { flexDirection: 'row', borderRadius: Radius.pill, padding: 4 },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.pill, minHeight: 40, paddingHorizontal: Spacing.sm },
  segmentText: { fontSize: 15, fontWeight: '600' },
  chip: { borderRadius: Radius.pill, paddingHorizontal: 18, paddingVertical: 10, minHeight: 42, justifyContent: 'center' },
  chipText: { fontSize: 15, fontWeight: '600' },
  iconButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: Spacing.md, marginTop: Spacing.xxl, paddingHorizontal: Spacing.xl },
  emptyIcon: { width: 76, height: 76, borderRadius: 38, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.xs },
  center: { textAlign: 'center' },
  emptyText: { fontSize: 16, lineHeight: 23, textAlign: 'center', maxWidth: 340 },
  emptyAction: { marginTop: Spacing.sm, alignSelf: 'stretch', alignItems: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.pill, paddingHorizontal: 10, paddingVertical: 4 },
  badgeText: { fontSize: 12, fontWeight: '600' },
});
