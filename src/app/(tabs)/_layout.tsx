import { Tabs } from 'expo-router';

import { Icon } from '@/components/Icon';
import { useColors } from '@/theme';

export default function TabLayout() {
  const colors = useColors();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textSecondary,
        tabBarStyle: { backgroundColor: colors.background, borderTopColor: colors.border },
        tabBarHideOnKeyboard: true,
      }}>
      <Tabs.Screen
        name="index"
        options={{ title: 'AI', tabBarIcon: ({ color }) => <Icon name="sparkles" size={24} color={String(color)} /> }}
      />
      <Tabs.Screen
        name="notes"
        options={{ title: 'Notes', tabBarIcon: ({ color }) => <Icon name="notes" size={24} color={String(color)} /> }}
      />
      <Tabs.Screen
        name="music"
        options={{ title: 'Music', tabBarIcon: ({ color }) => <Icon name="music" size={24} color={String(color)} /> }}
      />
      <Tabs.Screen
        name="files"
        options={{ title: 'Files', tabBarIcon: ({ color }) => <Icon name="folder" size={24} color={String(color)} /> }}
      />
    </Tabs>
  );
}
