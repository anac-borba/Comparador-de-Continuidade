import { desfocar, paraLab, type ImagemRGBA } from './continuidade';

interface Ponto { x: number; y: number }
type Matriz = number[];
/** Para cada ponto do take 1, onde ele está no take 2, na escala de trabalho. */
export interface Campo { w: number; h: number; x: Float32Array; y: Float32Array; /** Quanto a câmera andou, em pixels da escala de trabalho. */ camera: number }

const LARGURA = 480;
const aplicar = (m: Matriz, x: number, y: number): Ponto => { const w = m[6] * x + m[7] * y + 1; return { x: (m[0] * x + m[1] * y + m[2]) / w, y: (m[3] * x + m[4] * y + m[5]) / w }; };

function resolver(A: number[][], b: number[]): number[] | null {
  const n = b.length, M = A.map((l, i) => [...l, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[p][c])) p = i;
    if (Math.abs(M[p][c]) < 1e-10) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let i = 0; i < n; i++) if (i !== c) { const f = M[i][c] / M[c][c]; for (let j = c; j <= n; j++) M[i][j] -= f * M[c][j]; }
  }
  return M.map((l, i) => l[n] / l[i]);
}

/** Mínimos quadrados. Com poucos pontos, só posição, giro e tamanho; com muitos, também a perspectiva. */
function ajustar(de: Ponto[], para: Ponto[], perspectiva: boolean): Matriz | null {
  const E = LARGURA, n = perspectiva ? 8 : 4, A = Array.from({ length: n }, () => new Array<number>(n).fill(0)), b = new Array<number>(n).fill(0);
  const somar = (l: number[], v: number) => { for (let i = 0; i < n; i++) { b[i] += l[i] * v; for (let j = 0; j < n; j++) A[i][j] += l[i] * l[j]; } };
  de.forEach((p, i) => {
    const x = p.x / E, y = p.y / E, u = para[i].x / E, v = para[i].y / E;
    if (perspectiva) { somar([x, y, 1, 0, 0, 0, -x * u, -y * u], u); somar([0, 0, 0, x, y, 1, -x * v, -y * v], v); } else { somar([x, -y, 1, 0], u); somar([y, x, 0, 1], v); }
  });
  for (let i = 0; i < n; i++) A[i][i] += perspectiva && i > 5 ? 1e-4 : 1e-9;
  const s = resolver(A, b);
  if (!s) return null;
  return perspectiva ? [s[0], s[1], s[2] * E, s[3], s[4], s[5] * E, s[6] / E, s[7] / E] : [s[0], -s[1], s[2] * E, s[1], s[0], s[3] * E, 0, 0];
}

function relevo(L: Float32Array, w: number, h: number) { const f = desfocar(L, w, h, 6), d = L.map((v, k) => v - f[k]), e = desfocar(d.map(Math.abs), w, h, 10); return d.map((v, k) => v / (e[k] + 1.5)); }

function reduzir(m: Float32Array, w: number, h: number, f: number) {
  const W = Math.floor(w / f), H = Math.floor(h / f), o = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) s += m[(y * f + j) * w + x * f + i]; o[y * W + x] = s / (f * f); }
  return { m: o, w: W, h: H };
}

/** Deslocamento geral, mesmo quando a câmera andou quase metade do quadro. */
function grosso(a: Float32Array, b: Float32Array, w: number, h: number): Ponto {
  const A = reduzir(a, w, h, 4), B = reduzir(b, w, h, 4), rx = Math.floor(A.w * 0.4), ry = Math.floor(A.h * 0.4);
  let melhor = { x: 0, y: 0, v: -Infinity };
  for (let dy = -ry; dy <= ry; dy++) for (let dx = -rx; dx <= rx; dx++) {
    let ab = 0, aa = 0, bb = 0;
    for (let y = Math.max(0, -dy); y < Math.min(A.h, A.h - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(A.w, A.w - dx); x++) { const p = A.m[y * A.w + x], q = B.m[(y + dy) * A.w + x + dx]; ab += p * q; aa += p * p; bb += q * q; }
    const v = ab / Math.sqrt(aa * bb + 1e-6) - 0.0004 * Math.hypot(dx, dy);
    if (v > melhor.v) melhor = { x: dx * 4, y: dy * 4, v };
  }
  return melhor;
}

/** O pedaço de `b` mais parecido com o de `a` em volta de onde ele deveria estar. */
function achar(a: Float32Array, b: Float32Array, w: number, h: number, p: Ponto, perto: Ponto, r: number, alcance: number) {
  const X = Math.round(perto.x), Y = Math.round(perto.y), px = Math.round(p.x), py = Math.round(p.y);
  let melhor = { x: X, y: Y, v: -1 };
  const nota = (cx: number, cy: number) => {
    if (cx < r || cy < r || cx >= w - r || cy >= h - r) return -1;
    let ab = 0, aa = 0, bb = 0;
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const m = a[(py + j) * w + px + i], q = b[(cy + j) * w + cx + i]; ab += m * q; aa += m * m; bb += q * q; }
    return ab / Math.sqrt(aa * bb + 1e-6);
  };
  for (let y = Y - alcance; y <= Y + alcance; y++) for (let x = X - alcance; x <= X + alcance; x++) { const v = nota(x, y); if (v > melhor.v) melhor = { x, y, v }; }
  const fino = (e: number, m: number, d: number) => { const c = e - 2 * m + d; return Math.abs(c) < 1e-6 || e < 0 || d < 0 ? 0 : Math.max(-0.5, Math.min(0.5, (e - d) / (2 * c))); };
  return { x: melhor.x + fino(nota(melhor.x - 1, melhor.y), melhor.v, nota(melhor.x + 1, melhor.y)), y: melhor.y + fino(nota(melhor.x, melhor.y - 1), melhor.v, nota(melhor.x, melhor.y + 1)), v: melhor.v };
}

function cantos(m: Float32Array, w: number, h: number, max = 140): Ponto[] {
  const M = 12, o: (Ponto & { f: number })[] = [];
  for (let y = M; y < h - M; y += 3) for (let x = M; x < w - M; x += 3) {
    let xx = 0, yy = 0, xy = 0;
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const k = (y + j) * w + x + i, gx = m[k + 1] - m[k - 1], gy = m[k + w] - m[k - w]; xx += gx * gx; yy += gy * gy; xy += gx * gy; }
    o.push({ x, y, f: (xx + yy) / 2 - Math.hypot((xx - yy) / 2, xy) });
  }
  o.sort((p, q) => q.f - p.f);
  const bons: Ponto[] = [], corte = (o[0]?.f ?? 0) * 0.01;
  for (const p of o) { if (bons.length >= max || p.f <= corte) break; if (bons.every((q) => Math.hypot(p.x - q.x, p.y - q.y) >= 16)) bons.push(p); }
  return bons;
}

/** A transformação que o maior grupo de pontos confirma. Quem se mexeu sozinho fica de fora. */
function concordar(de: Ponto[], para: Ponto[]): { m: Matriz; dentro: number } | null {
  const quem = (m: Matriz, t: number) => de.flatMap((p, i) => { const q = aplicar(m, p.x, p.y); return Math.hypot(q.x - para[i].x, q.y - para[i].y) < t ? [i] : []; });
  let melhor: number[] = [], semente = 7;
  const sorteio = (n: number) => { semente = (semente * 16807) % 2147483647; return semente % n; };
  for (let k = 0; k < 700; k++) {
    const i = sorteio(de.length), j = sorteio(de.length);
    if (Math.hypot(de[i].x - de[j].x, de[i].y - de[j].y) < 30) continue;
    const m = ajustar([de[i], de[j]], [para[i], para[j]], false);
    if (!m || Math.abs(Math.hypot(m[0], m[3]) - 1) > 0.35) continue;
    const d = quem(m, 5);
    if (d.length > melhor.length) melhor = d;
  }
  if (melhor.length < 6) return null;
  let m: Matriz | null = null;
  for (let v = 0; v < 4; v++) {
    m = ajustar(melhor.map((i) => de[i]), melhor.map((i) => para[i]), melhor.length >= 14 && v > 0);
    if (!m) return null;
    const d = quem(m, 3.5);
    if (d.length < 6) return null;
    melhor = d;
  }
  return { m: m!, dentro: melhor.length };
}

/** Corrige o que a perspectiva não explica: objetos perto e longe andam diferente quando a câmera muda de lugar. */
function paralaxe(a: Float32Array, b: Float32Array, w: number, h: number, m: Matriz) {
  const P = 12, nx = Math.ceil(w / P) + 1, ny = Math.ceil(h / P) + 1, R = 8;
  let dx: Float32Array = new Float32Array(nx * ny), dy: Float32Array = new Float32Array(nx * ny);
  const ok = new Uint8Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const p = { x: Math.max(R, Math.min(w - R - 1, i * P)), y: Math.max(R, Math.min(h - R - 1, j * P)) }, q = aplicar(m, p.x, p.y), r = achar(a, b, w, h, p, q, R, 9);
    if (r.v > 0.72) { ok[j * nx + i] = 1; dx[j * nx + i] = r.x - q.x; dy[j * nx + i] = r.y - q.y; }
  }
  for (let v = 0; v < 2; v++) {
    const ox = new Float32Array(dx), oy = new Float32Array(dy);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const xs: number[] = [], ys: number[] = [];
      for (let y = Math.max(0, j - 2); y <= Math.min(ny - 1, j + 2); y++) for (let x = Math.max(0, i - 2); x <= Math.min(nx - 1, i + 2); x++) if (v || ok[y * nx + x]) { xs.push(dx[y * nx + x]); ys.push(dy[y * nx + x]); }
      const meio = (l: number[]) => (l.length < 4 ? 0 : l.sort((p, q) => p - q)[l.length >> 1]);
      ox[j * nx + i] = meio(xs); oy[j * nx + i] = meio(ys);
    }
    dx = ox; dy = oy;
  }
  return (x: number, y: number): Ponto => {
    const u = x / P, v = y / P, i = Math.min(nx - 2, Math.floor(u)), j = Math.min(ny - 2, Math.floor(v)), f = u - i, g = v - j, k = j * nx + i, em = (d: Float32Array) => (d[k] * (1 - f) + d[k + 1] * f) * (1 - g) + (d[k + nx] * (1 - f) + d[k + nx + 1] * f) * g, q = aplicar(m, x, y);
    return { x: q.x + em(dx), y: q.y + em(dy) };
  };
}

/** Nulo quando a câmera só deslizou alguns pixels, caso em que a comparação direta já resolve, ou quando não há pontos para seguir. */
export function alinhar(imgA: ImagemRGBA, imgB: ImagemRGBA): Campo | null {
  const la = paraLab(imgA, Math.min(LARGURA, imgA.width)), lb = paraLab(imgB, la.w), w = la.w, h = Math.min(la.h, lb.h);
  if (w < 120 || h < 60) return null;
  const a = relevo(la.L.slice(0, w * h), w, h), b = relevo(lb.L.slice(0, w * h), w, h), g = grosso(a, b, w, h), de: Ponto[] = [], para: Ponto[] = [];
  for (const p of cantos(a, w, h)) { const r = achar(a, b, w, h, p, { x: p.x + g.x, y: p.y + g.y }, 7, 14); if (r.v > 0.72) { de.push(p); para.push(r); } }
  if (de.length < 8) return null;
  const c = concordar(de, para);
  if (!c || c.dentro < de.length * 0.25) return null;
  const quinas = [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => { const q = aplicar(c.m, x, y); return [q.x - x, q.y - y]; }), meio = aplicar(c.m, w / 2, h / 2), cx = meio.x - w / 2, cy = meio.y - h / 2;
  if (quinas.some(([x, y]) => Math.abs(x) > w * 0.6 || Math.abs(y) > h * 0.7)) return null;
  const torto = Math.max(...quinas.map(([x, y]) => Math.hypot(x - cx, y - cy)));
  if (torto < 2.2 && Math.hypot(cx, cy) < 15) return null;
  const onde = paralaxe(a, b, w, h, c.m), x = new Float32Array(w * h), y = new Float32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const p = onde(i, j); x[j * w + i] = p.x; y[j * w + i] = p.y; }
  return { w, h, x, y, camera: Math.max(Math.hypot(cx, cy), torto) };
}

/** O take 2 visto do lugar da câmera do take 1. Onde o take 2 não filmou, fica transparente. */
export function endireitar(img: ImagemRGBA, c: Campo, largura: number, altura: number) {
  const o = new Uint8ClampedArray(largura * altura * 4), e = img.width / c.w, d = img.data, W = img.width, H = img.height;
  for (let y = 0; y < altura; y++) for (let x = 0; x < largura; x++) {
    const u = Math.max(0, Math.min(c.w - 1.001, ((x + 0.5) * c.w) / largura - 0.5)), v = Math.max(0, Math.min(c.h - 1.001, ((y + 0.5) * c.w) / largura - 0.5)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * c.w + i;
    const em = (m: Float32Array) => (m[k] * (1 - f) + m[k + 1] * f) * (1 - g) + (m[k + c.w] * (1 - f) + m[k + c.w + 1] * f) * g, X = (em(c.x) + 0.5) * e - 0.5, Y = (em(c.y) + 0.5) * e - 0.5;
    if (X < 0 || Y < 0 || X > W - 1 || Y > H - 1) continue;
    const x0 = Math.min(W - 2, Math.floor(X)), y0 = Math.min(H - 2, Math.floor(Y)), p = X - x0, q = Y - y0, s = (y0 * W + x0) * 4, t = (y * largura + x) * 4;
    for (let n = 0; n < 3; n++) o[t + n] = (d[s + n] * (1 - p) + d[s + 4 + n] * p) * (1 - q) + (d[s + W * 4 + n] * (1 - p) + d[s + W * 4 + 4 + n] * p) * q;
    o[t + 3] = 255;
  }
  return o;
}
