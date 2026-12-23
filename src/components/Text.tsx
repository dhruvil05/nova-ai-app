import type { ComponentProps } from 'react';
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput } from 'react-native';

import { FONT } from '@/theme';

/**
 * React Native's Text and TextInput in the app's font. Use these instead of
 * the ones from 'react-native'; a style can still choose another font (code).
 */
export function Text({ style, ...props }: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[styles.font, style]} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={[styles.font, style]} />;
}

const styles = StyleSheet.create({ font: { fontFamily: FONT } });
