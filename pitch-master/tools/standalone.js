/* Inlines the stylesheet and every script into one file: dist/pitch-master.html */
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), read = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const html = read('index.html')
  .replace(/<link rel="stylesheet" href="(css\/[^"]+)">/, (_, f) => `<style>\n${read(f)}</style>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => `<script>\n${read(f).replace(/<\/script/g, '<\\/script')}\n</script>`)
  .replace('<div id="root">', () => '<script>window.PM_STANDALONE = true;</script>\n<div id="root">');
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/pitch-master.html'), html);
fs.writeFileSync(path.join(root, 'standalone.txt'), html); // what the in-game download button serves
console.log(`dist/pitch-master.html, ${(html.length / 1024).toFixed(0)} KB`);
