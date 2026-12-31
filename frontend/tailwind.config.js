/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        display: ['Manrope', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        editorial: ['Manrope', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        ed: {
          canvas: '#EDEFE9',
          canvasSoft: '#F4F5F0',
          surface: '#FDFDFC',
          surfaceAlt: '#E3EAE3',
          sage: '#DCE8DF',
          forest: '#174B3A',
          emerald: '#2E8060',
          teal: '#4D8B72',
          mint: '#B9D6C5',
          amber: '#E6B878',
          lavender: '#D9C9E8',
          blue: '#B8D2E8',
          ink: '#25352D',
          inkSecondary: '#65736B',
          inkMuted: '#87938A',
          border: '#D9E1DA',
          success: '#26845A',
          warning: '#C58B35',
          error: '#C65C55',
          info: '#5586B8',
        },
        /* Semantic aliases for shared components */
        emeraldBrand: {
          primary: '#174B3A',
          deep: '#123B2D',
          light: '#4D8B72',
          mint: '#B9D6C5',
        },
        ra: {
          bg: 'var(--ra-bg)',
          bgSecondary: 'var(--ra-bg-secondary)',
          surface: 'var(--ra-surface)',
          surfaceElevated: 'var(--ra-surface-elevated)',
          sage: 'var(--ra-sage)',
          text: 'var(--ra-text-primary)',
          textSecondary: 'var(--ra-text-secondary)',
          textMuted: 'var(--ra-text-muted)',
          border: 'var(--ra-border)',
          action: 'var(--ra-action)',
          actionHover: 'var(--ra-action-hover)',
          focus: 'var(--ra-focus-ring)',
        },
      },
      boxShadow: {
        editorial: '0 1px 2px rgba(23, 75, 58, 0.04), 0 8px 24px -12px rgba(37, 53, 45, 0.08)',
        'editorial-lg': '0 4px 12px rgba(23, 75, 58, 0.06), 0 20px 44px -18px rgba(37, 53, 45, 0.12)',
      },
    },
  },
  plugins: [],
};
