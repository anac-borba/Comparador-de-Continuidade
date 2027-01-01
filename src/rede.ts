interface Op { t: string; e: number[]; s: number; f: [number, number, number]; k?: number; p?: number; w?: [number, number]; b?: [number, number]; c?: boolean; m?: boolean }
interface Tensor { h: number; w: number; c: number; d: Float32Array }
export interface Rede { lado: number; rodar: (entrada: Float32Array) => Float32Array }

function meiaPrecisao(v: Uint16Array): Float32Array {
  const o = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) {
    const x = v[i], e = (x >> 10) & 31, f = x & 1023;
    o[i] = (x & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + f / 1024) : 2 ** -14 * (f / 1024));
  }
  return o;
}

function convolucao(x: Tensor, op: Op, W: Float32Array, B: Float32Array): Tensor {
  const [h, w, c] = op.f, k = op.k!, p = op.p!, ci = x.c, o = new Float32Array(h * w * c), X = x.d;
  const py = Math.max(0, (h - 1) * p + k - x.h) >> 1, px = Math.max(0, (w - 1) * p + k - x.w) >> 1;
  for (let y = 0, i = 0; y < h; y++) for (let z = 0; z < w; z++) for (let q = 0; q < c; q++, i++) {
    let s = B[q];
    for (let a = 0; a < k; a++) {
      const yy = y * p - py + a;
      if (yy < 0 || yy >= x.h) continue;
      for (let b = 0; b < k; b++) {
        const xx = z * p - px + b;
        if (xx < 0 || xx >= x.w) continue;
        let n = (yy * x.w + xx) * ci, m = ((q * k + a) * k + b) * ci;
        for (let r = 0; r < ci; r++) s += X[n++] * W[m++];
      }
    }
    o[i] = s;
  }
  return { h, w, c, d: o };
}

function porCanal(x: Tensor, op: Op, W: Float32Array, B: Float32Array): Tensor {
  const [h, w, c] = op.f, k = op.k!, p = op.p!, o = new Float32Array(h * w * c), X = x.d;
  const py = Math.max(0, (h - 1) * p + k - x.h) >> 1, px = Math.max(0, (w - 1) * p + k - x.w) >> 1;
  for (let y = 0; y < h; y++) for (let z = 0; z < w; z++) {
    const i = (y * w + z) * c;
    for (let q = 0; q < c; q++) o[i + q] = B[q];
    for (let a = 0; a < k; a++) {
      const yy = y * p - py + a;
      if (yy < 0 || yy >= x.h) continue;
      for (let b = 0; b < k; b++) {
        const xx = z * p - px + b;
        if (xx < 0 || xx >= x.w) continue;
        const n = (yy * x.w + xx) * c, m = (a * k + b) * c;
        for (let q = 0; q < c; q++) o[i + q] += X[n + q] * W[m + q];
      }
    }
  }
  return { h, w, c, d: o };
}

/** Cada ponto vira um quadrado de 2 por 2. */
function transposta(x: Tensor, op: Op, W: Float32Array, B: Float32Array): Tensor {
  const [h, w, c] = op.f, o = new Float32Array(h * w * c);
  for (let y = 0; y < h; y++) for (let z = 0; z < w; z++) for (let q = 0; q < c; q++) {
    const n = ((y >> 1) * x.w + (z >> 1)) * x.c, m = ((q * 2 + (y & 1)) * 2 + (z & 1)) * x.c;
    let s = B[q];
    for (let r = 0; r < x.c; r++) s += x.d[n + r] * W[m + r];
    o[(y * w + z) * c + q] = s;
  }
  return { h, w, c, d: o };
}

function ampliar(x: Tensor, op: Op): Tensor {
  const [h, w, c] = op.f, o = new Float32Array(h * w * c);
  const de = (i: number, n: number, N: number) => Math.max(0, op.c ? (i * (n - 1)) / (N - 1) : op.m ? ((i + 0.5) * n) / N - 0.5 : (i * n) / N);
  for (let y = 0; y < h; y++) {
    const fy = de(y, x.h, h), y0 = Math.floor(fy), y1 = Math.min(x.h - 1, y0 + 1), a = fy - y0;
    for (let z = 0; z < w; z++) {
      const fx = de(z, x.w, w), x0 = Math.floor(fx), x1 = Math.min(x.w - 1, x0 + 1), b = fx - x0;
      for (let q = 0; q < c; q++) o[(y * w + z) * c + q] = (x.d[(y0 * x.w + x0) * c + q] * (1 - b) + x.d[(y0 * x.w + x1) * c + q] * b) * (1 - a) + (x.d[(y1 * x.w + x0) * c + q] * (1 - b) + x.d[(y1 * x.w + x1) * c + q] * b) * a;
    }
  }
  return { h, w, c, d: o };
}

const ATIVA: Record<string, (v: number) => number> = { RELU: (v) => (v > 0 ? v : 0), HARD_SWISH: (v) => (v <= -3 ? 0 : v >= 3 ? v : (v * (v + 3)) / 6), LOGISTIC: (v) => 1 / (1 + Math.exp(-v)) };

/** Roda uma rede neural pequena só com JavaScript. Nada sai do navegador e a página não precisa de permissão extra. */
export function lerRede(arquivo: ArrayBuffer): Rede {
  const n = new DataView(arquivo).getUint32(0, true), { entrada, saida, ops } = JSON.parse(new TextDecoder().decode(new Uint8Array(arquivo, 4, n))) as { entrada: number; saida: number; ops: Op[] };
  const tudo = meiaPrecisao(new Uint16Array(arquivo.slice(4 + n))), peso = ([i, q]: [number, number]) => tudo.subarray(i, i + q);
  const lado = ops[0].f[0] * (ops[0].p ?? 1);
  return {
    lado,
    rodar(dados) {
      const v = new Map<number, Tensor>([[entrada, { h: lado, w: lado, c: 3, d: dados }]]);
      for (const op of ops) {
        const x = v.get(op.e[0])!, [h, w, c] = op.f;
        let r: Tensor;
        if (op.t === 'CONV_2D') r = convolucao(x, op, peso(op.w!), peso(op.b!));
        else if (op.t === 'DEPTHWISE_CONV_2D') r = porCanal(x, op, peso(op.w!), peso(op.b!));
        else if (op.t === 'TRANSPOSTA') r = transposta(x, op, peso(op.w!), peso(op.b!));
        else if (op.t === 'RESIZE_BILINEAR') r = ampliar(x, op);
        else if (op.t === 'AVERAGE_POOL_2D') {
          const d = new Float32Array(c), t = x.h * x.w;
          for (let i = 0; i < x.d.length; i++) d[i % c] += x.d[i] / t;
          r = { h, w, c, d };
        } else if (op.t === 'ADD' || op.t === 'MUL') {
          const y = v.get(op.e[1])!, [g, p] = x.d.length >= y.d.length ? [x, y] : [y, x], um = p.d.length === c && g.d.length !== c, soma = op.t === 'ADD';
          const d = new Float32Array(g.d.length);
          for (let i = 0; i < d.length; i++) { const b = p.d[um ? i % c : i]; d[i] = soma ? g.d[i] + b : g.d[i] * b; }
          r = { h, w, c, d };
        } else r = { h, w, c, d: x.d.map(ATIVA[op.t]) };
        v.set(op.s, r);
      }
      return v.get(saida)!.d;
    },
  };
}
