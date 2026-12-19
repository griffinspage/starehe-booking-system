/** @type {import('tailwindcss').Config} */

// Brand palette
//   Blue  #0245A5  (primary — the only blue in the system; no gradients)
//   Red   #DB2E05  (accent — also used for rejections/errors)
//   Night #060E1A  (the dark menu-bar colour)
//   Butter / Clay   (warm neutrals and secondary accents)
//
// `navy` and `gold` are kept as the names the existing pages use, but are
// remapped: navy 50–700 is the brand blue, navy 800–950 the dark menu-bar
// shades; gold runs from soft butter (50–300) through the menu-bar gold (400)
// into clay brown (500–900). `red`/`rose` follow the brand red and `amber`
// the butter/clay scale, so older utility classes stay on-palette.

const blue = {
  50: '#EEF3FA',
  100: '#D6E2F3',
  200: '#ADC4E6',
  300: '#7FA2D4',
  400: '#3F72BF',
  500: '#0245A5',
  600: '#0245A5',
  700: '#023A8B',
};

const red = {
  50: '#FDF1ED',
  100: '#FBDFD6',
  200: '#F6BBA9',
  300: '#EF8E72',
  400: '#E55D38',
  500: '#DB2E05',
  600: '#C02804',
  700: '#9E2104',
  800: '#7C1A03',
  900: '#5C1402',
  950: '#3A0D01',
};

const butterClay = {
  50: '#FBF7EC',
  100: '#F6EDD1',
  200: '#EEDDAA',
  300: '#E2C482',
  400: '#D2A74C',
  500: '#B07444',
  600: '#95603A',
  700: '#7A4D30',
  800: '#5F3C27',
  900: '#4A2F20',
  950: '#2E1D14',
};

module.exports = {
  content: [
    './app/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      colors: {
        brand: { DEFAULT: '#0245A5', dark: '#023A8B', light: '#EEF3FA', ...blue },
        ember: { DEFAULT: '#DB2E05', dark: '#C02804', light: '#FDF1ED', ...red },
        night: { DEFAULT: '#060E1A', 800: '#0E1726', 700: '#18212F', 600: '#262F3D' },
        butter: { DEFAULT: '#F7F1E1', 50: '#FCFAF4', 100: '#F7F1E1', 200: '#F0E5C8', 300: '#E6D4A4' },
        clay: { DEFAULT: '#9A5B3A', light: '#C08A69', dark: '#7A4529', 50: '#F7EEE8', 100: '#EEDCCF' },

        navy: {
          ...blue,
          800: '#151C28',
          900: '#060E1A',
          950: '#03070D',
        },
        gold: butterClay,
        amber: butterClay,
        red,
        rose: red,

        surface: {
          DEFAULT: '#ffffff',
          muted: '#F8F5EE',
          card: '#ffffff',
          panel: '#FBF9F4',
        },
        border: {
          DEFAULT: '#E8E2D6',
          subtle: '#F1ECE2',
        },
        ink: {
          DEFAULT: '#1A1713',
          muted: '#5E574C',
          faint: '#958D80',
        },
        status: {
          pending: '#95603A',
          approved: '#0245A5',
          rejected: '#C02804',
          info: '#0245A5',
        },
      },
      fontFamily: {
        display: ['var(--font-jakarta)', 'var(--font-inter)', 'system-ui', 'sans-serif'],
        body: ['var(--font-inter)', 'system-ui', 'sans-serif'],
        mono: ['var(--font-plex-mono)', 'monospace'],
      },
      borderRadius: {
        card: '16px',
      },
      boxShadow: {
        card: '0 1px 2px rgba(26, 23, 19, 0.04)',
        'card-hover': '0 8px 24px -12px rgba(26, 23, 19, 0.16)',
        glow: '0 0 0 4px rgba(2, 69, 165, 0.12)',
      },
    },
  },
  plugins: [],
};
