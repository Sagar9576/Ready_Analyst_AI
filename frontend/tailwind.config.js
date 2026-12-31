/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      colors: {
        emeraldBrand: {
          primary: '#10B981',
          deep: '#059669',
          light: '#6EE7B7',
          mint: '#A7F3D0',
        },
        ra: {
          bg: 'var(--ra-bg)',
          bgSecondary: 'var(--ra-bg-secondary)',
          surface: 'var(--ra-surface)',
          surfaceElevated: 'var(--ra-surface-elevated)',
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
        'emerald-glow': '0 0 40px -10px rgba(16, 185, 129, 0.35)',
        'ra-card': 'var(--ra-shadow-card)',
      },
    },
  },
  plugins: [],
};
