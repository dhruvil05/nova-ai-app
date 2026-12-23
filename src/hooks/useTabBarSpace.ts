import { useEffect, useState } from 'react';
import { Keyboard } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const TAB_BAR_HEIGHT = 64;

/** True while the on-screen keyboard is up. */
export function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const ios = process.env.EXPO_OS === 'ios';
    const show = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const hide = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
}

/** How far the floating tab bar sits above the bottom of the screen, clear of the phone's own navigation. */
export function useTabBarOffset() {
  return Math.max(16, useSafeAreaInsets().bottom + 8);
}

/** The space the floating tab bar covers at the bottom of a tab. Lists and pinned bars keep this much clear. */
export function useTabBarSpace() {
  return useTabBarOffset() + TAB_BAR_HEIGHT;
}
