import type { BottomTabBarProps } from 'expo-router/js-tabs';
import { Pressable, StyleSheet, View } from 'react-native';

import { TAB_BAR_HEIGHT, useKeyboardShown, useTabBarOffset } from '@/hooks/useTabBarSpace';
import { useColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

const TAB_ICONS: Record<string, IconName> = { index: 'sparkles', notes: 'notes', music: 'music', files: 'folder' };

/** The dark pill at the bottom of the tabs. The open tab is lime with its name; the others show their icon. */
export function FloatingTabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const colors = useColors();
  const bottom = useTabBarOffset();
  // Out of the way while typing.
  if (useKeyboardShown()) return null;

  return (
    <View style={[styles.wrap, { bottom }]}>
      <View style={[styles.bar, { backgroundColor: colors.nav, boxShadow: colors.shadowStrong }]} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const focused = index === state.index;
          const title = descriptors[route.key].options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              onPress={() => {
                const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
                if (!focused && !event.defaultPrevented) navigateToTab(route.key);
              }}
              onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={title}
              style={({ pressed }) => [styles.tab, focused && [styles.open, { backgroundColor: colors.lime }], pressed && styles.pressed]}>
              <Icon name={TAB_ICONS[route.name] ?? 'sparkles'} size={22} color={focused ? colors.ink : colors.navMuted} />
              {focused && (
                <Text style={[styles.label, { color: colors.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
                  {title}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Touches beside the bar reach the screen behind it.
  wrap: { position: 'absolute', left: 0, right: 0, alignItems: 'center', pointerEvents: 'box-none' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 2, height: TAB_BAR_HEIGHT, borderRadius: TAB_BAR_HEIGHT / 2, padding: 6 },
  tab: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 52, minWidth: 58, borderRadius: 26 },
  open: { paddingHorizontal: 22 },
  pressed: { opacity: 0.7 },
  label: { fontSize: 15, fontWeight: '600' },
});
