/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      colors: {
        terminal: {
          bg: '#090D16',
          surface: '#0E1422',
          card: '#111827',
          border: '#1F2937',
          hover: '#1A2234',
        },
      },
    },
  },
  plugins: [],
};
