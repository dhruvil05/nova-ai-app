import { useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type StyleProp,
  type SwitchProps,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';

import { useHover } from '@/hooks/useHover';
import { GradientFill, noWebOutline, Radius, Spacing, Type, useColors } from '@/theme';

import { Icon, type IconName } from './Icon';

/** Shared building blocks: every screen is made from these so the app looks like one thing. */

/** A large screen title with optional actions on the right, used at the top of each tab. */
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
      {children && <View style={styles.tabHeaderActions}>{children}</View>}
    </View>
  );
}

/** A raised white (or dark grey) card. Pressable when given `onPress`. */
export function Card({
  children,
  onPress,
  onLongPress,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const colors = useColors();
  const base = [styles.card, { backgroundColor: colors.surface, boxShadow: colors.shadow }];
  if (!onPress && !onLongPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [base, style, pressed && { backgroundColor: colors.surfaceStrong, transform: [{ scale: 0.985 }] }]}>
      {children}
    </Pressable>
  );
}

export function Section({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      {title && <Text style={[Type.caption, styles.sectionTitle, { color: colors.textSecondary }]}>{title}</Text>}
      <View style={[styles.sectionCard, { backgroundColor: colors.surface, boxShadow: colors.shadow }]}>{children}</View>
      {footer && <Text style={[styles.footer, { color: colors.textSecondary }]}>{footer}</Text>}
    </View>
  );
}

/** A rounded square holding an icon; tinted with the accent, or red for destructive rows. */
export function IconTile({ icon, destructive, size = 34 }: { icon: IconName; destructive?: boolean; size?: number }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.iconTile,
        { width: size, height: size, borderRadius: size * 0.3, backgroundColor: destructive ? colors.dangerSurface : colors.accentSoft },
      ]}>
      <Icon name={icon} size={size * 0.56} color={destructive ? colors.danger : colors.accent} />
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
}

export function Row({ title, subtitle, value, icon, selected, destructive, chevron, onPress, right, first }: RowProps) {
  const colors = useColors();
  const tint = destructive ? colors.danger : colors.text;
  // `right` sits beside the pressable area, not inside it, so it can hold its own buttons.
  return (
    <View style={styles.rowOuter}>
      {!first && <View style={[styles.divider, { left: icon ? 62 : Spacing.lg, backgroundColor: colors.border }]} />}
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityState={selected !== undefined ? { selected } : undefined}
        style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surfaceStrong }]}>
        {icon && <IconTile icon={icon} destructive={destructive} />}
        <View style={styles.rowText}>
          <Text style={[styles.rowTitle, { color: tint }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle && (
            <Text style={[styles.rowSubtitle, { color: colors.textSecondary }]} numberOfLines={2}>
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
          <View style={[styles.check, { backgroundColor: colors.accent }]}>
            <Icon name="check" size={14} color={colors.onAccent} />
          </View>
        )}
        {chevron && <Icon name="chevronRight" size={18} color={colors.textTertiary} />}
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
          focused && { boxShadow: `0px 0px 0px 4px ${colors.accentSoft}` },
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
        { backgroundColor: colors.surface, borderColor: focused ? colors.accent : colors.border },
        focused && { boxShadow: `0px 0px 0px 4px ${colors.accentSoft}` },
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
}: {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger';
  loading?: boolean;
  disabled?: boolean;
  icon?: IconName;
}) {
  const colors = useColors();
  const primary = variant === 'primary';
  const background = primary ? colors.accent : variant === 'danger' ? colors.dangerSurface : colors.surface;
  const foreground = primary ? colors.onAccent : variant === 'danger' ? colors.danger : colors.text;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, opacity: disabled ? 0.45 : 1 },
        primary
          ? { ...GradientFill, boxShadow: disabled ? undefined : '0px 6px 18px rgba(113, 88, 245, 0.35)' }
          : variant === 'secondary' && { borderWidth: 1, borderColor: colors.border },
        pressed && { transform: [{ scale: 0.97 }], opacity: 0.9 },
      ]}>
      {loading ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <>
          {icon && <Icon name={icon} size={18} color={foreground} />}
          <Text style={[styles.buttonText, { color: foreground }]}>{title}</Text>
        </>
      )}
    </Pressable>
  );
}

/** A pill for picking one option from a short list. */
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
          ? { backgroundColor: colors.text, borderColor: colors.text }
          : { backgroundColor: colors.surface, borderColor: colors.border },
        pressed && { opacity: 0.8 },
      ]}>
      <Text style={[styles.chipText, { color: selected ? colors.background : colors.textSecondary }]}>{label}</Text>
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
  /** plain: bare icon. tonal: raised round button. filled: brand gradient. */
  variant?: 'plain' | 'tonal' | 'filled';
}) {
  const colors = useColors();
  const tint = color ?? (variant === 'filled' ? colors.onAccent : colors.text);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.iconButton,
        variant === 'tonal' && { backgroundColor: colors.surface, boxShadow: colors.shadow },
        variant === 'filled' && {
          ...GradientFill,
          boxShadow: '0px 4px 14px rgba(113, 88, 245, 0.35)',
        },
        pressed && (variant === 'plain' ? { backgroundColor: colors.surfaceStrong } : { transform: [{ scale: 0.92 }] }),
      ]}>
      <Icon name={icon} size={variant === 'plain' ? 22 : 20} color={tint} />
    </Pressable>
  );
}

/** A friendly placeholder for an empty list: gradient icon, title, text and an optional action. */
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
      <View style={[styles.emptyGlow, { backgroundColor: colors.accentSoft }]}>
        <View style={[styles.emptyIcon, { ...GradientFill }]}>
          <Icon name={icon} size={30} color="#ffffff" />
        </View>
      </View>
      <Text style={[Type.title, styles.center, { color: colors.text }]}>{title}</Text>
      {message && <Text style={[styles.emptyText, { color: colors.textSecondary }]}>{message}</Text>}
      {children && <View style={styles.emptyAction}>{children}</View>}
    </View>
  );
}

/** An on/off switch in the brand colours. */
export function Toggle(props: SwitchProps) {
  const colors = useColors();
  return (
    <Switch
      trackColor={{ false: colors.borderStrong, true: colors.accent }}
      thumbColor="#ffffff"
      {...(process.env.EXPO_OS === 'web' ? { activeThumbColor: '#ffffff' } : {})}
      ios_backgroundColor={colors.borderStrong}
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
  tabHeader: { flexDirection: 'row', alignItems: 'center', paddingLeft: Spacing.xl - 4, paddingRight: Spacing.md, paddingTop: Spacing.md, paddingBottom: Spacing.sm, gap: Spacing.sm },
  tabHeaderText: { flex: 1, gap: 2 },
  tabHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  card: { borderRadius: Radius.lg, padding: Spacing.lg },
  section: { gap: Spacing.sm },
  sectionTitle: { marginLeft: Spacing.sm },
  sectionCard: { borderRadius: Radius.lg, overflow: 'hidden' },
  footer: { fontSize: 13, lineHeight: 18, marginHorizontal: Spacing.sm },
  iconTile: { alignItems: 'center', justifyContent: 'center' },
  rowOuter: { flexDirection: 'row', alignItems: 'center' },
  divider: { position: 'absolute', top: 0, right: 0, height: StyleSheet.hairlineWidth },
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingHorizontal: Spacing.lg, paddingVertical: 12, minHeight: 56 },
  rowRight: { paddingRight: Spacing.md },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '500' },
  rowSubtitle: { fontSize: 13, lineHeight: 18 },
  rowValue: { fontSize: 15, maxWidth: '50%' },
  check: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  fieldWrap: { gap: 6 },
  label: { fontSize: 13, fontWeight: '600', marginLeft: Spacing.xs },
  fieldBox: { flexDirection: 'row', alignItems: 'center', borderRadius: Radius.md, borderWidth: 1, paddingRight: Spacing.xs },
  fieldInput: { flex: 1, fontSize: 16, paddingHorizontal: Spacing.lg, paddingVertical: 13 },
  fieldMultiline: { minHeight: 112, lineHeight: 22, textAlignVertical: 'top' },
  hint: { fontSize: 13, lineHeight: 18, marginHorizontal: Spacing.xs },
  search: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, borderRadius: Radius.pill, borderWidth: 1, paddingLeft: Spacing.lg, paddingRight: Spacing.sm, minHeight: 48 },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 12 },
  searchClear: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  button: { flexDirection: 'row', gap: Spacing.sm, alignItems: 'center', justifyContent: 'center', borderRadius: Radius.md, minHeight: 52, paddingVertical: 14, paddingHorizontal: Spacing.xl },
  buttonText: { fontSize: 16, fontWeight: '600' },
  chip: { borderRadius: Radius.pill, borderWidth: 1, paddingHorizontal: 16, paddingVertical: 8, minHeight: 36, justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600' },
  iconButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', gap: Spacing.md, marginTop: Spacing.xxl, paddingHorizontal: Spacing.xl },
  emptyGlow: { width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm },
  emptyIcon: { width: 64, height: 64, borderRadius: 22, alignItems: 'center', justifyContent: 'center', boxShadow: '0px 8px 20px rgba(113, 88, 245, 0.4)' },
  center: { textAlign: 'center' },
  emptyText: { fontSize: 15, lineHeight: 22, textAlign: 'center', maxWidth: 320 },
  emptyAction: { marginTop: Spacing.sm, alignSelf: 'stretch', alignItems: 'center' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: Radius.pill, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
});
