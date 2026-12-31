import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { comparar, type TipoDiferenca } from '../src/continuidade.ts';

interface Mudanca { tipo: TipoDiferenca; onde: [number, number, number, number]; o_que: string }
interface Par { nome: string; take1: string; take2: string; segundo1: number; segundo2: number; camera: boolean; mudancas: Mudanca[] }

const pasta = process.argv[2] ?? 'eval/reais', saida = process.argv[3], LARGURA = 480;
const lista = join(pasta, 'lista.json');
if (!existsSync(lista)) { console.error(`Falta ${lista}. Veja eval/GRAVACAO.md.`); process.exit(1); }

function quadro(arquivo: string, segundo: number) {
  const cru = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(segundo), '-i', join(pasta, arquivo), '-frames:v', '1', '-vf', `scale=${LARGURA}:-2`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  return { width: LARGURA, height: cru.length / 4 / LARGURA, data: new Uint8ClampedArray(cru) };
}
/** Conta como achada quando a região marcada cobre pelo menos um terço da mudança, ou o contrário. */
const encosta = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => {
  const i = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return i >= Math.min(a.w * a.h, b.w * b.h) / 3;
};
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}% (${a} de ${b})` : 'sem casos');

const pares = JSON.parse(readFileSync(lista, 'utf8')) as Par[];
const c = { mudancas: 0, achadas: 0, tipo: 0, apontadas: 0, certas: 0, camera: 0, cameraVista: 0, parada: 0, cameraFalsa: 0 }, perdidas: string[] = [], falsas: string[] = [];
for (const par of pares) {
  const a = quadro(par.take1, par.segundo1), b = quadro(par.take2, par.segundo2), r = comparar(a, b);
  const marcadas = r.regioes.map((x) => ({ ...x, usada: false }));
  for (const m of par.mudancas) {
    c.mudancas++;
    const alvo = { x: m.onde[0] * a.width, y: m.onde[1] * a.height, w: m.onde[2] * a.width, h: m.onde[3] * a.height };
    const achou = marcadas.filter((x) => encosta(x, alvo));
    achou.forEach((x) => { x.usada = true; });
    if (achou.length) { c.achadas++; if (achou.some((x) => x.tipo === m.tipo)) c.tipo++; } else perdidas.push(`${par.nome}: ${m.o_que}`);
  }
  c.apontadas += marcadas.length;
  c.certas += marcadas.filter((x) => x.usada).length;
  const sobra = marcadas.filter((x) => !x.usada).length;
  if (sobra) falsas.push(`${par.nome}: ${sobra}`);
  const moveu = r.achados.some((a) => a.codigo === 'camera');
  if (par.camera) { c.camera++; if (moveu) c.cameraVista++; } else { c.parada++; if (moveu) c.cameraFalsa++; }
}
const texto = [
  `Conjunto gravado: ${pares.length} pares de takes, com as mudanças anotadas antes de rodar a ferramenta.`, '',
  '| Medida | Resultado |', '|---|---|',
  `| Mudanças encontradas | ${pct(c.achadas, c.mudancas)} |`, `| Apontamentos corretos | ${pct(c.certas, c.apontadas)} |`, `| Tipo certo, entre as encontradas | ${pct(c.tipo, c.achadas)} |`,
  `| Câmera que mudou, percebida | ${pct(c.cameraVista, c.camera)} |`, `| Alarme falso de câmera | ${pct(c.cameraFalsa, c.parada)} |`, '',
  `Não achou: ${perdidas.join('; ') || 'nada ficou de fora'}.`, '', `Apontou sem ter mudado: ${falsas.join('; ') || 'nenhuma vez'}.`, '',
].join('\n');
if (saida) writeFileSync(saida, texto);
console.log(texto);
