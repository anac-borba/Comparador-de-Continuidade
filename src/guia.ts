import { bordas, desfocar, paraLab, type ImagemRGBA } from './continuidade';

export interface Nivel { g: Float32Array; w: number; h: number }
export type Conselho = 'igual' | 'direita' | 'esquerda' | 'cima' | 'baixo';
export interface Encaixe { dx: number; dy: number; confianca: number }

const LARGURAS = [120, 240];

/** Contornos do quadro em dois tamanhos, para achar o encaixe primeiro por alto e depois com precisão. */
export function niveis(img: ImagemRGBA): Nivel[] {
  return LARGURAS.map((largura) => { const lab = paraLab(img, largura); return { g: desfocar(bordas(lab), lab.w, lab.h, 1), w: lab.w, h: lab.h }; });
}

function semelhanca(a: Nivel, b: Nivel, dx: number, dy: number) {
  const { w } = a, h = Math.min(a.h, b.h);
  const x0 = Math.max(1, 1 - dx), x1 = Math.min(w, w - dx) - 1, y0 = Math.max(1, 1 - dy), y1 = Math.min(h, h - dy) - 1;
  let n = 0, sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) {
    const p = a.g[y * w + x], q = b.g[(y + dy) * w + x + dx];
    n++; sa += p; sb += q; saa += p * p; sbb += q * q; sab += p * q;
  }
  const va = saa - (sa * sa) / n, vb = sbb - (sb * sb) / n;
  return va > 1 && vb > 1 ? (sab - (sa * sb) / n) / Math.sqrt(va * vb) : 0;
}

function procurar(a: Nivel, b: Nivel, cx: number, cy: number, raio: number): Encaixe {
  let melhor: Encaixe = { dx: cx, dy: cy, confianca: -1 };
  for (let dy = cy - raio; dy <= cy + raio; dy++) for (let dx = cx - raio; dx <= cx + raio; dx++) {
    const s = semelhanca(a, b, dx, dy);
    if (s > melhor.confianca) melhor = { dx, dy, confianca: s };
  }
  return melhor;
}

/** Quanto a cena andou do quadro `a` para o `b`, em fração da largura. */
export function encaixar(a: Nivel[], b: Nivel[]): Encaixe {
  const alto = procurar(a[0], b[0], 0, 0, 18);
  const fino = procurar(a[1], b[1], alto.dx * 2, alto.dy * 2, 2);
  return { dx: fino.dx / a[1].w, dy: fino.dy / a[1].w, confianca: fino.confianca };
}

/** Se a cena aparece mais à direita do que no take 1, a câmera precisa ir para a direita. */
export function aconselhar({ dx, dy, confianca }: Encaixe): Conselho | null {
  if (confianca < 0.35) return null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 0.007) return 'igual';
  return Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'direita' : 'esquerda') : dy > 0 ? 'baixo' : 'cima';
}
