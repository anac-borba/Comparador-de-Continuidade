import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { alinhar, endireitar } from '../src/alinhamento.ts';
import { comparar, type ImagemRGBA } from '../src/continuidade.ts';
import { acharPessoas } from '../src/pessoas.ts';
import { lerRede } from '../src/rede.ts';

const [saida, ...videos] = process.argv.slice(2), W = 480, GRADE = 240, N = 60;
if (videos.length < 2) { console.error('Uso: tsx eval/mao.ts saida.md video1 video2 [...]'); process.exit(1); }
const bin = readFileSync('modelos/pessoas.bin'), rede = lerRede(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer);
let semente = 11;
const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647), entre = (a: number, b: number) => a + rnd() * (b - a);
const FPS = 10, filmes = videos.map((v) => { const cru = execFileSync('ffmpeg', ['-v', 'error', '-i', v, '-vf', `fps=${FPS},scale=${W}:270`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 30 }), q = W * 270 * 4; return Array.from({ length: cru.length / q }, (_, i) => ({ width: W, height: 270, data: new Uint8ClampedArray(cru.subarray(i * q, (i + 1) * q)) })); });

interface Caixa { x: number; y: number; w: number; h: number }
type Mudanca = 'apareceu' | 'cor';
/** Muda um pedaço do quadro: cola ali um recorte do outro vídeo, ou troca a cor do que já estava. */
function mudar(im: ImagemRGBA & { data: Uint8ClampedArray }, outro: ImagemRGBA, tipo: Mudanca): Caixa {
  const w = Math.round(entre(34, 72)), h = Math.round(entre(34, 72)), x = Math.round(entre(W * 0.3, W * 0.7 - w)), y = Math.round(entre(270 * 0.25, 270 * 0.8 - h)), ox = Math.round(entre(40, W - 40 - w)), oy = Math.round(entre(40, 230 - h));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const borda = Math.min(1, Math.max(0, (1 - ((i / w - 0.5) ** 2 + (j / h - 0.5) ** 2) * 4) * 6)), k = ((y + j) * W + x + i) * 4, o = ((oy + j) * W + ox + i) * 4;
    const c = tipo === 'apareceu' ? [0, 1, 2].map((n) => Math.min(255, outro.data[o + n] * 1.2 + 25)) : [im.data[k + 2] * 0.7 + 50, im.data[k] * 0.6, im.data[k + 1] * 0.9 + 20];
    for (let n = 0; n < 3; n++) im.data[k + n] += (c[n] - im.data[k + n]) * borda;
  }
  return { x, y, w, h };
}
const encosta = (a: Caixa, b: Caixa) => { const i = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y)); return i >= Math.min(a.w * a.h, b.w * b.h) / 3 && b.w * b.h < a.w * a.h * 8; };

const conta = () => ({ achou: 0, objetos: 0, pessoas: 0, limpos: 0 }), antes = conta(), depois = conta();
let andou = 0, semCampo = 0;
for (let n = 0; n < N; n++) {
  const f = filmes[n % filmes.length], outro = filmes[(n + 1) % filmes.length], i = Math.floor(entre(0, f.length - 16)), a = f[i], b = { ...f[i + Math.round(entre(4, 15))] };
  b.data = new Uint8ClampedArray(b.data);
  const h = Math.round((GRADE * 270) / W), gente = (im: ImagemRGBA) => acharPessoas(im, rede, GRADE, h), campo = alinhar(a, b);
  const limpoB = new Uint8ClampedArray(b.data), onde = mudar(b, outro[Math.floor(entre(0, outro.length))], n % 2 ? 'apareceu' : 'cor');
  const c = alinhar(a, b), emA: Caixa = { ...onde };
  if (campo) { let dm = Infinity; const cx = onde.x + onde.w / 2, cy = onde.y + onde.h / 2; for (let y = 0; y < 270; y += 2) for (let x = 0; x < W; x += 2) { const d = Math.hypot(campo.x[y * W + x] - cx, campo.y[y * W + x] - cy); if (d < dm) { dm = d; emA.x = x - onde.w / 2; emA.y = y - onde.h / 2; } } andou += campo.camera; } else semCampo++;
  const pa = gente(a), rodar = (B: ImagemRGBA, extra: object) => comparar(a, B, { pessoas: { a: pa, b: gente(B), w: GRADE, h }, ...extra }).regioes;
  const reto = (B: ImagemRGBA, k: typeof c) => (k ? [{ ...B, data: endireitar(B, k, W, 270) }, { endireitado: k.camera }] as const : [B, {}] as const);
  for (const [t, r, limpo] of [[antes, rodar(b, {}), rodar({ ...b, data: limpoB }, {})], [depois, rodar(...reto(b, c)), rodar(...reto({ ...b, data: limpoB }, campo))]] as const) {
    if (r.some((x) => encosta(emA, x))) t.achou++;
    const objetos = limpo.filter((x) => !x.pessoa && !x.soLuz).length;
    t.objetos += objetos; t.pessoas += limpo.filter((x) => x.pessoa).length; if (!objetos) t.limpos++;
  }
}
const pct = (v: number) => `${Math.round((v / N) * 100)}%`, media = (v: number) => (v / N).toFixed(1).replace('.', ',');
const md = [`Câmera na mão: ${N} pares de quadros tirados de ${videos.length} vídeos gravados num museu, com 0,4 a 1,5 segundo entre um e outro. A câmera andou em média ${Math.round(andou / Math.max(1, N - semCampo))} px num quadro de ${W} px de largura. Pares que dispensaram o alinhamento em perspectiva, ou não deram pontos para ele: ${semCampo}. Em cada par, uma mudança foi posta por computador no segundo quadro: um objeto novo ou uma troca de cor. Os vídeos mostram visitantes e não são publicados.`, '',
  '| Medida | Só deslocamento (até a 2.8) | Perspectiva e paralaxe |', '|---|---|---|',
  `| Mudança encontrada | ${pct(antes.achou)} | **${pct(depois.achou)}** |`,
  `| Objetos apontados sem ter mudado, por par | ${media(antes.objetos)} | **${media(depois.objetos)}** |`,
  `| Pares sem nenhum alarme falso de objeto | ${pct(antes.limpos)} | **${pct(depois.limpos)}** |`, ''].join('\n');
writeFileSync(saida, md); console.log(md);
