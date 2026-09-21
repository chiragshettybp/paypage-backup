export const spacing = {
  0: '0',
  1: '0.25rem',   // 4px
  2: '0.5rem',    // 8px
  3: '0.75rem',   // 12px
  4: '1rem',      // 16px
  5: '1.25rem',   // 20px
  6: '1.5rem',    // 24px
  8: '2rem',      // 32px
  10: '2.5rem',   // 40px
  12: '3rem',     // 48px
  16: '4rem',     // 64px
  20: '5rem',     // 80px
  24: '6rem',     // 96px
} as const;

/* Radius mirrors src/index.css @theme: sm 6px chips · md 8px small
   controls · lg 12px inputs/rows · xl 16px cards · 2xl 20px large
   cards · 3xl 24px hero panels · full pills. */
export const radius = {
  none: '0',
  sm: '0.375rem',  // 6px
  md: '0.5rem',    // 8px
  lg: '0.75rem',   // 12px
  xl: '1rem',      // 16px
  '2xl': '1.25rem',// 20px
  '3xl': '1.5rem', // 24px
  full: '9999px',
} as const;

/* Shadow mirrors src/index.css @theme: restrained single-light-source
   slate scale. Cards rest at sm, lift to md on hover, popovers at lg,
   modals at xl. */
export const shadow = {
  none: 'none',
  xs: '0 1px 2px 0 rgb(16 24 40 / 0.05)',
  sm: '0 1px 3px 0 rgb(16 24 40 / 0.08), 0 1px 2px -1px rgb(16 24 40 / 0.08)',
  md: '0 4px 8px -2px rgb(16 24 40 / 0.1), 0 2px 4px -2px rgb(16 24 40 / 0.06)',
  lg: '0 12px 24px -8px rgb(16 24 40 / 0.14), 0 4px 8px -4px rgb(16 24 40 / 0.06)',
  xl: '0 20px 40px -12px rgb(16 24 40 / 0.18)',
  '2xl': '0 25px 50px -12px rgb(16 24 40 / 0.25)',
  inner: 'inset 0 2px 4px 0 rgb(16 24 40 / 0.05)',
} as const;

export const fontSize = {
  xs: ['0.75rem', { lineHeight: '1rem', letterSpacing: '0.025em' }],
  sm: ['0.875rem', { lineHeight: '1.25rem', letterSpacing: '0.025em' }],
  base: ['1rem', { lineHeight: '1.5rem', letterSpacing: '0' }],
  lg: ['1.125rem', { lineHeight: '1.75rem', letterSpacing: '0' }],
  xl: ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '0' }],
  '2xl': ['1.5rem', { lineHeight: '2rem', letterSpacing: '-0.025em' }],
  '3xl': ['1.875rem', { lineHeight: '2.25rem', letterSpacing: '-0.025em' }],
  '4xl': ['2.25rem', { lineHeight: '2.75rem', letterSpacing: '-0.025em' }],
  '5xl': ['3rem', { lineHeight: '3.25rem', letterSpacing: '-0.025em' }],
  '6xl': ['3.75rem', { lineHeight: '1', letterSpacing: '-0.025em' }],
} as const;

export const fontWeight = {
  normal: '400',
  medium: '500',
  semibold: '600',
  bold: '700',
  extrabold: '800',
} as const;

export const lineHeight = {
  tight: '1.25',
  snug: '1.375',
  normal: '1.5',
  relaxed: '1.625',
  loose: '2',
} as const;

export const letterSpacing = {
  tight: '-0.025em',
  normal: '0',
  wide: '0.025em',
  wider: '0.05em',
  widest: '0.1em',
} as const;

export const zIndex = {
  hide: '-1',
  auto: 'auto',
  base: '0',
  dropdown: '1000',
  sticky: '1100',
  banner: '1200',
  overlay: '1300',
  modal: '1400',
  popover: '1500',
  toast: '1600',
  tooltip: '1700',
} as const;

/* Motion mirrors :root --motion-*: calm 150/200/300ms with the single
   product easing. Entrance = fade-up 8px/normal; notice = -6px/fast;
   press = 0.99 subtle / 0.96 strong. See src/index.css utilities. */
export const transition = {
  fast: '150ms cubic-bezier(0.32, 0.72, 0, 1)',
  normal: '200ms cubic-bezier(0.32, 0.72, 0, 1)',
  slow: '300ms cubic-bezier(0.32, 0.72, 0, 1)',
} as const;

export const interaction = {
  pressSubtle: 0.99,
  pressStrong: 0.96,
  staggerMs: 40,
  staggerMax: 5,
  entranceDistance: '8px',
  noticeDistance: '6px',
} as const;

export const breakpoints = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1536px',
} as const;

export const container = {
  sm: '640px',
  md: '768px',
  lg: '1024px',
  xl: '1280px',
  '2xl': '1400px',
} as const;

/*
 * Layout tokens — one container / rhythm / density language.
 *
 * Containers (max-widths):
 *  page      72rem   app shell main + marketing (single measure, shared alignment)
 *  narrow    42rem   checkout, payment states, detail empty/error states
 *  form      56rem   settings (long forms stay scannable)
 *  reading   48rem   legal articles
 *  auth      28rem   auth column (max-w-md, matches mobile header measure)
 *  phone     390px   storefront preview device frame
 *
 * Gutters: 1rem base / 1.5rem sm / 2rem lg — every full-width container.
 * Page stack: 1.5rem between header / filters / content in app views.
 * Landing rhythm: 4rem sections, 5rem from sm up.
 * Shell: 4rem header, 16rem sidebar, bottom nav clears via 7rem mobile bottom pad.
 * Density: comfortable rows (1rem padding), compact chips/badges (icon + 6px optical gap).
 */
export const layout = {
  container: {
    page: '72rem',
    narrow: '42rem',
    form: '56rem',
    reading: '48rem',
    auth: '28rem',
    phone: '390px',
  },
  gutter: {
    base: '1rem',
    sm: '1.5rem',
    lg: '2rem',
  },
  pageStack: '1.5rem',
  cardGap: '1rem',
  landingSectionPad: {
    base: '4rem',
    sm: '5rem',
  },
  readingStack: '2rem',
  shell: {
    headerHeight: '4rem',
    headerHeightMobileAuth: '3.5rem',
    sidebarWidth: '16rem',
    bottomNavMinHeight: '3.5rem',
    mainPadTop: '1.5rem',
    mainPadBottomBase: '7rem',
    mainPadBottomLg: '3rem',
  },
  density: {
    rowPad: '1rem',
    cardPadBase: '1rem',
    cardPadSm: '1.5rem',
    chipOpticalGap: '0.375rem',
  },
} as const;

/*
 * Editor tokens — fixed visual-builder workspace (Storefront Editor).
 * The editor is a viewport-locked app (100dvh, internal scroll regions),
 * so it owns its own compact chrome separate from dashboard page rhythm.
 */
export const editor = {
  toolbarHeight: '3.5rem',
  panelLeftWidth: '17.5rem',
  panelRightWidth: '20rem',
  canvasGutter: '1.5rem',
  deviceWidth: {
    mobile: '390px',
    tablet: '768px',
    desktop: '1024px',
  },
  rowMinHeight: '2.75rem',
  motion: {
    fast: '120ms',
    normal: '180ms',
    spring: 'cubic-bezier(0.32, 0.72, 0, 1)',
  },
} as const;

export const semanticColors = {  brand: {
    50: '#ffffea',
    100: '#ffffc2',
    200: '#ffff63',
    300: '#fff52a',
    400: '#fdf02b',
    500: '#fef004',
    600: '#f5de00',
    700: '#c7b800',
    800: '#8f8500',
    900: '#6b6300',
    950: '#4a4400',
  },
  success: {
    light: '#10b981',
    DEFAULT: '#059669',
    dark: '#047857',
  },
  danger: {
    light: '#f87171',
    DEFAULT: '#ef4444',
    dark: '#dc2626',
  },
  warning: {
    light: '#fbbf24',
    DEFAULT: '#f59e0b',
    dark: '#d97706',
  },
  info: {
    light: '#60a5fa',
    DEFAULT: '#3b82f6',
    dark: '#2563eb',
  },
} as const;

export type SpacingKey = keyof typeof spacing;
export type RadiusKey = keyof typeof radius;
export type ShadowKey = keyof typeof shadow;
export type FontSizeKey = keyof typeof fontSize;
export type FontWeightKey = keyof typeof fontWeight;
export type ZIndexKey = keyof typeof zIndex;