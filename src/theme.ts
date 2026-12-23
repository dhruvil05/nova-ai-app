import { useColorScheme, type TextStyle } from 'react-native';

export const Colors = {
  light: {
    /** Page background. */
    background: '#EAF0EC',
    /** Cards, inputs and raised round buttons. */
    surface: '#FFFFFF',
    /** Pressed cards, progress tracks and code. */
    surfaceStrong: '#E1EAE4',
    text: '#10201A',
    textSecondary: '#4F6158',
    textTertiary: '#667970',
    border: '#DDE7E1',
    /** Border of a hovered input, and switches that are off. */
    borderStrong: '#9DAEA5',
    /** Main fill: primary buttons, the hero card, your messages. */
    primary: '#0F5C46',
    onPrimary: '#FFFFFF',
    /** Quieter text on `primary`. */
    onPrimaryMuted: '#C3DDD2',
    /** Accent-coloured text and icons on the background, cards and `accentSoft`. */
    accent: '#0F5C46',
    /** Tint behind accent icons, segmented controls and secondary buttons. */
    accentSoft: '#D3E6DA',
    /** The highlight: what's on or open. Always with `ink` on top. */
    lime: '#C9F26B',
    ink: '#10201A',
    /** The floating tab bar. */
    nav: '#10201A',
    navMuted: '#B4C4BB',
    danger: '#B3372B',
    dangerSurface: '#FAE3DF',
    success: '#16794F',
    warning: '#855600',
    /** Lift under floating things only: tab bar, mini player, dialogs. Cards are flat. */
    shadowStrong: '0px 8px 24px rgba(16, 32, 26, 0.18)',
  },
  dark: {
    background: '#0B1310',
    surface: '#16211C',
    surfaceStrong: '#22302A',
    text: '#E9F2ED',
    textSecondary: '#9DB0A6',
    textTertiary: '#84968D',
    border: '#25342D',
    borderStrong: '#5B6C63',
    primary: '#1B6B53',
    onPrimary: '#FFFFFF',
    onPrimaryMuted: '#CFE6DC',
    accent: '#8FDDB8',
    accentSoft: '#21362D',
    lime: '#C9F26B',
    ink: '#10201A',
    nav: '#22302A',
    navMuted: '#B4C4BB',
    danger: '#FF9C8F',
    dangerSurface: '#3B1D19',
    success: '#8FDDB8',
    warning: '#F0C25B',
    shadowStrong: '0px 10px 30px rgba(0, 0, 0, 0.5)',
  },
} as const;

export type ThemeColors = { [K in keyof typeof Colors.light]: string };

export function useColors(): ThemeColors {
  return Colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}

/** The app's font, loaded in the root layout with weights 400 to 700. Text and TextInput from `@/components/Text` use it. */
export const FONT = 'Figtree';

export const Spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const Radius = { sm: 12, md: 16, lg: 22, xl: 26, pill: 999 } as const;

/** Keeps pages readable on tablets and in landscape: full width on a phone, a centred column on anything wider. */
export const PageWidth = { width: '100%', maxWidth: 680, alignSelf: 'center' } as const;

/** Type scale; colours come from the theme at the call site. */
export const Type = {
  largeTitle: { fontSize: 30, fontWeight: '700', letterSpacing: -0.6 },
  title: { fontSize: 24, fontWeight: '700', letterSpacing: -0.4 },
  headline: { fontSize: 17, fontWeight: '600', letterSpacing: -0.1 },
  body: { fontSize: 16, lineHeight: 23 },
  subhead: { fontSize: 14, lineHeight: 20 },
  /** The name above a group of rows. */
  label: { fontSize: 15, fontWeight: '600' },
} as const satisfies Record<string, TextStyle>;

/** Removes the browser's own focus ring on web, where inputs draw their own focus state. */
// Chrome's default `auto` focus ring ignores width and colour, so switch to a zero-width solid outline.
export const noWebOutline = process.env.EXPO_OS === 'web' ? ({ outlineStyle: 'solid', outlineWidth: 0 } as const) : {};
