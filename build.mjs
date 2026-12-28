import { build } from 'esbuild';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { compile } = require('tailwindcss');

const url = process.env.SUPABASE_URL || '', anon = process.env.SUPABASE_ANON_KEY || '';
// Guard: a secret key must never reach the browser bundle.
let role = '';
try { role = JSON.parse(Buffer.from(anon.split('.')[1], 'base64url').toString()).role; } catch { /* not a JWT */ }
if (anon.startsWith('sb_secret_') || role === 'service_role' || (anon && anon === process.env.SUPABASE_SERVICE_ROLE_KEY)) {
  console.error('BUILD STOPPED: SUPABASE_ANON_KEY contains a SECRET key. Use the publishable/anon key.');
  process.exit(1);
}
fs.rmSync('dist', { recursive: true, force: true });
fs.cpSync('public', 'dist', { recursive: true });
await build({
  entryPoints: ['src/app/main.tsx'], bundle: true, minify: true, outfile: 'dist/app.js', jsx: 'automatic', target: 'es2022',
  define: { 'process.env.NODE_ENV': '"production"', 'process.env.SUPABASE_URL': JSON.stringify(url), 'process.env.SUPABASE_ANON_KEY': JSON.stringify(anon) },
});
const sources = fs.readdirSync('src/app').map(f => fs.readFileSync(path.join('src/app', f), 'utf8')).join('\n');
const candidates = [...new Set(sources.split(/[\s"'`{}]+/).filter(Boolean))];
const css = await compile(fs.readFileSync('src/styles.css', 'utf8'), {
  base: process.cwd(),
  loadStylesheet: async id => {
    const file = require.resolve(id === 'tailwindcss' ? 'tailwindcss/index.css' : id);
    return { path: file, base: path.dirname(file), content: fs.readFileSync(file, 'utf8') };
  },
});
fs.writeFileSync('dist/app.css', css.build(candidates));
console.log(`Built dist/ (${url ? 'Supabase connected' : 'demo only'})`);
