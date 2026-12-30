import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import * as pw from 'playwright-core';

const NAVEGADOR = process.env.NAVEGADOR ?? 'chromium';
const CHROMIUM = { executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome' };
const abrirNavegador = () => pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? CHROMIUM : {});

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.map': 'application/json' };
const servir = (pasta) => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    try { const corpo = await readFile(join(pasta, caminho)); res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }); res.end(corpo); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0, () => ok(s));
});

test('compara o exemplo, compara dois vídeos, varre os takes e salva no projeto', async () => {
  const servidor = await servir('site');
  const b = await abrirNavegador();
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR' });
    const erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    if (NAVEGADOR !== 'chromium') p.on('console', (m) => console.log(NAVEGADOR, m.type(), m.text().slice(0, 300)));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#exemplo');
    await p.waitForFunction(() => document.querySelectorAll('#regioes li[data-i]').length > 0);
    await p.click('#salvar');
    let projeto = JSON.parse(await p.evaluate(() => localStorage.getItem('lumiere:projeto')));
    assert.equal(projeto.comparacoes.length, 1);
    assert.ok(projeto.comparacoes[0].diferencas.length > 0);
    assert.equal(projeto.referencias.length, 2);
    await p.setInputFiles('#fA', 'tests/fixtures/takeA.webm');
    await p.setInputFiles('#fB', 'tests/fixtures/takeB.webm');
    await p.waitForSelector('#varrer:not([hidden])');
    await p.waitForFunction(() => [...document.querySelectorAll('#regioes li')].some((li) => /(apareceu|diferente).* [6-9][.,]\d% do quadro.*Alta/s.test(li.textContent)))
      .catch(async (e) => { console.log(await p.evaluate(() => [...document.querySelectorAll('#achados, #regioes')].map((x) => x.innerText).join('\n---\n'))); throw e; });
    await p.click('#varrer');
    await p.waitForFunction(() => document.querySelectorAll('.pontos button').length === 8, null, { timeout: 60000 });
    await p.click('#lm-idioma');
    assert.equal(await p.textContent('[data-t="planoGeral"]'), 'Overall');
    assert.deepEqual(erros, []);
  } finally {
    await b.close();
    servidor.close();
  }
});

test('no modo claro, clicar na página não troca a visualização', async () => {
  const servidor = await servir('site');
  const b = await abrirNavegador();
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', colorScheme: 'light' });
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto][data-modo="claro"]');
    await p.click('#exemplo');
    await p.waitForFunction(() => document.querySelectorAll('#regioes li[data-i]').length > 0);
    assert.equal(await p.getAttribute('[data-visao].ativo', 'data-visao'), 'cortina');
    await p.click('[data-visao="mapa"]');
    await p.click('[data-visao="cortina"]');
    assert.equal(await p.getAttribute('[data-visao].ativo', 'data-visao'), 'cortina');
    assert.equal(await p.evaluate(() => document.getElementById('cortina').style.display), 'block');
  } finally {
    await b.close();
    servidor.close();
  }
});
