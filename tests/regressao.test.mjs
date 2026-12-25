import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
const servir = (pasta) => new Promise((ok) => {
  const s = createServer(async (req, res) => {
    const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
    try { const corpo = await readFile(join(pasta, caminho)); res.writeHead(200, { 'content-type': TIPOS[extname(caminho)] ?? 'application/octet-stream' }); res.end(corpo); }
    catch { res.writeHead(404); res.end(); }
  }).listen(0, () => ok(s));
});
const BASE = 'tests/referencia-visual.json';
const grade = (seletor) => (sel) => {
  const fonte = document.querySelector(sel);
  const cv = document.createElement('canvas'); cv.width = 12; cv.height = 6;
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(fonte, 0, 0, 12, 6);
  return Array.from(g.getImageData(0, 0, 12, 6).data).filter((_, i) => i % 4 !== 3);
};

test('regressão visual: o exemplo comparado em cortina e no mapa de diferenças continua igual (grade 12×6, tolerância 6/255)', async () => {
  const servidor = await servir('site');
  const b = await chromium.launch({ executablePath: process.env.CHROME_PATH ?? '/usr/bin/google-chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const p = await b.newPage({ bypassCSP: true, locale: 'pt-BR', viewport: { width: 1360, height: 860 }, colorScheme: 'dark' });
    await p.goto(`http://localhost:${servidor.address().port}/`);
    await p.waitForSelector('html[data-pronto]');
    const medir = async (seletor) => p.evaluate(grade(), seletor);
    const atual = {};
    await p.click('#exemplo');
    await p.waitForFunction(() => document.querySelectorAll('#regioes li[data-i]').length > 0);
    atual.cortina = await medir('#tela');
    await p.click('[data-visao="mapa"]');
    atual.mapa = await medir('#tela');
    if (!existsSync(BASE) || process.env.ATUALIZAR_REFERENCIA) { await writeFile(BASE, JSON.stringify(atual)); return; }
    const ref = JSON.parse(await readFile(BASE, 'utf8'));
    for (const k of Object.keys(ref)) {
      const pior = Math.max(...ref[k].map((v, i) => Math.abs(v - atual[k][i])));
      assert.ok(pior <= 6, `${k}: diferença máxima ${pior}/255`);
    }
  } finally {
    await b.close();
    servidor.close();
  }
});
