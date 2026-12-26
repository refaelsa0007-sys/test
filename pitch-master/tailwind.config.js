module.exports = {
  content: ['./index.html', './js/*.js'],
  theme: {
    extend: {
      colors: {
        ground: '#1b0d14', panel: '#29151f', raised: '#38202b', lift: '#4b2c39',
        ink: '#f8ece2', muted: '#c9adae', target: '#ff9470', voice: '#7adcf5', tune: '#9fe8b4',
      },
      fontFamily: {
        sans: ['"Hanken Grotesk"', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        display: ['Marcellus', '"Palatino Linotype"', 'Palatino', 'Georgia', 'serif'],
      },
    },
  },
};
