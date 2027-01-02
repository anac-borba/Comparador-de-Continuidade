export type TipoDiferenca = 'apareceu' | 'sumiu' | 'cor' | 'mais-claro' | 'mais-escuro';
export type Gravidade = 'alta' | 'media' | 'baixa';
export interface Regiao { x: number; y: number; w: number; h: number; area: number; deltaE: number; tipo: TipoDiferenca; gravidade?: Gravidade; /** A superfície é a mesma nos dois takes, e só a luz sobre ela mudou. */ soLuz?: boolean; /** A mudança está no corpo ou na roupa de alguém. */ pessoa?: boolean }
export interface Achado { codigo: 'camera' | 'mais-clara' | 'mais-escura' | 'mais-quente' | 'mais-fria'; valor: number }
export interface ImagemRGBA { width: number; height: number; data: ArrayLike<number> }
export interface Area { x: number; y: number; w: number; h: number }
const LARGURA_TRABALHO = 480;

export function paraLab(img: ImagemRGBA, largura: number) {
  const esc = img.width / largura;
  const w = largura, h = Math.max(1, Math.round(img.height / esc));
  const L = new Float32Array(w * h), A = new Float32Array(w * h), B = new Float32Array(w * h);
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const tab = new Float32Array(256); for (let i = 0; i < 256; i++) tab[i] = lin(i);
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * esc), y1 = Math.max(y0 + 1, Math.floor((y + 1) * esc));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * esc), x1 = Math.max(x0 + 1, Math.floor((x + 1) * esc));
      let r = 0, g = 0, b = 0, n = 0;
      for (let yy = y0; yy < y1 && yy < img.height; yy++)
        for (let xx = x0; xx < x1 && xx < img.width; xx++) {
          const i = (yy * img.width + xx) * 4;
          r += tab[img.data[i]]; g += tab[img.data[i + 1]]; b += tab[img.data[i + 2]]; n++;
        }
      r /= n; g /= n; b /= n;
      const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
      const Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
      const Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
      const k = y * w + x;
      L[k] = 116 * Y - 16; A[k] = 500 * (X - Y); B[k] = 200 * (Y - Z);
    }
  }
  return { L, A, B, w, h, escala: esc };
}

export function bordas(lab) {
  const { L, w, h } = lab, G = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const k = y * w + x;
      G[k] = Math.abs(L[k + 1] - L[k - 1]) + Math.abs(L[k + w] - L[k - w]);
    }
  return G;
}

export function estimarDeslocamento(ga, gb, w, h, raio, fora = (_: number) => false) {
  const margem = raio + 1, pula = Uint8Array.from({ length: w * h }, (_, k) => +fora(k));
  let melhor = { dx: 0, dy: 0, custo: Infinity };
  for (let dy = -raio; dy <= raio; dy++)
    for (let dx = -raio; dx <= raio; dx++) {
      let s = 0;
      for (let y = margem; y < h - margem; y += 2)
        for (let x = margem; x < w - margem; x += 2) if (!pula[y * w + x]) s += Math.abs(ga[y * w + x] - gb[(y + dy) * w + (x + dx)]);
      if (s < melhor.custo) melhor = { dx, dy, custo: s };
    }
  return melhor;
}

/** Luminosidade abaixo da qual o preto esconde a cor da luz. */
const PRETO = 12;

const mediana = (arr) => { const c = Float32Array.from(arr).sort(); return c.length ? c[c.length >> 1] : 0; };

export function desfocar(m, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0, n = 0;
    for (let x = -r; x < w; x++) {
      if (x + r < w) { s += m[y * w + x + r]; n++; }
      if (x - r - 1 >= 0) { s -= m[y * w + x - r - 1]; n--; }
      if (x >= 0) tmp[y * w + x] = s / n;
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0, n = 0;
    for (let y = -r; y < h; y++) {
      if (y + r < h) { s += tmp[(y + r) * w + x]; n++; }
      if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; }
      if (y >= 0) out[y * w + x] = s / n;
    }
  }
  return out;
}

export function comparar(imgA: ImagemRGBA, imgB: ImagemRGBA, opcoes?: { limiar?: number; areaMinima?: number; raio?: number; /** Onde há gente em cada take, em grades de mesma proporção que a imagem. */ pessoas?: { a: Float32Array; b: Float32Array; w: number; h: number }; /** Partes do quadro que não contam, de 0 a 1. */ ignorar?: Area[]; /** O take 2 já foi posto na posição de câmera do take 1, que andou estes pixels. Onde ele é transparente, não há o que comparar. */ endireitado?: number }) {
  const op = Object.assign({ limiar: 11, areaMinima: 0.002, raio: 16 }, opcoes || {});
  const la = paraLab(imgA, Math.min(LARGURA_TRABALHO, imgA.width));
  const lb = paraLab(imgB, la.w);
  const w = la.w, h = Math.min(la.h, lb.h);

  const reto = op.endireitado !== undefined, vazio = new Uint8Array(w * h);
  if (reto) {
    const cru = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cru[y * w + x] = imgB.data[(Math.min(imgB.height - 1, Math.floor((y + 0.5) * lb.escala)) * imgB.width + Math.floor((x + 0.5) * lb.escala)) * 4 + 3] < 128 ? 1 : 0;
    const largo = desfocar(cru, w, h, 5);
    for (let k = 0; k < w * h; k++) vazio[k] = largo[k] > 0 ? 1 : 0;
  }
  const fora = (k: number) => { if (vazio[k]) return true; const x = ((k % w) + 0.5) / w, y = (((k / w) | 0) + 0.5) / h; return !!op.ignorar?.some((r) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h); };
  const { dx, dy } = reto ? { dx: 0, dy: 0 } : estimarDeslocamento(bordas(la), bordas(lb), w, h, op.raio, fora);
  const m = Math.max(Math.abs(dx), Math.abs(dy)) + 2;

  const luz = (ka: number, kb: number) => Math.min(1, Math.max(la.L[ka], lb.L[kb]) / PRETO);
  const amostras: number[] = [], acesas: number[] = [];
  for (let y = m; y < h - m; y += 2)
    for (let x = m; x < w - m; x += 2) {
      const ka = y * w + x, kb = (y + dy) * w + (x + dx);
      if (fora(ka)) continue;
      amostras.push(ka);
      if (luz(ka, kb) === 1) acesas.push(ka);
    }
  const dL: number[] = [], dA: number[] = [], dB: number[] = [];
  for (const ka of acesas.length > amostras.length * 0.05 ? acesas : amostras) {
    const kb = ka + dy * w + dx;
    dL.push(lb.L[kb] - la.L[ka]); dA.push(lb.A[kb] - la.A[ka]); dB.push(lb.B[kb] - la.B[ka]);
  }
  const g = { L: mediana(dL), a: mediana(dA), b: mediana(dB) };

  const mapa = new Float32Array(w * h);
  for (let y = m; y < h - m; y++)
    for (let x = m; x < w - m; x++) {
      const ka = y * w + x, kb = (y + dy) * w + (x + dx);
      const p = luz(ka, kb);
      mapa[ka] = Math.hypot(lb.L[kb] - la.L[ka] - g.L * p, lb.A[kb] - la.A[ka] - g.a * p, lb.B[kb] - la.B[ka] - g.b * p);
    }
  if (reto) {
    const F = 2, menor = new Float32Array(w * h);
    for (let y = m; y < h - m; y++) for (let x = m; x < w - m; x++) {
      const k = y * w + x, medir = (i: number, j: number) => { const p = luz(i, j); return Math.hypot(lb.L[j] - la.L[i] - g.L * p, lb.A[j] - la.A[i] - g.a * p, lb.B[j] - la.B[i] - g.b * p); };
      let ida = mapa[k], volta = mapa[k];
      for (let j = -F; j <= F; j++) for (let i = -F; i <= F; i++) { const q = k + j * w + i; if (q < 0 || q >= w * h) continue; ida = Math.min(ida, medir(k, q)); volta = Math.min(volta, medir(q, k)); }
      menor[k] = vazio[k] ? 0 : Math.max(ida, volta);
    }
    mapa.set(menor);
  }
  const suave = desfocar(mapa, w, h, 2);

  let mascara = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) mascara[k] = suave[k] > op.limiar ? 1 : 0;
  const dil = desfocar(Float32Array.from(mascara), w, h, 3);
  for (let k = 0; k < w * h; k++) mascara[k] = dil[k] > 0.35 && !fora(k) ? 1 : 0;
  const gente = new Uint8Array(w * h), pes = op.pessoas;
  if (pes) {
    const em = (m: Float32Array, x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : m[Math.min(pes.h - 1, Math.floor((y / h) * pes.h)) * pes.w + Math.min(pes.w - 1, Math.floor((x / w) * pes.w))]);
    const m0 = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m0[y * w + x] = Math.max(em(pes.a, x, y), em(pes.b, x + dx, y + dy)) > 0.4 ? 1 : 0;
    const larga = desfocar(m0, w, h, 3);
    for (let k = 0; k < w * h; k++) gente[k] = larga[k] > 0.15 ? 1 : 0;
  }

  const rotulo = new Int32Array(w * h), regioes: Regiao[] = [], fila = new Int32Array(w * h);
  const ga = bordas(la), gb = bordas(lb), T = 5;
  const ba = new Uint8Array(w * h), bb = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) { ba[k] = +(ga[k] > T); bb[k] = +(gb[k] > T); }
  const dilatar = (b) => { const o = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; o[k] = b[k] | b[k - 1] | b[k + 1] | b[k - w] | b[k + w] | b[k - w - 1] | b[k - w + 1] | b[k + w - 1] | b[k + w + 1]; } return o; };
  const relevo = ({ L }: { L: Float32Array }) => { const fundo = desfocar(L, w, h, 4); return L.slice(0, w * h).map((v, k) => v - fundo[k]); };
  const xa = relevo(la), xb = relevo(lb);
  const da = dilatar(ba), db = dilatar(bb);
  for (let k0 = 0; k0 < w * h; k0++) {
    if (!mascara[k0] || rotulo[k0]) continue;
    const id = regioes.length + 1;
    let ini = 0, fim = 0; fila[fim++] = k0; rotulo[k0] = id;
    let ta = 0, tb = 0, tab = 0;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, somaE = 0, sL = 0, sA = 0, sB = 0, eA = 0, eB = 0;
    while (ini < fim) {
      const k = fila[ini++], x = k % w, y = (k / w) | 0;
      n++; somaE += mapa[k];
      const kb = (y + dy) * w + (x + dx);
      if (kb >= 0 && kb < w * h) { const p = luz(k, kb); sL += lb.L[kb] - la.L[k] - g.L * p; sA += lb.A[kb] - la.A[k] - g.a * p; sB += lb.B[kb] - la.B[k] - g.b * p; ta += xa[k] * xa[k]; tb += xb[kb] * xb[kb]; tab += xa[k] * xb[kb]; if (bb[kb] && !da[k]) eB++; if (ba[k] && !db[kb]) eA++; }
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (const v of [k - 1, k + 1, k - w, k + w]) {
        if (v < 0 || v >= w * h || rotulo[v] || !mascara[v] || gente[v] !== gente[k0]) continue;
        if ((v === k - 1 && x === 0) || (v === k + 1 && x === w - 1)) continue;
        rotulo[v] = id; fila[fim++] = v;
      }
    }
    const fracao = n / (w * h);
    if (fracao < op.areaMinima) continue;
    const mL = sL / n, mC = Math.hypot(sA / n, sB / n);
    const minimo = 0.03 * n;
    let tipo: TipoDiferenca;
    if (eB > minimo && eB > 2 * eA) tipo = 'apareceu';
    else if (eA > minimo && eA > 2 * eB) tipo = 'sumiu';
    else if (mC > Math.abs(mL)) tipo = 'cor';
    else tipo = mL > 0 ? 'mais-claro' : 'mais-escuro';
    const textura = Math.sqrt(ta * tb) / n, semelhanca = tab / Math.max(1e-6, Math.sqrt(ta * tb));
    const soLuz = tipo.startsWith('mais-') && textura > 2 && semelhanca > 0.6;
    const e = la.escala;
    regioes.push({
      x: Math.round(x0 * e), y: Math.round(y0 * e), w: Math.round((x1 - x0 + 1) * e), h: Math.round((y1 - y0 + 1) * e),
      area: fracao, deltaE: somaE / n, tipo, ...(soLuz ? { soLuz } : {}), ...(gente[k0] ? { pessoa: true } : {}),
    });
  }
  regioes.forEach((r) => { const s = r.area * r.deltaE; r.gravidade = s > 1.2 && !r.soLuz ? 'alta' : s > 0.35 ? 'media' : 'baixa'; });
  const ordem = { alta: 0, media: 1, baixa: 2 };
  regioes.sort((p, q) => ordem[p.gravidade!] - ordem[q.gravidade!] || q.area * q.deltaE - p.area * p.deltaE);

  const achados: Achado[] = [];
  const px = op.endireitado ?? Math.hypot(dx, dy) * la.escala;
  if (px >= 2) achados.push({ codigo: 'camera', valor: Math.round(px) });
  if (Math.abs(g.L) >= 3) achados.push({ codigo: g.L > 0 ? 'mais-clara' : 'mais-escura', valor: +g.L.toFixed(1) });
  if (Math.abs(g.b) >= 3) achados.push({ codigo: g.b > 0 ? 'mais-quente' : 'mais-fria', valor: +g.b.toFixed(1) });

  return { deslocamento: { dx: dx * la.escala, dy: dy * la.escala }, global: g, achados, regioes, mapa: { dados: suave, largura: w, altura: h } };
}
