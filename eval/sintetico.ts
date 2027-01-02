import { writeFileSync } from 'node:fs';
import { alinhar, endireitar } from '../src/alinhamento.ts';
import { comparar, type TipoDiferenca } from '../src/continuidade.ts';

const W = 480, H = 270, N = Number(process.argv[2] ?? 300);
let semente = 7;
const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
const entre = (a: number, b: number) => a + rnd() * (b - a);

interface Objeto { x: number; y: number; w: number; h: number; cor: number[]; elipse: boolean; listras: boolean }
interface Mudanca { tipo: TipoDiferenca; x: number; y: number; w: number; h: number }

function objeto(): Objeto {
  const w = entre(0.06, 0.16) * W, h = entre(0.1, 0.3) * H;
  return { x: entre(0.05 * W, 0.95 * W - w), y: entre(0.05 * H, 0.95 * H - h), w, h, cor: [entre(30, 230), entre(30, 230), entre(30, 230)], elipse: rnd() < 0.5, listras: rnd() < 0.4 };
}

function pintar(fundo: number[][], objs: Objeto[], desloc: [number, number], ganho: number, sem: number) {
  const data = new Uint8ClampedArray(W * H * 4);
  let s = sem;
  const ruido = () => ((s = (s * 48271) % 2147483647) / 2147483647 - 0.5) * 10;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const sx = x + desloc[0], sy = y + desloc[1];
    let c = [fundo[0][0] + (fundo[1][0] - fundo[0][0]) * (sx / W) + 8 * Math.sin(sx / 9) * Math.cos(sy / 13), fundo[0][1] + (fundo[1][1] - fundo[0][1]) * (sy / H), fundo[0][2] + 10 * Math.sin((sx + sy) / 17)];
    for (const o of objs) {
      const u = (sx - o.x) / o.w, v = (sy - o.y) / o.h;
      const dentro = o.elipse ? (u - 0.5) ** 2 + (v - 0.5) ** 2 <= 0.25 : u >= 0 && u <= 1 && v >= 0 && v <= 1;
      if (dentro) c = o.listras && Math.floor(u * 6) % 2 ? o.cor.map((k) => k * 0.7) : o.cor;
    }
    const i = (y * W + x) * 4;
    for (let k = 0; k < 3; k++) data[i + k] = c[k] * ganho + ruido();
    data[i + 3] = 255;
  }
  return { width: W, height: H, data };
}

const iou = (a: Mudanca, b: { x: number; y: number; w: number; h: number }) => {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y), x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const i = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return i / (a.w * a.h + b.w * b.h - i);
};

let verdadeiros = 0, detectados = 0, acertos = 0, tipoCerto = 0;
let comCamera = 0, cameraVista = 0, semCamera = 0, cameraFalsa = 0, comLuz = 0, luzVista = 0;
const porTipo: Record<string, { n: number; achou: number }> = {};
for (let n = 0; n < N; n++) {
  const fundo = [[entre(40, 160), entre(40, 160), entre(40, 160)], [entre(40, 160), entre(40, 160), entre(40, 160)]];
  const objs = Array.from({ length: 3 + Math.floor(rnd() * 4) }, objeto);
  const objsB = objs.map((o) => ({ ...o }));
  const mudancas: Mudanca[] = [];
  const qtd = Math.floor(rnd() * 3);
  for (let m = 0; m < qtd; m++) {
    const tipo = (['apareceu', 'sumiu', 'cor'] as const)[Math.floor(rnd() * 3)];
    if (tipo === 'apareceu') { const o = objeto(); objsB.push(o); mudancas.push({ tipo, ...o }); }
    else {
      const livres = objsB.filter((o) => !mudancas.some((x) => x.x === o.x));
      if (!livres.length) continue;
      const o = livres[Math.floor(rnd() * livres.length)];
      if (tipo === 'sumiu') objsB.splice(objsB.indexOf(o), 1);
      else o.cor = [255 - o.cor[0], o.cor[2], o.cor[1]];
      mudancas.push({ tipo, x: o.x, y: o.y, w: o.w, h: o.h });
    }
  }
  const camera = rnd() < 0.3, luz = rnd() < 0.2;
  const desloc: [number, number] = camera ? [Math.round(entre(4, 12)) * (rnd() < 0.5 ? -1 : 1), Math.round(entre(0, 6))] : [0, 0];
  const a = pintar(fundo, objs, [0, 0], 1, n + 1), b = pintar(fundo, objsB, desloc, luz ? 1.18 : 1, n + 1000), campo = alinhar(a, b);
  const r = campo ? comparar(a, { ...b, data: endireitar(b, campo, W, H) }, { endireitado: campo.camera }) : comparar(a, b);
  if (camera) { comCamera++; if (r.achados.some((a) => a.codigo === 'camera')) cameraVista++; } else { semCamera++; if (r.achados.some((a) => a.codigo === 'camera')) cameraFalsa++; }
  if (luz) { comLuz++; if (r.achados.some((a) => a.codigo === 'mais-clara')) luzVista++; }
  verdadeiros += mudancas.length; detectados += r.regioes.length;
  const usadas = new Set<number>();
  for (const m of mudancas) {
    porTipo[m.tipo] ??= { n: 0, achou: 0 };
    porTipo[m.tipo].n++;
    let melhor = -1, mi = 0.15;
    r.regioes.forEach((g, i) => { const v = iou(m, g); if (!usadas.has(i) && v > mi) { mi = v; melhor = i; } });
    if (melhor >= 0) { usadas.add(melhor); acertos++; porTipo[m.tipo].achou++; if (r.regioes[melhor].tipo === m.tipo || (m.tipo === 'cor' && /mais-/.test(r.regioes[melhor].tipo))) tipoCerto++; }
  }
}
const pc = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '-');
const NOMES: Record<string, string> = { apareceu: 'Objeto que apareceu', sumiu: 'Objeto que sumiu', cor: 'Mudança de cor (figurino, objeto)' };
const md = [
  `Conjunto sintético: ${N} pares de takes com fundo texturizado, de 3 a 6 objetos, ruído de sensor e de 0 a 2 mudanças por par (semente fixa). Em 30% dos pares a câmera se move de 4 a 12 px e em 20% a exposição sobe 18%.`,
  '',
  '| Medida | Resultado |',
  '|---|---|',
  `| Revocação (mudanças encontradas) | **${pc(acertos, verdadeiros)}** (${acertos} de ${verdadeiros}) |`,
  `| Precisão (apontamentos corretos) | **${pc(acertos, detectados)}** (${acertos} de ${detectados}) |`,
  `| Tipo certo, entre as encontradas | **${pc(tipoCerto, acertos)}** |`,
  `| Câmera que mudou de posição | **${pc(cameraVista, comCamera)}** detectada, ${pc(cameraFalsa, semCamera)} de alarme falso |`,
  `| Exposição diferente | **${pc(luzVista, comLuz)}** detectada |`,
  '',
  '| Tipo de mudança | Casos | Encontradas |',
  '|---|---|---|',
  ...Object.entries(porTipo).map(([k, v]) => `| ${NOMES[k]} | ${v.n} | ${pc(v.achou, v.n)} |`),
].join('\n');
console.log(md);
if (process.argv[3]) writeFileSync(process.argv[3], md + '\n');
