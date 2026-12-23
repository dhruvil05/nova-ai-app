import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { goBack } from '@/lib/navigation';
import { Spacing } from '@/theme';

import { IconButton } from './ui';

/** The round back button at the top left of every page opened from a tab. */
export function HeaderBack() {
  const router = useRouter();
  return (
    <View style={styles.wrap}>
      <IconButton icon="back" label="Back" variant="tonal" onPress={() => goBack(router)} />
    </View>
  );
}

// Android's header has its own margin at the edge; the web one has none.
const styles = StyleSheet.create({ wrap: { marginRight: Spacing.md, marginLeft: process.env.EXPO_OS === 'web' ? Spacing.lg : 0 } });
