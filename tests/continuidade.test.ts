import { comparar } from '../src/continuidade';
import { readFileSync } from 'node:fs';
import { lerRede } from '../src/rede';
import { alinhar, endireitar } from '../src/alinhamento';
import { acharPessoas, recortes } from '../src/pessoas';
import { aconselhar, encaixar, niveis } from '../src/guia';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/continuidade.ts';

function cena(w, h, { deslocX = 0, quadrado = false, brilho = 0, corPessoa = [60, 90, 160] } = {}) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const sx = x - deslocX;
      let c = [70 + (sx * 60) / w, 70, 80 + (y * 40) / h];
      if (sx > 40 && sx < 90 && y > 30 && y < 150) c = corPessoa;
      if (sx > 160 && sx < 260 && y > 90 && y < 150) c = [150 + ((sx >> 3) % 2) * 40, 120, 90];
      if (quadrado && sx > 120 && sx < 150 && y > 140 && y < 170) c = [200 + ((sx + y) % 6) * 8, 40, 40];
      const i = (y * w + x) * 4;
      data[i] = c[0] + brilho; data[i + 1] = c[1] + brilho; data[i + 2] = c[2] + brilho; data[i + 3] = 255;
    }
  return { data, width: w, height: h };
}

test('takes iguais não geram diferenças', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200));
  assert.equal(r.regioes.length, 0);
  assert.equal(r.achados.length, 0);
});

test('objeto novo aparece como região no lugar certo', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { quadrado: true }));
  assert.equal(r.regioes.length, 1);
  const g = r.regioes[0];
  assert.ok(g.x <= 125 && g.x + g.w >= 145 && g.y <= 145 && g.y + g.h >= 165, JSON.stringify(g));
  assert.equal(g.tipo, 'apareceu');
});

test('objeto que some é reconhecido', () => {
  const r = C.comparar(cena(320, 200, { quadrado: true }), cena(320, 200));
  assert.equal(r.regioes[0].tipo, 'sumiu');
});

test('figurino com outra cor', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { corPessoa: [70, 150, 80] }));
  assert.equal(r.regioes.length, 1);
  assert.equal(r.regioes[0].tipo, 'cor');
});

test('a luz que muda sobre a mesma superfície é menos grave que uma troca de cor', () => {
  const parede = (ganho: number, listra = 8) => {
    const c = cena(320, 200);
    for (let y = 20; y < 150; y++) for (let x = 170; x < 300; x++) {
      const i = (y * 320 + x) * 4, v = (70 + (((x / listra) | 0) % 2) * 40 + ((y / 11) | 0) % 2 * 20) * ganho;
      c.data[i] = v; c.data[i + 1] = v * 0.85; c.data[i + 2] = v * 0.6;
    }
    return c;
  };
  const luz = C.comparar(parede(1), parede(1.45)).regioes[0];
  assert.equal(luz.tipo, 'mais-claro');
  assert.equal(luz.soLuz, true);
  assert.equal(luz.gravidade, 'media');
});

test('câmera deslocada é compensada e informada', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { deslocX: 6 }));
  assert.equal(r.deslocamento.dx, 6);
  assert.equal(r.regioes.length, 0);
  assert.equal(r.achados[0].codigo, 'camera');
});

test('mudança de exposição geral vira achado global, não região', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { brilho: 25 }));
  assert.equal(r.regioes.length, 0);
  assert.ok(r.achados.some((a) => a.codigo === 'mais-clara'), JSON.stringify(r.achados));
});

test('luz mais quente é avisada mesmo com quase todo o quadro preto', () => {
  const escura = (azul: number) => {
    const c = cena(320, 200);
    for (let i = 0; i < c.data.length; i += 4) {
      const x = (i / 4) % 320, aceso = x > 160 && x < 230;
      c.data.set(aceso ? [150, 145, azul + (x % 9)] : [4, 4, 4], i);
    }
    return c;
  };
  const r = C.comparar(escura(140), escura(110));
  assert.ok(r.achados.some((a) => a.codigo === 'mais-quente'), JSON.stringify(r.achados));
  assert.equal(r.regioes.length, 0);
});

test('câmera ao vivo: diz para que lado levar a câmera e reconhece o enquadramento igual', () => {
  const cenaDeslocada = (ox: number, oy: number) => {
    const w = 480, h = 270, data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x - ox, v = y - oy, dentro = (a: number, b: number, c: number, d: number) => u > a && u < c && v > b && v < d;
      const c = dentro(90, 60, 170, 210) ? [200, 90, 60] : dentro(260, 130, 400, 180) ? [70, 110, 190] : dentro(330, 40, 360, 120) ? [230, 220, 190] : [60 + u / 12, 62, 70];
      data.set([...c, 255], (y * w + x) * 4);
    }
    return niveis({ width: w, height: h, data });
  };
  const take1 = cenaDeslocada(0, 0), olhar = (x: number, y: number) => encaixar(take1, cenaDeslocada(x, y));
  assert.equal(aconselhar(olhar(0, 0)), 'igual');
  const r = olhar(36, 6);
  assert.ok(Math.abs(r.dx - 36 / 480) < 0.006 && Math.abs(r.dy - 6 / 480) < 0.006, JSON.stringify(r));
  assert.equal(aconselhar(r), 'direita');
  assert.equal(aconselhar(olhar(-24, 0)), 'esquerda');
  assert.equal(aconselhar(olhar(4, 30)), 'baixo');
  assert.equal(aconselhar(olhar(0, -20)), 'cima');
  const nada = niveis({ width: 480, height: 270, data: new Uint8ClampedArray(480 * 270 * 4).fill(40) });
  assert.equal(aconselhar(encaixar(take1, nada)), null);
});


const tela = (w: number, h: number, pinta: (x: number, y: number) => [number, number, number]) => { const data = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...pinta(x, y), 255], (y * w + x) * 4); return { width: w, height: h, data }; };
const fundo = (x: number, y: number): [number, number, number] => { const v = 120 + 14 * Math.sin(x / 9 + Math.sin(y / 23) * 3) + 12 * Math.cos(y / 11 + x / 71); return [v, v, v]; };

test('uma mudança que pega pessoa e cenário vira duas, e a da pessoa fica marcada', () => {
  const W = 480, H = 270, a = tela(W, H, fundo), b = tela(W, H, (x, y) => (x > 150 && x < 330 && y > 100 && y < 180 ? [200, 60, 40] : fundo(x, y)));
  const m = new Float32Array(W * H).map((_, k) => (k % W < 240 ? 1 : 0)), nada = new Float32Array(W * H);
  assert.equal(comparar(a, b).regioes.length, 1);
  const r = comparar(a, b, { pessoas: { a: nada, b: m, w: W, h: H } }).regioes;
  assert.deepEqual(r.map((x) => !!x.pessoa).sort(), [false, true]);
});

test('uma área ignorada não entra nas diferenças nem na exposição geral', () => {
  const W = 480, H = 270, a = tela(W, H, fundo), b = tela(W, H, (x, y) => (x < 290 ? [250, 250, 250] : fundo(x, y)));
  const r = comparar(a, b, { ignorar: [{ x: 0, y: 0, w: 0.62, h: 1 }] });
  assert.equal(r.regioes.length, 0);
  assert.equal(r.achados.length, 0);
});

test('a rede acha a pessoa do quadro de exemplo e deixa o cenário de fora', async () => {
  const b = readFileSync('modelos/pessoas.bin'), rede = lerRede(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer), cru = readFileSync('tests/fixtures/pessoa-128.rgb');
  const img = tela(128, 128, (x, y) => { const i = (y * 128 + x) * 3; return [cru[i], cru[i + 1], cru[i + 2]]; }), m = acharPessoas(img, rede, 64, 64);
  const media = (x0: number, y0: number, x1: number, y1: number) => { let s = 0, n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { s += m[y * 64 + x]; n++; } return s / n; };
  assert.ok(media(18, 28, 25, 42) > 0.9, 'corpo');
  assert.ok(media(50, 4, 62, 40) < 0.1, 'fundo');
  assert.ok(recortes(1600, 900).every(([x, y, l]) => x >= 0 && y >= 0 && x + l <= 1600.01 && y + l <= 900.01));
});

test('câmera na mão: gira, aproxima e anda, e só a mudança de verdade aparece', () => {
  const W = 480, H = 270, cena = (x: number, y: number, mudou: boolean) => {
    const sorte = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5; return v - Math.floor(v); };
    const i = Math.floor(x / 22), j = Math.floor(y / 22), f = x / 22 - i, g = y / 22 - j, v = (sorte(i, j) * (1 - f) + sorte(i + 1, j) * f) * (1 - g) + (sorte(i, j + 1) * (1 - f) + sorte(i + 1, j + 1) * f) * g, c = [40 + 170 * v, 50 + 130 * v, 60 + 90 * v];
    if (x > 120 && x < 170 && y > 60 && y < 130) return [200, 190, 60];
    return mudou && Math.hypot(x - 300, y - 160) < 24 ? [30, 60, 220] : c;
  };
  const quadro = (mao: boolean) => { const data = new Uint8ClampedArray(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - W / 2, v = y - H / 2, g = 0.04, e = 1.05, X = mao ? (u * Math.cos(g) - v * Math.sin(g)) / e + W / 2 - 42 : x, Y = mao ? (u * Math.sin(g) + v * Math.cos(g)) / e + H / 2 + 18 : y; data.set([...cena(X, Y, mao), 255], (y * W + x) * 4); } return { width: W, height: H, data }; };
  const a = quadro(false), b = quadro(true), campo = alinhar(a, b);
  assert.ok(campo && Math.abs(campo.camera - 46) < 12, String(campo?.camera));
  const r = comparar(a, { width: W, height: H, data: endireitar(b, campo!, W, H) }, { endireitado: campo!.camera });
  assert.equal(r.regioes.length, 1, JSON.stringify(r.regioes));
  const q = r.regioes[0];
  assert.ok(Math.hypot(q.x + q.w / 2 - 300, q.y + q.h / 2 - 160) < 8);
  assert.ok(r.achados.some((x) => x.codigo === 'camera'));
});

test('câmera parada não passa pelo alinhamento em perspectiva', () => {
  const W = 480, H = 270, data = new Uint8ClampedArray(W * H * 4).map((_, i) => { const k = i >> 2, x = k % W, y = (k / W) | 0; return i % 4 === 3 ? 255 : 120 + 60 * Math.sin(x / 9) * Math.cos(y / 11); });
  assert.equal(alinhar({ width: W, height: H, data }, { width: W, height: H, data }), null);
});
