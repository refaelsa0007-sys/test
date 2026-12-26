// Builds dist/vocal-journey.html: one file with React and every module inlined.
// Usage: npm install && npm run build
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
const here = f => new URL(f, import.meta.url);
const read = f => readFileSync(here(f), 'utf8');
const lib = { 'react@18.3.1': 'react/umd/react.production.min.js', 'react-dom@18.3.1': 'react-dom/umd/react-dom.production.min.js', 'htm@3.1.1': 'htm/dist/htm.umd.js' };
let out = read('index.html');
out = out.replace('<link rel="stylesheet" href="app.css">', () => `<style>\n${read('app.css')}</style>`);
out = out.replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
  const k = Object.keys(lib).find(k => src.includes(`/${k}/`));
  const js = read(k ? 'node_modules/' + lib[k] : src);
  return `<script>${k ? '' : `\n// ===== ${src} =====\n`}${js.replace(/<\/script/gi, '<\\/script')}</script>`;
});
mkdirSync(here('dist/'), { recursive: true });
writeFileSync(here('dist/vocal-journey.html'), out);
console.log(`dist/vocal-journey.html  ${(out.length / 1024).toFixed(0)} KB`);
