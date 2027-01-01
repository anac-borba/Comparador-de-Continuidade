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
    await p.waitForFunction(() => [...document.querySelectorAll('#regioes li')].some((li) => /(apareceu|diferente).*[6-9][.,]\d% do quadro.*Alta/s.test(li.textContent)))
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

test('câmera ao vivo: captura os dois takes, compara, desliga a câmera e avisa quando não há permissão', { timeout: 90000 }, async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? { ...CHROMIUM, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] } : {});
  try {
    const endereco = `http://localhost:${servidor.address().port}/`, p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1200, height: 800 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    if (NAVEGADOR !== 'chromium') await p.addInitScript(() => {
      const falsa = async () => {
        const c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = 640; c.height = 360;
        let n = 0;
        setInterval(() => { g.fillStyle = '#456'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fc8'; g.fillRect(200 + (n++ % 4), 80, 160, 200); }, 40);
        return c.captureStream(25);
      };
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {} });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: falsa, configurable: true });
    });
    await p.goto(endereco);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#abrirCamera');
    await p.waitForSelector('#capturar:enabled');
    assert.equal(await p.textContent('#capturar'), 'Capturar o take 1');
    assert.ok(!(await p.isVisible('#sobreposto')));
    await p.click('#capturar');
    await p.waitForSelector('#sobreposto:visible');
    assert.equal(await p.textContent('#capturar'), 'Capturar o take 2');
    for (const m of ['contorno', 'alternar', 'transparente']) await p.click(`[data-sobre=${m}]`);
    const faixa = await p.evaluateHandle(() => document.getElementById('camera').srcObject.getTracks()[0]);
    await p.click('#capturar');
    await p.waitForSelector('#tela:visible');
    assert.ok(!(await p.isVisible('#aoVivo')));
    assert.equal(await faixa.evaluate((f) => f.readyState), 'ended', 'a câmera desliga');
    assert.ok(await p.isVisible('#miniB') && await p.isEnabled('#salvar'));

    const sem = await b.newPage({ locale: 'pt-BR' });
    await sem.addInitScript(() => {
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {} });
      Object.defineProperty(navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('não', 'NotAllowedError'); }, configurable: true });
    });
    await sem.goto(endereco);
    await sem.waitForSelector('html[data-pronto]');
    await sem.click('#abrirCamera');
    await sem.waitForFunction(() => /não liberou a câmera/.test(document.querySelector('.lm-aviso')?.textContent ?? ''));
    assert.ok(!(await sem.isVisible('#aoVivo')));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});
