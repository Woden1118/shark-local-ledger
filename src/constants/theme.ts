export const Colors = {
  // Signature Shark Bookkeeping Yellow
  primaryYellow: '#FFDF3F',
  primaryYellowDark: '#ECC427',
  primaryYellowLight: '#FFF6D1',
  yellowBadge: '#FFE066',

  // System Backgrounds
  background: '#F6F7F9',
  cardBackground: '#FFFFFF',
  cardHover: '#FAFAFA',

  // Text Colors
  textDark: '#222222',
  textRegular: '#535963',
  textSecondary: '#747A82',
  textMuted: '#9299A3',
  textPlaceholder: '#A3A8AF',

  // Functional Colors
  incomeGreen: '#00B578',
  expenseDark: '#222222',
  dangerRed: '#FA5151',
  blueAccent: '#108EE9',

  // Dividers & Borders
  borderLight: '#F0F1F3',
  borderRegular: '#E5E7EB',

  // Keypad
  keypadBg: '#F2F3F5',
  keypadButton: '#FFFFFF',
  keypadAction: '#FFDF3F',

  // Charts palette (vibrant, modern, distinct for pie chart)
  chartPalette: [
    '#FF6B6B', // Red-pink
    '#4ECDC4', // Teal
    '#FFD166', // Warm yellow
    '#1A535C', // Deep sea green
    '#6A0572', // Purple
    '#F77F00', // Deep orange
    '#00A896', // Aqua
    '#028090', // Cyan
    '#F28482', // Salmon
    '#84A59D', // Sage
    '#F6BD60', // Golden
    '#3D5A80', // Slate blue
    '#98C1D9', // Sky blue
    '#EE6C4D', // Coral
    '#293241', // Charcoal
    '#B5E48C', // Light green
    '#76C893', // Emerald
    '#52B69A', // Jade
    '#168AAD', // Ocean
    '#1A759F', // Cerulean
  ],
};

export const Fonts = {
  regular: 'System',
  medium: 'System',
  bold: 'System',
};

/** Shared type scale. Text fields stay 16px to avoid iOS focus zoom. */
export const Typography = {
  caption: { fontSize: 12, lineHeight: 18, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '400' },
  body: { fontSize: 14, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 14, lineHeight: 22, fontWeight: '500' },
  section: { fontSize: 16, lineHeight: 24, fontWeight: '500' },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '500' },
  stat: { fontSize: 24, lineHeight: 32, fontWeight: '400', fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  amount: { fontSize: 32, lineHeight: 44, fontWeight: '400', fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
  keypad: { fontSize: 24, lineHeight: 32, fontWeight: '400' },
} as const;

export const Layout = { page: 16, cardRadius: 12, controlRadius: 8, touch: 44 } as const;
export const IconSizes = { small: 16, control: 20, navigation: 24, category: 28 } as const;
