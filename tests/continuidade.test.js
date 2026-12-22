const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../continuidade.js');

// Cena sintética: fundo com gradiente e alguns retângulos com textura.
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
  assert.equal(g.tipo, 'Algo apareceu no take 2');
});

test('objeto que some é reconhecido', () => {
  const r = C.comparar(cena(320, 200, { quadrado: true }), cena(320, 200));
  assert.equal(r.regioes[0].tipo, 'Algo sumiu no take 2');
});

test('figurino com outra cor', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { corPessoa: [70, 150, 80] }));
  assert.equal(r.regioes.length, 1);
  assert.equal(r.regioes[0].tipo, 'Cor diferente');
});

test('câmera deslocada é compensada e informada', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { deslocX: 6 }));
  assert.equal(r.deslocamento.dx, 6);
  assert.equal(r.regioes.length, 0);
  assert.match(r.achados[0], /câmera mudou de posição/);
});

test('mudança de exposição geral vira achado global, não região', () => {
  const r = C.comparar(cena(320, 200), cena(320, 200, { brilho: 25 }));
  assert.equal(r.regioes.length, 0);
  assert.ok(r.achados.some((a) => /mais clara/.test(a)), r.achados.join(' | '));
});
