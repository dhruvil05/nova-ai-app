import { useColorScheme, type TextStyle } from 'react-native';

export const Colors = {
  light: {
    accent: '#7158F5',
    /** Tinted background behind accent icons and selected items. */
    accentSoft: '#EFEBFF',
    onAccent: '#ffffff',
    text: '#14141F',
    textSecondary: '#5F6070',
    textTertiary: '#9A9BA8',
    background: '#F6F6FA',
    surface: '#FFFFFF',
    surfaceStrong: '#EEEEF4',
    border: '#E7E7EE',
    /** Border of a hovered input. */
    borderStrong: '#C4C4D0',
    userBubble: '#7158F5',
    userBubbleText: '#ffffff',
    danger: '#DC3545',
    dangerSurface: '#FDEDEE',
    success: '#16A34A',
    successSurface: '#E8F7EE',
    warning: '#D97706',
    /** Soft lift under cards. */
    shadow: '0px 1px 2px rgba(20, 20, 50, 0.04), 0px 6px 20px rgba(20, 20, 50, 0.06)',
    /** Stronger lift under floating things (composer, mini player, dialogs). */
    shadowStrong: '0px 8px 30px rgba(20, 20, 50, 0.14)',
  },
  dark: {
    accent: '#9D8BFF',
    accentSoft: '#241F3F',
    onAccent: '#ffffff',
    text: '#F3F3F7',
    textSecondary: '#A4A5B2',
    textTertiary: '#6E6F7C',
    background: '#0B0B10',
    surface: '#16161E',
    surfaceStrong: '#22222C',
    border: '#272731',
    borderStrong: '#454552',
    userBubble: '#6A4FF0',
    userBubbleText: '#ffffff',
    danger: '#FF6B70',
    dangerSurface: '#351518',
    success: '#4ADE80',
    successSurface: '#12291B',
    warning: '#FBBF24',
    shadow: '0px 0px 0px 1px rgba(255, 255, 255, 0.04)',
    shadowStrong: '0px 10px 30px rgba(0, 0, 0, 0.55)',
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };

export function useColors(): ThemeColors {
  return Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** Brand gradient for primary buttons, the send button and hero icons. */
export const Gradient = 'linear-gradient(135deg, #8B6CFF 0%, #5B4CF0 100%)';
/** The gradient as a style, over a solid accent for anywhere gradients aren't drawn. */
export const GradientFill = { backgroundColor: '#7158F5', backgroundImage: Gradient } as const;

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;

/** Type scale; colours come from the theme at the call site. */
export const Type = {
  largeTitle: { fontSize: 32, fontWeight: '800', letterSpacing: -0.8 },
  title: { fontSize: 22, fontWeight: '700', letterSpacing: -0.4 },
  headline: { fontSize: 17, fontWeight: '600', letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22 },
  subhead: { fontSize: 14, lineHeight: 19 },
  caption: { fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
} as const satisfies Record<string, TextStyle>;

/** Removes the browser's own focus ring on web, where inputs draw their own focus state. */
// Chrome's default `auto` focus ring ignores width and colour, so switch to a zero-width solid outline.
export const noWebOutline = process.env.EXPO_OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as const) : {};
