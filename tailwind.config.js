/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Палітра підібрана з контрастом ≥ 4.5:1 на білому (WCAG AA)
        brand: { DEFAULT: '#0f5f8c', dark: '#0b4767', light: '#e3f1f9' },
        ink: { DEFAULT: '#1a1a1a', muted: '#4a4a4a' },
        warn: { DEFAULT: '#7a4b00', bg: '#fff4cc', border: '#e0b300' },
        danger: { DEFAULT: '#a61b1b', bg: '#fde8e8' },
        ok: { DEFAULT: '#1d6b35', bg: '#e6f4ea' },
      },
      minHeight: { touch: '3rem' },
      minWidth: { touch: '3rem' },
    },
  },
  plugins: [],
};
