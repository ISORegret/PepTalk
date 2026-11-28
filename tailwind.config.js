/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['"Space Grotesk"', 'Inter', 'system-ui', 'sans-serif'],
      },
      colors: {
        surface: {
          800: 'rgba(29, 23, 18, 0.9)',
          900: 'rgba(16, 13, 11, 0.95)',
          glass: 'rgba(29, 23, 18, 0.6)',
        },
        accent: {
          DEFAULT: '#FF5C1F',
          light: '#FF8A5C',
          dark: '#E8490F',
          muted: 'rgba(255, 92, 31, 0.14)',
        },
        gold: {
          400: '#FFB020',
          500: '#FFB020',
          600: '#F59E0B',
        },
        success: '#34D399',
      },
      borderRadius: {
        '2xl': '1.125rem',
        '3xl': '1.375rem',
      },
      boxShadow: {
        'glass': '0 8px 32px rgba(0, 0, 0, 0.35)',
        'card': '0 4px 24px -4px rgba(0, 0, 0, 0.4), 0 0 0 1px rgba(255, 240, 220, 0.07)',
        'card-hover': '0 12px 40px -8px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(255, 92, 31, 0.3)',
        'gold': '0 0 20px rgba(255, 92, 31, 0.18)',
        'gold-glow': '0 4px 24px -4px rgba(255, 92, 31, 0.3)',
      },
      backdropBlur: {
        xs: '2px',
      },
    },
  },
  plugins: [],
};
