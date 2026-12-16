/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Inter Variable"', 'Inter', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', '"JetBrains Mono"', 'ui-monospace', 'monospace'],
      },
      colors: {
        bg: 'hsl(var(--bg) / <alpha-value>)',
        card: 'hsl(var(--card) / <alpha-value>)',
        line: 'var(--line)',
        fg: 'hsl(var(--fg) / <alpha-value>)',
        mute: 'hsl(var(--mute) / <alpha-value>)',
        brand: { teal: '#14B8A6', blue: '#3B82F6' },
        ok: '#22C55E',
        warn: '#F59E0B',
        crit: '#EF4444',
        info: '#3B82F6',
        block: '#8B5CF6',
      },
      borderRadius: { '2xl': '1rem' },
      boxShadow: {
        card: '0 1px 2px rgba(16,24,40,.04), 0 4px 12px -2px rgba(16,24,40,.05)',
        lift: '0 2px 4px rgba(16,24,40,.05), 0 12px 28px -6px rgba(16,24,40,.12)',
      },
      keyframes: {
        ring: {
          '0%': { boxShadow: '0 0 0 0 var(--ring-c)' },
          '100%': { boxShadow: '0 0 0 8px transparent' },
        },
        shimmer: { '100%': { transform: 'translateX(100%)' } },
      },
      animation: { ring: 'ring 1.8s ease-out infinite', shimmer: 'shimmer 1.4s infinite' },
    },
  },
  plugins: [],
}
