import { addToProject, novoId, type Projeto } from 'cor-cinema';
import { esc, imagem, iniciar, t, idiomaAtual, avisar, obterProjeto, atualizarProjeto, aoMudarProjeto, planoDoEndereco } from '../lumiere-ui/ui';
import { comparar, type Regiao, type Achado } from './continuidade';
import { criarAoVivo } from './aovivo';
import { TEXTOS } from './textos';

type Lado = 'A' | 'B';
interface Take { canvas: HTMLCanvasElement; dados: ImageData; video?: HTMLVideoElement; nome: string }
type Resultado = ReturnType<typeof comparar>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LARGURA_MAX = 1600;
const COR: Record<string, string> = { alta: 'var(--texto)', media: 'var(--suave)', baixa: 'var(--fraco)' };
const COR_CANVAS: Record<string, string> = { alta: '#ffffff', media: '#ffffff', baixa: '#ffffff' };
const takes: { A: Take | null; B: Take | null; Bn: Take | null } = { A: null, B: null, Bn: null };
let resultado: Resultado | null = null;
let aoVivo: ReturnType<typeof criarAoVivo> | null = null;
let modo = 'cortina', cortina = 0.5, selecionada = -1;

iniciar({ ferramenta: 'continuidade', titulo: { pt: 'Continuidade', en: 'Continuity' }, textos: TEXTOS, offline: './sw.js', aoTrocarIdioma: () => { aoVivo?.atualizar(); desenharLista(); listarProjeto(obterProjeto()); } });

function capturar(fonte: CanvasImageSource, w: number, h: number) {
  const e = Math.min(1, LARGURA_MAX / w), cv = document.createElement('canvas');
  cv.width = Math.round(w * e); cv.height = Math.round(h * e);
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(fonte, 0, 0, cv.width, cv.height);
  return { canvas: cv, dados: g.getImageData(0, 0, cv.width, cv.height) };
}

const carregarImagem = (src: string) => new Promise<HTMLImageElement>((ok, erro) => { const im = new Image(); im.onload = () => ok(im); im.onerror = erro; im.src = src; });

/** O Safari também não desenha o quadro de um vídeo que está fora da página, então lá ele entra escondido. */
const SAFARI = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);
/** O Safari avisa que chegou ao ponto antes de trocar o quadro. Sem esperar o quadro do ponto pedido, o desenho sai com o anterior. */
const quadroNovo = (v: HTMLVideoElement, s: number) => {
  if (!SAFARI || !('requestVideoFrameCallback' in v)) return Promise.resolve();
  return new Promise<void>((ok) => { 
    const fim = setTimeout(ok, 1500);
    const olhar = () => v.requestVideoFrameCallback((_, { mediaTime }) => { if (Math.abs(mediaTime - s) < 0.12) { clearTimeout(fim); ok(); } else olhar(); });
    olhar();
  });
};
function buscar(v: HTMLVideoElement, s: number) {
  return new Promise<void>((ok) => {
    const quadro = quadroNovo(v, s);
    const feito = () => { v.removeEventListener('seeked', feito); clearTimeout(limite); quadro.then(ok); };
    const limite = setTimeout(feito, 3000);
    v.addEventListener('seeked', feito);
    v.currentTime = Math.min(Math.max(0, s), Math.max(0, v.duration - 0.05));
  });
}

async function definir(lado: Lado, src: string, nome: string, video = false) {
  try {
    if (video) {
      const v = document.createElement('video');
      Object.assign(v, { src, muted: true, playsInline: true, preload: 'auto' });
      if (SAFARI) { v.className = 'escondido'; document.body.append(v); }
      await new Promise((ok, erro) => { v.onloadeddata = ok; v.onerror = erro; });
      await buscar(v, v.duration / 2);
      takes[lado]?.video?.remove();
      takes[lado] = { ...capturar(v, v.videoWidth, v.videoHeight), video: v, nome };
      const tempo = $<HTMLInputElement>('t' + lado);
      tempo.max = String(v.duration); tempo.value = String(v.duration / 2); tempo.hidden = false;
    } else {
      const im = await carregarImagem(src);
      takes[lado]?.video?.remove();
      takes[lado] = { ...capturar(im, im.naturalWidth, im.naturalHeight), nome };
      $('t' + lado).hidden = true;
    }
  } catch { avisar(t('erroArquivo')); return; }
  aoVivo?.atualizar();
  usarTake(lado);
}

function usarTake(lado: Lado) {
  const mini = $<HTMLImageElement>('mini' + lado);
  mini.src = takes[lado]!.canvas.toDataURL('image/jpeg', 0.6); mini.hidden = false;
  $('varrer').hidden = !(takes.A?.video && takes.B?.video);
  if (takes.A && takes.B) analisar();
}

async function trocarTempo(lado: Lado) {
  const take = takes[lado];
  if (!take?.video) return;
  await buscar(take.video, +$<HTMLInputElement>('t' + lado).value);
  Object.assign(take, capturar(take.video, take.video.videoWidth, take.video.videoHeight));
  $<HTMLImageElement>('mini' + lado).src = take.canvas.toDataURL('image/jpeg', 0.6);
  if (takes.A && takes.B) analisar();
}

function alinharB(A: Take, B: Take): Take {
  if (B.canvas.width === A.canvas.width) return B;
  const cv = document.createElement('canvas');
  cv.width = A.canvas.width; cv.height = Math.round(B.canvas.height * (A.canvas.width / B.canvas.width));
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(B.canvas, 0, 0, cv.width, cv.height);
  return { canvas: cv, dados: g.getImageData(0, 0, cv.width, cv.height), nome: B.nome };
}

function analisar() {
  const { A, B } = takes;
  if (!A || !B) return;
  takes.Bn = alinharB(A, B);
  resultado = comparar(A.dados, takes.Bn.dados);
  selecionada = -1;
  ($('visor').querySelector('.vazio') as HTMLElement).hidden = true;
  $('tela').hidden = false;
  ($('salvar') as HTMLButtonElement).disabled = false;
  desenharLista();
  desenhar();
}

const textoAchado = (a: Achado) => t('achado-' + a.codigo, { v: a.valor.toLocaleString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US') });

function desenharLista() {
  const r = resultado;
  if (!r) { $('achados').innerHTML = `<li class="nada">${t('nenhumaAnalise')}</li>`; return; }
  $('achados').innerHTML = r.achados.length ? r.achados.map((a) => `<li>${textoAchado(a)}</li>`).join('') : `<li>${t('tudoIgual')}</li>`;
  $('regioes').innerHTML = r.regioes.length
    ? r.regioes.map((g, i) => `<li data-i="${i}" class="${i === selecionada ? 'sel' : ''}"><span class="n" style="background:${COR[g.gravidade!]}">${i + 1}</span><div>${t('tipo-' + g.tipo)}<small>${t('doQuadro', { p: (g.area * 100).toFixed(1) })}, ΔE ${g.deltaE.toFixed(0)}</small></div><span class="tag" style="color:${COR[g.gravidade!]}">${t('grav-' + g.gravidade)}</span></li>`).join('')
    : `<li class="nada">${t('nenhumaLocal')}</li>`;
  $('regioes').querySelectorAll<HTMLElement>('li[data-i]').forEach((li) => li.addEventListener('click', () => {
    selecionada = +li.dataset.i! === selecionada ? -1 : +li.dataset.i!;
    desenharLista(); desenhar();
  }));
}

function desenharB(g: CanvasRenderingContext2D) {
  const { dx, dy } = resultado!.deslocamento;
  g.drawImage(takes.Bn!.canvas, -dx, -dy);
}

function desenhar() {
  if (!resultado || !takes.A) return;
  const A = takes.A.canvas, cv = $<HTMLCanvasElement>('tela'), g = cv.getContext('2d')!;
  cv.width = A.width; cv.height = A.height;
  $('visor').style.setProperty('--ar', String(A.width / A.height));
  g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
  const rotulos = (a: boolean, b: boolean) => { $('rA').style.display = a ? 'block' : 'none'; $('rB').style.display = b ? 'block' : 'none'; };
  $('cortina').style.display = modo === 'cortina' ? 'block' : 'none';
  if (modo === 'a') { g.drawImage(A, 0, 0); rotulos(true, false); }
  else if (modo === 'b') { desenharB(g); rotulos(false, true); }
  else if (modo === 'cortina') {
    g.drawImage(A, 0, 0);
    const x = Math.round(cv.width * cortina);
    g.save(); g.beginPath(); g.rect(x, 0, cv.width - x, cv.height); g.clip(); desenharB(g); g.restore();
    $('cortina').style.left = cortina * 100 + '%';
    rotulos(true, true);
  } else {
    g.filter = 'grayscale(1) brightness(.45)'; g.drawImage(A, 0, 0); g.filter = 'none';
    const { dados, largura, altura } = resultado.mapa;
    const m = document.createElement('canvas'); m.width = largura; m.height = altura;
    const mg = m.getContext('2d')!, id = mg.createImageData(largura, altura);
    for (let k = 0; k < dados.length; k++) {
      const v = Math.min(1, dados[k] / 40);
      id.data[k * 4] = 255; id.data[k * 4 + 1] = Math.round(200 - 140 * v); id.data[k * 4 + 2] = 90; id.data[k * 4 + 3] = v < 0.12 ? 0 : Math.round(230 * v);
    }
    mg.putImageData(id, 0, 0);
    g.drawImage(m, 0, 0, cv.width, cv.height);
    rotulos(false, false);
  }
  const esp = Math.max(2, cv.width / 400);
  resultado.regioes.forEach((r: Regiao, i: number) => {
    if (selecionada >= 0 && i !== selecionada) return;
    const cor = COR_CANVAS[r.gravidade!];
    g.strokeStyle = 'rgba(8,9,10,.7)'; g.lineWidth = esp * 2; g.strokeRect(r.x, r.y, r.w, r.h);
    g.strokeStyle = cor; g.lineWidth = esp; g.strokeRect(r.x, r.y, r.w, r.h);
    const raio = esp * 7;
    g.fillStyle = cor; g.beginPath(); g.rect(r.x, r.y, raio * 1.9, raio * 1.9); g.fill();
    g.fillStyle = '#000'; g.font = `600 ${raio * 1.1}px Archivo, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(i + 1), r.x + raio * 0.95, r.y + raio * 1.02);
  });
}

async function varrer() {
  const a = takes.A?.video, b = takes.B?.video;
  if (!a || !b) return;
  const PONTOS = 8, caixa = $('varredura');
  caixa.hidden = false;
  caixa.innerHTML = '';
  ($('varrer') as HTMLButtonElement).disabled = true;
  const resultados: { fa: number; fb: number; peso: number; n: number }[] = [];
  for (let i = 0; i < PONTOS; i++) {
    const f = (i + 0.5) / PONTOS;
    await buscar(a, f * a.duration); const qa = capturar(a, a.videoWidth, a.videoHeight);
    await buscar(b, f * b.duration); const qb = capturar(b, b.videoWidth, b.videoHeight);
    const r = comparar(qa.dados, alinharB({ ...qa, nome: '' }, { ...qb, nome: '' }).dados);
    resultados.push({ fa: f * a.duration, fb: f * b.duration, peso: r.regioes.reduce((s, x) => s + x.area * x.deltaE, 0), n: r.regioes.length });
  }
  const max = Math.max(0.5, ...resultados.map((r) => r.peso));
  caixa.innerHTML = `<p class="dica">${t('varreduraDica')}</p><div class="pontos">${resultados.map((r, i) => `<button data-i="${i}" title="${t('diferencas', { n: r.n })}"><i style="height:${Math.max(6, (r.peso / max) * 100)}%;background:${r.peso > 1.2 ? 'var(--texto)' : r.peso > 0.35 ? 'var(--suave)' : 'var(--fraco)'}"></i><span>${Math.round(((i + 0.5) / PONTOS) * 100)}%</span></button>`).join('')}</div>`;
  caixa.querySelectorAll<HTMLButtonElement>('button').forEach((bt) => bt.addEventListener('click', () => {
    const r = resultados[+bt.dataset.i!];
    $<HTMLInputElement>('tA').value = String(r.fa); $<HTMLInputElement>('tB').value = String(r.fb);
    trocarTempo('A').then(() => trocarTempo('B'));
  }));
  ($('varrer') as HTMLButtonElement).disabled = false;
}

function listarProjeto(p: Projeto) {
  const itens = [...p.referencias, ...p.planos.filter((x) => x.quadro).map((x) => ({ id: x.id, nome: x.nome, imagem: x.quadro!, origem: 'previs' }))];
  $('projRefs').innerHTML = itens.length
    ? itens.map((r) => `<button class="mini-ref" data-id="${esc(r.id)}" title="${esc(r.nome)}" style="background-image:url('${imagem(r.imagem)}')"><span>${esc(r.nome)}</span></button>`).join('')
    : `<p class="dica">${t('semRefs')}</p>`;
  $('projRefs').querySelectorAll<HTMLButtonElement>('.mini-ref').forEach((b) => b.addEventListener('click', () => {
    const r = itens.find((x) => x.id === b.dataset.id)!;
    definir(!takes.A || (takes.A && takes.B) ? 'A' : 'B', r.imagem, r.nome);
  }));
  const sel = $<HTMLSelectElement>('plano'), atual = sel.value || planoDoEndereco();
  sel.innerHTML = `<option value="">${t('semPlano')}</option>` + p.planos.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join('');
  sel.value = p.planos.some((x) => x.id === atual) ? atual : '';
}

$('salvar').addEventListener('click', () => {
  if (!resultado || !takes.A || !takes.Bn) return;
  const plano = $<HTMLSelectElement>('plano').value || undefined;
  const mini = (c: HTMLCanvasElement) => { const e = Math.min(1, 640 / c.width), cv = document.createElement('canvas'); cv.width = Math.round(c.width * e); cv.height = Math.round(c.height * e); cv.getContext('2d')!.drawImage(c, 0, 0, cv.width, cv.height); return cv.toDataURL('image/jpeg', 0.82); };
  const ra = novoId('ref'), rb = novoId('ref');
  let p = obterProjeto();
  p = addToProject(p, 'referencias', { id: ra, plano, nome: `${takes.A.nome} (take 1)`, imagem: mini(takes.A.canvas), origem: 'continuidade' });
  p = addToProject(p, 'referencias', { id: rb, plano, nome: `${takes.Bn.nome} (take 2)`, imagem: mini(takes.Bn.canvas), origem: 'continuidade' });
  p = addToProject(p, 'comparacoes', { id: novoId('comp'), plano, takeA: ra, takeB: rb, tamanho: [takes.A.canvas.width, takes.A.canvas.height], diferencas: resultado.regioes.map((r) => ({ tipo: r.tipo, x: r.x, y: r.y, largura: r.w, altura: r.h, deltaE: +r.deltaE.toFixed(1) })) });
  atualizarProjeto(p);
  avisar(t('salvo'));
});

(['A', 'B'] as Lado[]).forEach((lado) => {
  $<HTMLInputElement>('f' + lado).addEventListener('change', (e) => {
    const a = e.target as HTMLInputElement, f = a.files?.[0];
    if (f) definir(lado, URL.createObjectURL(f), f.name.replace(/\.[^.]+$/, ''), f.type.startsWith('video/'));
    a.value = '';
  });
  const z = $('z' + lado);
  z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('sobre'); });
  z.addEventListener('dragleave', () => z.classList.remove('sobre'));
  z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('sobre'); const f = e.dataTransfer?.files[0]; if (f) definir(lado, URL.createObjectURL(f), f.name.replace(/\.[^.]+$/, ''), f.type.startsWith('video/')); });
  $('t' + lado).addEventListener('change', () => trocarTempo(lado));
});
$('exemplo').addEventListener('click', async () => { await definir('A', 'exemplos/take1.jpg', 'take1'); await definir('B', 'exemplos/take2.jpg', 'take2'); });
$('varrer').addEventListener('click', varrer);
aoVivo = criarAoVivo({
  take1: () => takes.A?.canvas ?? null,
  capturado: (lado, quadro) => {
    takes[lado]?.video?.remove();
    takes[lado] = { ...capturar(quadro, quadro.width, quadro.height), nome: t('nomeAoVivo', { h: new Date().toLocaleTimeString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US', { hour: '2-digit', minute: '2-digit' }) }) };
    $('t' + lado).hidden = true;
    usarTake(lado);
  },
  aoAbrir: (aberta) => {
    document.querySelector<HTMLElement>('.palco')!.hidden = aberta;
    document.querySelector<HTMLElement>('.modos')!.hidden = aberta;
    $('abrirCamera').setAttribute('aria-pressed', String(aberta));
  },
});
document.querySelectorAll<HTMLElement>('[data-visao]').forEach((b) => b.addEventListener('click', () => {
  modo = b.dataset.visao!;
  document.querySelectorAll('[data-visao]').forEach((x) => x.classList.toggle('ativo', x === b));
  desenhar();
}));
let arrastando = false;
const mover = (e: PointerEvent) => { const r = $('visor').getBoundingClientRect(); cortina = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); desenhar(); };
$('visor').addEventListener('pointerdown', (e) => { if (modo !== 'cortina' || !resultado) return; arrastando = true; $('visor').setPointerCapture(e.pointerId); mover(e); });
$('visor').addEventListener('pointermove', (e) => { if (arrastando) mover(e); });
$('visor').addEventListener('pointerup', () => { arrastando = false; });
aoMudarProjeto(listarProjeto);
listarProjeto(obterProjeto());
desenharLista();
document.documentElement.dataset.pronto = idiomaAtual();
