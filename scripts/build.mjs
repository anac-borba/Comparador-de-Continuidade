import { build } from 'esbuild';
import { mkdirSync, rmSync, cpSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';

const SAIDA = 'site';
rmSync(SAIDA, { recursive: true, force: true });
mkdirSync(SAIDA);
const comum = { bundle: true, format: 'esm', target: 'es2020', minify: true, sourcemap: true, alias: { 'cor-cinema': './vendor/cor-cinema/index.ts' } };
await build({ ...comum, entryPoints: ['src/app.ts'], outfile: `${SAIDA}/app.js` });
writeFileSync(`${SAIDA}/app.css`, readFileSync('lumiere-ui/ui.css', 'utf8') + readFileSync('src/app.css', 'utf8'));
for (const f of ['index.html', 'monitor.js', 'manifest.webmanifest', 'icone.svg', 'capa.jpg', 'exemplos']) if (existsSync(f)) cpSync(f, `${SAIDA}/${f}`, { recursive: true });
cpSync('lumiere-ui/archivo.woff2', `${SAIDA}/archivo.woff2`);
const versao = createHash('sha1').update(readFileSync(`${SAIDA}/app.js`)).update(readFileSync(`${SAIDA}/app.css`)).digest('hex').slice(0, 10);
const arquivos = ['./', './index.html', './app.js', './app.css', './monitor.js', './archivo.woff2', './manifest.webmanifest', './icone.svg', './exemplos/take1.jpg', './exemplos/take2.jpg'];
writeFileSync(`${SAIDA}/sw.js`, readFileSync('lumiere-ui/sw-modelo.js', 'utf8').replace('NOME-VERSAO', `continuidade-${versao}`).replace("['./', './index.html', './app.js', './app.css']", JSON.stringify(arquivos)));
console.log(`site pronto (${versao})`);
