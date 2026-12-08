import { Tabs } from 'expo-router';
import { View } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { useColors } from '@/theme';

/** The tab icon, with a soft accent pill behind it when its tab is open. */
function TabIcon({ name, color, focused }: { name: IconName; color: string; focused: boolean }) {
  const colors = useColors();
  return (
    <View
      style={{
        width: 56,
        height: 30,
        borderRadius: 15,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? colors.accentSoft : 'transparent',
      }}>
      <Icon name={name} size={22} color={color} />
    </View>
  );
}

function icon(name: IconName) {
  return function TabBarIcon({ color, focused }: { color: unknown; focused: boolean }) {
    return <TabIcon name={name} color={String(color)} focused={focused} />;
  };
}

export default function TabLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textTertiary,
        tabBarLabelStyle: { fontSize: 11, fontWeight: '600', marginTop: 2 },
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopWidth: 0,
          boxShadow: colors.shadowStrong,
          height: 68,
          paddingTop: 8,
        },
        sceneStyle: { backgroundColor: colors.background },
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen name="index" options={{ title: 'AI', tabBarIcon: icon('sparkles') }} />
      <Tabs.Screen name="notes" options={{ title: 'Notes', tabBarIcon: icon('notes') }} />
      <Tabs.Screen name="music" options={{ title: 'Music', tabBarIcon: icon('music') }} />
      <Tabs.Screen name="files" options={{ title: 'Files', tabBarIcon: icon('folder') }} />
    </Tabs>
  );
}
