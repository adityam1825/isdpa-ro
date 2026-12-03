/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: '#F8F9FB',
        surface: '#FFFFFF',
        border: '#E5E7EB',
        muted: '#F3F4F6',
        'primary-text': '#111827',
        'secondary-text': '#6B7280',
        primary: '#2563EB',
        'primary-light': '#EFF6FF',
        orange: '#EA580C',
        'orange-light': '#FFF4ED',
        success: '#059669',
        'success-light': '#ECFDF5',
        danger: '#EF4444',
        'danger-light': '#FFF1F2',
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: '16px',
        btn: '12px',
      },
      boxShadow: {
        card: '0 1px 3px 0 rgba(0,0,0,0.07), 0 1px 2px -1px rgba(0,0,0,0.04)',
        'card-md': '0 4px 6px -1px rgba(0,0,0,0.07), 0 2px 4px -2px rgba(0,0,0,0.04)',
      },
    },
  },
  plugins: [],
}
