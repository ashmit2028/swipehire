// Builds dist/swipehire-demo.html: one self-contained file with the whole app and the
// in-browser backend. Run with: npm run build:demo
const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const root = path.join(__dirname, '..');
const pub = path.join(root, 'public');


// The two libraries (SQLite compiled to JavaScript, and bcrypt) are loaded from the jsDelivr CDN
// by <script> tags, so the demo file only contains our own code.
const pkgVersion = (name) => JSON.parse(fs.readFileSync(path.join(root, 'node_modules', name, 'package.json'), 'utf8')).version;
const SQLJS_VERSION = pkgVersion('sql.js');
const BCRYPT_VERSION = pkgVersion('bcryptjs');
const LIB_TAGS = [
  `<script src="https://cdn.jsdelivr.net/npm/sql.js@${SQLJS_VERSION}/dist/sql-asm-memory-growth.js"></script>`,
  `<script src="https://cdn.jsdelivr.net/npm/bcryptjs@${BCRYPT_VERSION}/umd/index.js"></script>`,
].join('\n  ');
const globals = {
  name: 'cdn-globals',
  setup(build) {
    build.onResolve({ filter: /^(sql\.js\/.*|bcryptjs)$/ }, (args) => ({ path: args.path, namespace: 'cdn' }));
    build.onLoad({ filter: /.*/, namespace: 'cdn' }, (args) => ({
      contents: args.path === 'bcryptjs' ? 'module.exports = window.bcrypt;' : 'module.exports = window.initSqlJs;',
    }));
  },
};

async function main() {
  const result = await esbuild.build({
    entryPoints: [path.join(__dirname, 'browser-backend.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['es2020'],
    minify: false,
    write: false,
    plugins: [globals],
    logLevel: 'warning',
  });
  const backend = result.outputFiles[0].text;

  const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(pub, 'css', 'style.css'), 'utf8');
  const scripts = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
  const appJs = scripts.map((src) => `// ---- ${src} ----\n${fs.readFileSync(path.join(pub, src), 'utf8')}`).join('\n');

  const safe = (s) => s.replace(/<\/script/gi, '<\\/script');
  const favicon = fs.readFileSync(path.join(pub, 'icons', 'favicon.png')).toString('base64');
  let out = html
    .replace(/\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g, '')
    .replace('<link rel="icon" href="icons/favicon.png">', () => `<link rel="icon" href="data:image/png;base64,${favicon}">`)
    .replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${css}\n</style>`)
    .replace(/\s*<!-- order matters[^]*<\/script>\s*<\/body>/, () => `\n  ${LIB_TAGS}\n  <script>${safe(backend)}</script>\n  <script>\n${safe(appJs)}\n</script>\n</body>`);
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  const file = path.join(root, 'dist', 'swipehire-demo.html');
  fs.writeFileSync(file, out);
  console.log(`Built ${path.relative(root, file)} (${(out.length / 1024 / 1024).toFixed(2)} MB)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
