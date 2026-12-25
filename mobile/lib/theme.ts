import type { TextStyle } from 'react-native'

// TwoTickets design tokens: Midnight Cinema background, Classic Cream text, Romantic Coral for the one loud
// action colour, Dreamy Lilac as its partner. Old names (lime, pink, cyan...) are kept so every component picks
// up the brand without edits: "lime" is now the primary (coral) colour and "onLime" the dark text that sits on it.
export const brand = {
  midnight: '#17151D',
  coral: '#FF715B',
  cream: '#F7EBDD',
  lilac: '#AC9BEE'
}

export const colors = {
  bg: brand.midnight,
  bgElevated: '#1E1B25',
  card: '#24212C',
  cardHigh: '#2D2937',
  cardGlass: 'rgba(36, 33, 44, 0.9)',
  border: 'rgba(247, 235, 221, 0.09)',
  borderStrong: 'rgba(247, 235, 221, 0.18)',
  text: brand.cream,
  soft: '#E4D8CB',
  muted: '#B4A9A6',
  faint: '#A0959A', // 4.8:1 or better on every surface (WCAG AA for small text)

  lime: brand.coral, // primary actions; always with dark text (onLime)
  onLime: brand.midnight,
  pink: brand.coral, // like / love
  violet: '#A08FEC', // 4.8:1 on its own tint, where the chips with film names stand
  cyan: brand.lilac, // "haven't seen"
  orange: '#FF9F5B', // streaks
  red: '#FF6B81', // nope / danger
  green: '#5FD3A0',
  gold: '#FFC857',

  accent: brand.coral,
  peach: '#FFB59E',
  purple: brand.lilac,
  highlight: '#FFC857',
  error: '#FF6B81'
}

export const gradients = {
  brand: [brand.coral, brand.lilac] as const,
  love: [brand.coral, '#FF9F5B'] as const,
  night: ['#2D2937', brand.midnight] as const,
  violet: [brand.lilac, brand.coral] as const
}

// Space Grotesk for headlines, Inter for the interface, Fredoka for the playful brand moments: the wordmark and
// the welcome screen (all loaded in app/_layout.tsx).
export const fonts = {
  display: 'SpaceGrotesk_700Bold',
  bold: 'SpaceGrotesk_700Bold',
  semi: 'SpaceGrotesk_600SemiBold',
  medium: 'SpaceGrotesk_500Medium',
  body: 'Inter_400Regular',
  bodyMedium: 'Inter_500Medium',
  bodySemi: 'Inter_600SemiBold',
  bodyBold: 'Inter_700Bold',
  fun: 'Fredoka_700Bold',
  funSemi: 'Fredoka_600SemiBold'
}

// Never combine fontFamily with fontWeight: Android drops custom families when both are set.
export const type = {
  hero: { fontFamily: fonts.display, fontSize: 40, lineHeight: 44, letterSpacing: -1.2, color: colors.text },
  h1: { fontFamily: fonts.display, fontSize: 32, lineHeight: 36, letterSpacing: -1, color: colors.text },
  h2: { fontFamily: fonts.display, fontSize: 24, lineHeight: 28, letterSpacing: -0.5, color: colors.text },
  h3: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 23, letterSpacing: -0.2, color: colors.text },
  label: { fontFamily: fonts.semi, fontSize: 12, letterSpacing: 1.3, textTransform: 'uppercase', color: colors.muted },
  body: { fontFamily: fonts.body, fontSize: 15, lineHeight: 22, color: colors.soft },
  small: { fontFamily: fonts.body, fontSize: 13, lineHeight: 18, color: colors.muted },
  button: { fontFamily: fonts.bold, fontSize: 16, letterSpacing: -0.1 },
  number: { fontFamily: fonts.display, letterSpacing: -1, color: colors.text }
} satisfies Record<string, TextStyle>

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 }
export const radii = { sm: 12, md: 18, lg: 24, xl: 32, pill: 999 }
