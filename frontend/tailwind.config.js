/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        background: {
          DEFAULT: '#000000',
          secondary: '#0a0a0c',
          card: '#111114',
          hover: '#18181c'
        },
        neon: {
          cyan: '#00E0FF',
          red: '#ED0909',
          green: '#ADFF2F'
        },
        border: {
          subtle: '#222226',
          glow: '#00E0FF'
        }
      },
      fontFamily: {
        sans: ['Inter', 'sans-serif'],
      },
      boxShadow: {
        'glow-cyan': '0 0 25px -5px rgba(0, 224, 255, 0.4)',
        'glow-cyan-sm': '0 0 15px -3px rgba(0, 224, 255, 0.3)',
        'glow-red': '0 0 25px -5px rgba(237, 9, 9, 0.4)',
        'glow-red-sm': '0 0 15px -3px rgba(237, 9, 9, 0.3)',
      },
      animation: {
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      }
    },
  },
  plugins: [],
}
