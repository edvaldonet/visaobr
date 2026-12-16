/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: '#0b1220',
        panel: '#111a2e',
        panel2: '#16213a',
        line: '#24324f',
        accent: '#22d3ee',
        amber: '#f59e0b',
      },
    },
  },
  plugins: [],
}
