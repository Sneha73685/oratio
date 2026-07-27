import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        background: '#161513',
        surface: '#1F1E1B',
        foreground: '#F2EFE9',
        muted: '#8B887E',
        accent: '#C9C2AE',
        border: '#2A2925',
      },
      fontFamily: {
        serif: ['var(--font-source-serif)', 'ui-serif', 'Georgia', 'Times New Roman', 'serif'],
      },
    },
  },
  plugins: [],
};

export default config;
