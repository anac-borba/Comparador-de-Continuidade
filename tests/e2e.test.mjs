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
        c.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;pointer-events:none';
        document.body.append(c);
        let n = 0;
        setInterval(() => { g.fillStyle = '#456'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#fc8'; g.fillRect(200 + (n++ % 4), 80, 160, 200); }, 40);
        return c.captureStream(25);
      };
      if (!navigator.mediaDevices) Object.defineProperty(navigator, 'mediaDevices', { value: {} });
      window.midiaDoTeste = navigator.mediaDevices;
      Object.defineProperty(window.MediaDevices?.prototype ?? navigator.mediaDevices, 'getUserMedia', { value: falsa, configurable: true });
    });
    await p.goto(endereco);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#abrirCamera');
    await p.waitForSelector('#capturar:enabled').catch(async (e) => { throw new Error(`${e.message}\n${JSON.stringify(await p.evaluate(() => { const v = document.getElementById('camera'), f = v.srcObject?.getTracks()[0]; return { pronto: v.readyState, parado: v.paused, largura: v.videoWidth, aberta: !document.getElementById('aoVivo').hidden, faixa: f && [f.readyState, f.muted], aviso: document.querySelector('.lm-aviso')?.textContent }; }))} ${erros}`); });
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
      window.midiaDoTeste = navigator.mediaDevices;
      Object.defineProperty(window.MediaDevices?.prototype ?? navigator.mediaDevices, 'getUserMedia', { value: async () => { throw new DOMException('não', 'NotAllowedError'); }, configurable: true });
    });
    await sem.goto(endereco);
    await sem.waitForSelector('html[data-pronto]');
    await sem.click('#abrirCamera');
    await sem.waitForFunction(() => /não liberou a câmera/.test(document.querySelector('.lm-aviso')?.textContent ?? ''));
    assert.ok(!(await sem.isVisible('#aoVivo')));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('pessoas à parte, situação de cada diferença, área ignorada, vários takes, lista e relatório', { timeout: 120000 }, async () => {
  const servidor = await servir('site');
  const b = await abrirNavegador();
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport: { width: 1360, height: 900 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#exemplo');
    await p.waitForSelector('html[data-pessoas=sim]', { timeout: 60000 });
    const quantas = () => p.locator('#regioes li').count();
    const antes = await quantas();
    assert.ok(antes > 0);
    await p.click('#regioes .abrir >> nth=0');
    await p.click('[data-marca=erro]');
    await p.fill('.nota', 'A garrafa saiu da mesa'); await p.dispatchEvent('.nota', 'change');
    assert.match(await p.textContent('#regioes li >> nth=0'), /Erro/);

    await p.setInputFiles('#fMais', 'exemplos/take1.jpg');
    await p.waitForFunction(() => document.querySelectorAll('#serie button').length === 2);
    await p.waitForFunction(() => /Take 3\s*0 diferenças/.test(document.querySelector('#serie').textContent));
    assert.equal(await p.textContent('#nomeB'), 'Take 3');
    await p.click('#serie button >> nth=0');
    assert.equal(await p.textContent('#nomeB'), 'Take 2');
    await p.waitForFunction((n) => document.querySelectorAll('#regioes li').length === n, antes);
    assert.match(await p.textContent('#regioes li >> nth=0'), /A garrafa saiu da mesa/);

    await p.click('#conferencia label >> nth=0');
    await p.fill('#textoItem', 'Relógio do ator'); await p.click('#novoItem button >> nth=0');
    await p.waitForFunction(() => /Relógio do ator/.test(document.querySelector('#conferencia').textContent));
    const baixa = p.waitForEvent('download');
    await p.click('#relatorio');
    let pdf = Buffer.alloc(0); for await (const c of await (await baixa).createReadStream()) pdf = Buffer.concat([pdf, c]);
    const texto = pdf.toString('latin1');
    assert.match(texto, /^%PDF-1\.4/); assert.match(texto, /A garrafa saiu da mesa/); assert.match(texto, /Conferidos: 1 de 6/);
    await p.click('#salvar');
    const proj = JSON.parse(await p.evaluate(() => localStorage.getItem('lumiere:projeto'))), salvo = proj.extras.continuidade[proj.comparacoes[0].id];
    assert.equal(salvo.take, 2); assert.ok(salvo.diferencas.some((d) => d.situacao === 'erro' && d.nota === 'A garrafa saiu da mesa'));

    await p.click('#marcarArea');
    await p.evaluate(() => scrollTo(0, 0));
    const q = await p.locator('#tela').boundingBox();
    await p.mouse.move(q.x + 2, q.y + 2); await p.mouse.down(); await p.mouse.move(q.x + q.width - 2, q.y + q.height - 2, { steps: 4 }); await p.mouse.up();
    await p.waitForFunction(() => document.querySelectorAll('#regioes li').length === 0);
    await p.click('#limparAreas');
    await p.waitForFunction((n) => document.querySelectorAll('#regioes li').length === n, antes);
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});

test('tour: passa pelos passos, fecha com Esc e não volta sozinho', async () => {
  const servidor = await servir('site');
  const b = await pw[NAVEGADOR].launch(NAVEGADOR === 'chromium' ? CHROMIUM : {});
  try {
    const p = await b.newPage({ locale: 'pt-BR', viewport: { width: 1280, height: 800 } }), erros = [];
    p.on('pageerror', (e) => erros.push(e.message));
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    await p.click('#lm-ajuda');
    await p.waitForSelector('.lm-tour');
    const passos = Number((await p.textContent('.lm-tour small')).split('/')[1]), textos = new Set();
    for (let i = 0; i < passos; i++) {
      textos.add(await p.textContent('.lm-tour p'));
      assert.equal(await p.locator('.lm-alvo').count(), 1);
      const q = await p.locator('.lm-tour').boundingBox();
      assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.width <= 1280 && q.y + q.height <= 800, `passo ${i + 1} fora da tela`);
      await p.click('[data-tour=proximo]');
    }
    assert.ok(passos >= 3 && textos.size === passos);
    assert.equal(await p.locator('.lm-tour, .lm-alvo').count(), 0);
    await p.click('#lm-ajuda');
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.lm-tour').count(), 0);
    assert.ok(await p.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith('lumiere:tour:'))));
    assert.deepEqual(erros, []);
  } finally { await b.close(); servidor.close(); }
});
