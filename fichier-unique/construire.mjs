// Construit Joby-complet.html. Usage : node construire.mjs <dossier avec node_modules> <fichier de sortie>
import fs from 'fs'; import path from 'path'; import zlib from 'zlib'; import crypto from 'crypto'; import {createRequire} from 'module'; import {pathToFileURL, fileURLToPath} from 'url';
const ICI = path.dirname(fileURLToPath(import.meta.url)), R = path.join(ICI, '..'), M = path.resolve(process.argv[2]), req = createRequire(M + '/x.js'), L = f => fs.readFileSync(path.join(R, f), 'utf8');
const D = path.join(M, 'node_modules/@electric-sql/pglite/dist'), {PGlite} = await import(pathToFileURL(D + '/index.js')), esbuild = req('esbuild');
const pg = await PGlite.create(); await pg.exec(L('fichier-unique/base-locale.sql'));
for (const f of fs.readdirSync(path.join(R, 'supabase/migrations')).sort()) await pg.exec(L('supabase/migrations/' + f));
await pg.exec(L('fichier-unique/exemples.sql').replace(":'profils'", () => '$profils$' + L('site/profils-test.json') + '$profils$'));
await pg.exec('vacuum full'); await pg.exec('checkpoint'); const dump = Buffer.from(await (await pg.dumpDataDir('none')).arrayBuffer()); await pg.close();
const z = b => zlib.gzipSync(b, {level:9}).toString('base64'), b64 = f => fs.readFileSync(f).toString('base64');
const moteur = (await esbuild.build({entryPoints:[path.join(R, 'fichier-unique/moteur.js')],bundle:true,minify:true,format:'iife',platform:'browser',target:'es2022',write:false,nodePaths:[M + '/node_modules'],external:['fs','fs/promises','path','url','crypto','module','ws','child_process','node:*'],define:{'import.meta.url':'"https://joby.invalid/"'},logLevel:'error'})).outputFiles[0].text;
const ic = 'data:image/png;base64,' + b64(R + '/site/icones/icone-192.png');
const page = f => { const h = L('site/' + f), t = h.match(/<h1>(.*?)<\/h1>/)[1]; return {t,h:h.split('</h1>')[1].split('</main>')[0].replaceAll('<a href="/">Ouvrez Joby</a>', 'Ouvrez Joby')}; };
const PAGES = Object.fromEntries(['confidentialite.html','suppression-compte.html'].map(f => [f, page(f)]));
let html = L('site/index.html'); const noms = [...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m => m[1]), scripts = ['/* PGlite (Apache 2.0) et PostgreSQL (licence PostgreSQL) */' + moteur, "const JOBY_CONFIG={url:'',cle:''},PAGES=" + JSON.stringify(PAGES) + ',PROFILS_TEST=' + L('site/profils-test.json')];
for (const n of noms) { let c = L('site/' + n);
  if (n.endsWith('appli.js')) c = c.replace("location.protocol === 'file:'", 'true').replace("location.protocol !== 'file:'", 'false');
  if (n.endsWith('admin.js')) c = c.replace("await (await fetch('profils-test.json')).json()", 'PROFILS_TEST');
  if (n.endsWith('demarrage.js')) scripts.push(L('fichier-unique/ecrans.js')); scripts.push(c.replaceAll('icones/icone-192.png', ic)); }
const H = [], corps = scripts.map(c => { c = '\n' + c.replaceAll('</script', '<\\/script').replaceAll('<!--', '<\\!--') + '\n'; H.push(`'sha256-${crypto.createHash('sha256').update(c).digest('base64')}'`); return `<script>${c}</script>`; }).join('\n');
const police = [400,500,600,700].map(p => `@font-face{font-family:'IBM Plex Sans';font-weight:${p};src:url(data:font/woff2;base64,${b64(`${M}/node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-${p}-normal.woff2`)}) format('woff2')}`).join('\n');
const csp = `default-src 'none'; script-src ${H.join(' ')} 'wasm-unsafe-eval'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src data: blob:; base-uri 'none'; form-action 'none'`;
const donnees = [['z-wasm',D + '/pglite.wasm'],['z-fs',D + '/pglite.data'],['z-init',D + '/initdb.wasm'],['z-base',null]].map(([i, f]) => `<script type="application/octet-stream" id="${i}">${z(f ? fs.readFileSync(f) : dump)}</script>`).join('\n');
html = html.replace(/content="default-src[^"]*"/, () => `content="${csp}"`).replace(/<link rel="(manifest|preconnect|apple-touch-icon)"[^>]*>\n/g, '').replace(/<link href="https:\/\/fonts[^>]*>\n/, '').replace('icones/icone-192.png', ic)
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>/* IBM Plex Sans : licence SIL OFL 1.1 */\n${police}\n${L('site/style.css')}</style>`).replace('Chargement de Joby…', 'Ouverture de Joby… La première fois peut prendre quelques secondes.')
  .replace(/(<script src="[^"]+"><\/script>\n)+/, () => donnees + '\n' + corps + '\n');
fs.writeFileSync(process.argv[3], html); console.log((html.length / 1e6).toFixed(1) + ' Mo', 'reste externe :', html.match(/(?:src|href)="https?:[^"]*"/g) || 'aucun');
