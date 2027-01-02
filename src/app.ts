import { addToProject, novoId, type Projeto } from 'cor-cinema';
import { esc, imagem, iniciar, t, idiomaAtual, avisar, baixar, obterProjeto, atualizarProjeto, aoMudarProjeto, planoDoEndereco } from '../lumiere-ui/ui';
import { criarTour } from '../lumiere-ui/tour';
import { comparar, type Area, type Regiao, type Achado } from './continuidade';
import { alinhar, endireitar } from './alinhamento';
import { gerarPdf, dataUrlParaBytes, type QuadroPdf } from './pdf';
import { criarAoVivo } from './aovivo';
import { TEXTOS } from './textos';

type Lado = 'A' | 'B';
interface Take { canvas: HTMLCanvasElement; dados: ImageData; video?: HTMLVideoElement; nome: string; total?: number; gente?: Promise<Float32Array | null>; marcas?: Map<string, Marca>; /** Quantos pixels a câmera andou, quando o take foi endireitado. */ camera?: number; alinhado?: { fonte: ImageData; base: ImageData; take: Take } }
interface Marca { situacao: '' | 'erro' | 'proposital' | 'ignorar'; nota: string }
interface ItemConferencia { texto: string; ok: boolean }
type Resultado = ReturnType<typeof comparar>;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const LARGURA_MAX = 1600;
const COR: Record<string, string> = { alta: 'var(--texto)', media: 'var(--suave)', baixa: 'var(--fraco)' };
const COR_CANVAS: Record<string, string> = { alta: '#ffffff', media: '#ffffff', baixa: '#ffffff' };
const takes: { A: Take | null; B: Take | null; Bn: Take | null } = { A: null, B: null, Bn: null };
let resultado: Resultado | null = null;
let aoVivo: ReturnType<typeof criarAoVivo> | null = null;
const serie: (Take | null)[] = [null];
let ativo = 0, areas: Area[] = [], marcandoArea = false, rascunho: Area | null = null, pedidoPessoas = 0;
let modo = 'cortina', cortina = 0.5, selecionada = -1;

iniciar({ ferramenta: 'continuidade', titulo: { pt: 'Continuidade', en: 'Continuity' }, textos: TEXTOS, offline: './sw.js', aoTrocarIdioma: () => { aoVivo?.atualizar(); desenharLista(); desenharSerie(); listarProjeto(obterProjeto()); } });
criarTour('continuidade', [
  { alvo: '#zA', pt: 'Abra aqui o primeiro take, em foto ou vídeo.', en: 'Open the first take here, photo or video.' },
  { alvo: '#zB', pt: 'E aqui o segundo. A comparação começa sozinha.', en: 'And the second one here. The comparison starts by itself.' },
  { alvo: '#abrirCamera', pt: 'No set, a câmera ao vivo mostra o take 1 por cima para você repetir a cena igual.', en: 'On set, the live camera overlays take 1 so you can match the scene.' },
  { alvo: '#exemplo', pt: 'Sem takes em mãos? Veja com o exemplo.', en: 'No takes at hand? Try the example.' },
]);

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

const GRADE = 240;
let trabalhador: Worker | null = null, proximo = 0;
const esperando = new Map<number, (m: Float32Array | null) => void>();
/** A conta é pesada, então roda fora da página, para a tela não travar. */
function gente(take: Take): Promise<Float32Array | null> {
  return (take.gente ??= new Promise((ok) => {
    if (!trabalhador) {
      trabalhador = new Worker('trabalhador.js', { type: 'module' });
      trabalhador.onmessage = (e) => { esperando.get(e.data.id)?.(e.data.mascara); esperando.delete(e.data.id); };
      trabalhador.onerror = () => { esperando.forEach((f) => f(null)); esperando.clear(); };
    }
    const id = ++proximo, { width, height, data } = take.dados;
    esperando.set(id, ok);
    trabalhador.postMessage({ id, imagem: { width, height, data }, w: GRADE, h: Math.round((GRADE * height) / width) });
  }));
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

async function somarTakes(arquivos: File[]) {
  for (const f of arquivos) {
    if (takes.B) { serie.push(null); ativo = serie.length - 1; takes.B = null; }
    await definir('B', URL.createObjectURL(f), f.name.replace(/\.[^.]+$/, ''), f.type.startsWith('video/'));
    if (!takes.B) { serie.splice(ativo, 1); ativo = Math.max(0, serie.length - 1); takes.B = serie[ativo]; }
  }
  if (!serie.length) serie.push(null);
  desenharSerie();
}

function trocarTake(i: number) {
  if (!serie[i] || i === ativo) return;
  ativo = i; takes.B = serie[i];
  const tempo = $<HTMLInputElement>('tB'), v = takes.B!.video;
  tempo.hidden = !v;
  if (v) { tempo.max = String(v.duration); tempo.value = String(v.currentTime); }
  usarTake('B');
}

function desenharSerie() {
  const n = serie.filter(Boolean).length, caixa = $('serie');
  caixa.hidden = n < 2;
  $('maisTake').hidden = !takes.A || !takes.B;
  $('marcarArea').hidden = !resultado;
  $('limparAreas').hidden = !areas.length;
  const nome = `Take ${ativo + 2}`;
  $('nomeB').textContent = $('rB').textContent = nome;
  caixa.innerHTML = serie.map((x, i) => (x ? `<button data-i="${i}" aria-pressed="${i === ativo}"><b>Take ${i + 2}</b>${x.total === undefined ? '' : ` ${t('diferencas', { n: x.total })}`}</button>` : '')).join('');
  caixa.querySelectorAll<HTMLButtonElement>('button').forEach((b) => b.addEventListener('click', () => trocarTake(+b.dataset.i!)));
}

function usarTake(lado: Lado) {
  if (lado === 'B') serie[ativo] = takes.B;
  else for (const x of serie) if (x) x.total = undefined;
  const mini = $<HTMLImageElement>('mini' + lado);
  mini.src = takes[lado]!.canvas.toDataURL('image/jpeg', 0.6); mini.hidden = false;
  $('varrer').hidden = !(takes.A?.video && takes.B?.video);
  if (takes.A && takes.B) analisar();
}

async function trocarTempo(lado: Lado) {
  const take = takes[lado];
  if (!take?.video) return;
  await buscar(take.video, +$<HTMLInputElement>('t' + lado).value);
  Object.assign(take, capturar(take.video, take.video.videoWidth, take.video.videoHeight), { gente: undefined, marcas: undefined });
  $<HTMLImageElement>('mini' + lado).src = take.canvas.toDataURL('image/jpeg', 0.6);
  if (takes.A && takes.B) analisar();
}

/** O take 2 no tamanho do take 1 e, se a câmera mudou de lugar, também na posição dela. */
function alinharB(A: Take, B: Take): Take {
  const largura = A.canvas.width, campo = alinhar(A.dados, B.dados);
  if (!campo && B.canvas.width === largura) return B;
  const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true })!;
  cv.width = largura; cv.height = campo ? A.canvas.height : Math.round(B.canvas.height * (largura / B.canvas.width));
  if (campo) g.putImageData(new ImageData(endireitar(B.dados, campo, cv.width, cv.height), cv.width, cv.height), 0, 0);
  else g.drawImage(B.canvas, 0, 0, cv.width, cv.height);
  return { canvas: cv, dados: g.getImageData(0, 0, cv.width, cv.height), nome: B.nome, ...(campo ? { camera: (campo.camera * largura) / campo.w } : {}) };
}

function analisar() {
  const { A, B } = takes;
  if (!A || !B) return;
  if (B.alinhado?.fonte !== B.dados || B.alinhado.base !== A.dados) B.alinhado = { fonte: B.dados, base: A.dados, take: { ...alinharB(A, B), gente: undefined } };
  takes.Bn = B.alinhado.take;
  resultado = comparar(A.dados, takes.Bn.dados, { ignorar: areas, endireitado: takes.Bn.camera });
  selecionada = -1;
  ($('visor').querySelector('.vazio') as HTMLElement).hidden = true;
  $('tela').hidden = false;
  ($('salvar') as HTMLButtonElement).disabled = ($('relatorio') as HTMLButtonElement).disabled = false;
  contar();
  desenharLista();
  desenhar();
  void separarPessoas(A, takes.Bn);
}

/** O resultado aparece na hora. Quando a rede termina, a lista se refaz com as pessoas à parte. */
async function separarPessoas(A: Take, B: Take) {
  const meu = ++pedidoPessoas;
  $('estadoPessoas').textContent = resultado!.regioes.length ? t('pessoasLendo') : '';
  const [a, b] = await Promise.all([gente(A), gente(B)]);
  if (meu !== pedidoPessoas) return;
  if (a && b && resultado) {
    resultado = comparar(A.dados, B.dados, { ignorar: areas, endireitado: B.camera, pessoas: { a, b, w: GRADE, h: Math.round((GRADE * A.dados.height) / A.dados.width) } });
    selecionada = -1;
    contar(); desenharLista(); desenhar();
  }
  $('estadoPessoas').textContent = !a || !b ? t('pessoasFalhou') : resultado?.regioes.some((r) => r.pessoa) ? t('pessoasDica') : '';
  document.documentElement.dataset.pessoas = a && b ? 'sim' : 'nao';
}

const chave = (r: Regiao) => `${r.tipo}:${Math.round(r.x / 24)}:${Math.round(r.y / 24)}`;
function marcaDe(r: Regiao): Marca {
  const m = ((takes.B!.marcas ??= new Map())), k = chave(r);
  if (!m.has(k)) m.set(k, { situacao: '', nota: '' });
  return m.get(k)!;
}
function contar() {
  takes.B!.total = resultado!.regioes.filter((r) => !r.soLuz && marcaDe(r).situacao !== 'ignorar').length;
  desenharSerie();
}
const grupoDe = (r: Regiao) => (r.pessoa ? 'pessoas' : r.soLuz ? 'luz' : 'cenario');

const textoAchado = (a: Achado) => t('achado-' + a.codigo, { v: a.valor.toLocaleString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US') });

function desenharLista() {
  const r = resultado;
  if (!r) { $('achados').innerHTML = `<li class="nada">${t('nenhumaAnalise')}</li>`; return; }
  $('achados').innerHTML = r.achados.length ? r.achados.map((a) => `<li>${textoAchado(a)}</li>`).join('') : `<li>${t('tudoIgual')}</li>`;
  const linha = (g: Regiao, i: number) => {
    const m = marcaDe(g), aberta = i === selecionada;
    return `<li data-i="${i}" class="${[aberta ? 'sel' : '', m.situacao === 'ignorar' ? 'fora' : ''].join(' ')}"><button class="abrir" aria-expanded="${aberta}"><span class="n" style="background:${COR[g.gravidade!]}">${i + 1}</span><span>${t('tipo-' + g.tipo)}<small>${t('doQuadro', { p: (g.area * 100).toFixed(1) })}, ΔE ${g.deltaE.toFixed(0)}${m.nota ? `. ${esc(m.nota)}` : ''}</small></span><span class="tag" style="color:${COR[g.gravidade!]}">${m.situacao ? t('marca-' + m.situacao) : t('grav-' + g.gravidade)}</span></button>${aberta ? `<div class="marcar"><div class="escolha" role="group" aria-label="${t('marca')}">${(['', 'erro', 'proposital', 'ignorar'] as const).map((x) => `<button data-marca="${x}" aria-pressed="${m.situacao === x}">${t('marca-' + x)}</button>`).join('')}</div><input type="text" class="nota" maxlength="160" value="${esc(m.nota)}" placeholder="${t('anotar')}" aria-label="${t('anotar')}"></div>` : ''}</li>`;
  };
  const grupos = ['cenario', 'pessoas', 'luz'].map((g) => [g, r.regioes.map((x, i) => [x, i] as const).filter(([x]) => grupoDe(x) === g)] as const).filter(([, l]) => l.length);
  $('regioes').innerHTML = grupos.length ? grupos.map(([g, l]) => `${grupos.length > 1 || g !== 'cenario' ? `<h3>${t('grupo-' + g)}</h3>` : ''}<ul>${l.map(([x, i]) => linha(x, i)).join('')}</ul>`).join('') : `<p class="nada">${t('nenhumaLocal')}</p>`;
  $('regioes').querySelectorAll<HTMLElement>('li[data-i]').forEach((li) => {
    const i = +li.dataset.i!, g = r.regioes[i];
    li.querySelector('.abrir')!.addEventListener('click', () => { selecionada = i === selecionada ? -1 : i; desenharLista(); desenhar(); $('regioes').querySelector<HTMLElement>(`li[data-i="${i}"] .abrir`)?.focus(); });
    li.querySelectorAll<HTMLButtonElement>('[data-marca]').forEach((b) => b.addEventListener('click', () => { marcaDe(g).situacao = b.dataset.marca as Marca['situacao']; contar(); desenharLista(); desenhar(); $('regioes').querySelector<HTMLElement>(`li[data-i="${i}"] [aria-pressed=true]`)?.focus(); }));
    li.querySelector<HTMLInputElement>('.nota')?.addEventListener('change', (e) => { marcaDe(g).nota = (e.target as HTMLInputElement).value.trim(); });
  });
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
    if (selecionada >= 0 ? i !== selecionada : marcaDe(r).situacao === 'ignorar') return;
    g.setLineDash(r.pessoa ? [esp * 5, esp * 3] : []);
    const cor = COR_CANVAS[r.gravidade!];
    g.strokeStyle = 'rgba(8,9,10,.7)'; g.lineWidth = esp * 2; g.strokeRect(r.x, r.y, r.w, r.h);
    g.strokeStyle = cor; g.lineWidth = esp; g.strokeRect(r.x, r.y, r.w, r.h);
    g.setLineDash([]);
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
    const reto = alinharB({ ...qa, nome: '' }, { ...qb, nome: '' }), r = comparar(qa.dados, reto.dados, { endireitado: reto.camera });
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
  desenharConferencia();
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
  const comp = p.comparacoes[p.comparacoes.length - 1].id, extras = (p.extras ?? {}) as Record<string, any>;
  p = { ...p, extras: { ...extras, continuidade: { ...(extras.continuidade ?? {}), [comp]: { take: ativo + 2, areas, diferencas: resultado.regioes.map((r) => ({ grupo: grupoDe(r), ...marcaDe(r) })) } } } };
  atualizarProjeto(p);
  avisar(t('salvo'));
});

const jpeg = (c: HTMLCanvasElement) => dataUrlParaBytes(c.toDataURL('image/jpeg', 0.85));
function reduzir(fonte: HTMLCanvasElement, largura = 900) {
  const e = Math.min(1, largura / fonte.width), c = document.createElement('canvas');
  c.width = Math.round(fonte.width * e); c.height = Math.round(fonte.height * e);
  c.getContext('2d')!.drawImage(fonte, 0, 0, c.width, c.height);
  return c;
}
/** O mesmo pedaço dos dois takes, lado a lado. */
function parDe(r: Regiao) {
  const A = takes.A!.canvas, B = takes.Bn!.canvas, { dx, dy } = resultado!.deslocamento, c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 900; c.height = 376;
  g.fillStyle = '#000'; g.fillRect(0, 0, 900, 376);
  const lado = Math.max(r.w * 1.35, (r.h * 1.35 * 446) / 376, A.width * 0.12), alto = (lado * 376) / 446, x = r.x + r.w / 2 - lado / 2, y = r.y + r.h / 2 - alto / 2;
  for (const [im, k, ox, oy] of [[A, 0, 0, 0], [B, 454, dx, dy]] as const) { g.save(); g.beginPath(); g.rect(k, 0, 446, 376); g.clip(); g.drawImage(im, k - ((x + ox) * 446) / lado, -((y + oy) * 446) / lado, (im.width * 446) / lado, (im.height * 446) / lado); g.restore(); }
  return c;
}
const quebrar = (s: string, n = 62) => s.split(/\s+/).reduce<string[]>((l, p) => { const u = l[l.length - 1]; if (u !== undefined && (u + ' ' + p).length <= n) l[l.length - 1] = `${u} ${p}`; else l.push(p); return l; }, []);

$('relatorio').addEventListener('click', () => {
  if (!resultado || !takes.A || !takes.Bn) return;
  const antes = [modo, selecionada] as const, fotos: HTMLCanvasElement[] = [];
  selecionada = -1;
  for (const m of ['a', 'b', 'mapa']) { modo = m; desenhar(); fotos.push(reduzir($<HTMLCanvasElement>('tela'))); }
  [modo, selecionada] = antes; desenhar();
  const itens = lista(), falta = itens.filter((i) => !i.ok).map((i) => i.texto);
  const quadro = (c: HTMLCanvasElement, titulo: string, linhas: string[]): QuadroPdf => ({ jpeg: jpeg(c), largura: c.width, altura: c.height, titulo, linhas: linhas.slice(0, 6) });
  const quadros = [
    quadro(fotos[0], 'Take 1', quebrar(takes.A.nome)),
    quadro(fotos[1], `Take ${ativo + 2}`, quebrar(takes.Bn.nome)),
    quadro(fotos[2], t('mapaTitulo'), [...resultado.achados.flatMap((a) => quebrar(textoAchado(a))), t('conferidos', { n: itens.length - falta.length, t: itens.length }), ...(falta.length ? quebrar(t('faltam', { l: falta.join(', ') })) : [])]),
    ...resultado.regioes.flatMap((r, i) => {
      const m = marcaDe(r);
      return m.situacao === 'ignorar' ? [] : [quadro(parDe(r), `${i + 1}. ${t('tipo-' + r.tipo)}`, [`${t('grupo-' + grupoDe(r))} · ${t('grav-' + r.gravidade)} · ${t('marca-' + m.situacao)}`, `${t('doQuadro', { p: (r.area * 100).toFixed(1) })}, Delta E ${r.deltaE.toFixed(0)}`, ...quebrar(m.nota).filter(Boolean)])];
    }),
  ];
  const plano = obterProjeto().planos.find((x) => x.id === $<HTMLSelectElement>('plano').value);
  const pdf = gerarPdf(t('tituloRelatorio'), [obterProjeto().titulo, plano?.nome, `Take 1 x Take ${ativo + 2}`, new Date().toLocaleString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US', { dateStyle: 'short', timeStyle: 'short' })].filter(Boolean).join(' · '), quadros);
  baixar(new Blob([pdf as Uint8Array<ArrayBuffer>], { type: 'application/pdf' }), 'continuidade.pdf');
});

const ITENS = ['figurino', 'cabelo', 'objetos', 'luz', 'camera'];
const chaveDaLista = () => $<HTMLSelectElement>('plano').value || 'geral';
function lista(): ItemConferencia[] {
  const todas = obterProjeto().extras?.conferencia as Record<string, unknown> | undefined, k = chaveDaLista(), l = todas && Object.hasOwn(todas, k) ? todas[k] : null;
  return Array.isArray(l) ? l.filter((i) => i && typeof i.texto === 'string').slice(0, 60).map((i) => ({ texto: i.texto.slice(0, 80), ok: i.ok === true })) : ITENS.map((i) => ({ texto: t('item-' + i), ok: false }));
}
function mudarLista(f: (l: ItemConferencia[]) => ItemConferencia[]) {
  const p = obterProjeto(), l = f(lista());
  atualizarProjeto({ ...p, extras: { ...(p.extras ?? {}), conferencia: { ...((p.extras?.conferencia as object) ?? {}), [chaveDaLista()]: l } } });
}
function desenharConferencia() {
  const foco = (document.activeElement as HTMLElement | null)?.id;
  $('conferencia').innerHTML = lista().map((i, k) => `<li><label><input type="checkbox" id="item${k}" ${i.ok ? 'checked' : ''}><span>${esc(i.texto)}</span></label><button class="x" data-tirar="${k}" aria-label="${esc(t('tirarItem', { n: i.texto }))}">×</button></li>`).join('');
  $('conferencia').querySelectorAll<HTMLInputElement>('input').forEach((c, k) => c.addEventListener('change', () => mudarLista((l) => l.map((i, j) => (j === k ? { ...i, ok: c.checked } : i)))));
  $('conferencia').querySelectorAll<HTMLElement>('[data-tirar]').forEach((b) => b.addEventListener('click', () => mudarLista((l) => l.filter((_, j) => j !== +b.dataset.tirar!))));
  if (foco?.startsWith('item')) $(foco)?.focus();
}
$('novoItem').addEventListener('submit', (e) => {
  e.preventDefault();
  const c = $<HTMLInputElement>('textoItem'), texto = c.value.trim();
  if (texto) { mudarLista((l) => [...l, { texto, ok: false }]); c.value = ''; }
});
$('desmarcar').addEventListener('click', () => mudarLista((l) => l.map((i) => ({ ...i, ok: false }))));
$('plano').addEventListener('change', desenharConferencia);

function desenharAreas() {
  $('areas').innerHTML = [...areas, ...(rascunho ? [rascunho] : [])].map((a) => `<i style="left:${a.x * 100}%;top:${a.y * 100}%;width:${a.w * 100}%;height:${a.h * 100}%"></i>`).join('');
  $('visor').classList.toggle('marcando', marcandoArea);
  $('marcarArea').setAttribute('aria-pressed', String(marcandoArea));
  $('limparAreas').hidden = !areas.length;
}
$('marcarArea').addEventListener('click', () => { marcandoArea = !marcandoArea; if (marcandoArea) avisar(t('areaDica'), 6000); desenharAreas(); });
$('limparAreas').addEventListener('click', () => { areas = []; desenharAreas(); analisar(); });
$('maisTake').addEventListener('click', () => $('fMais').click());
$('fMais').addEventListener('change', (e) => { const c = e.target as HTMLInputElement, f = [...(c.files ?? [])]; c.value = ''; void somarTakes(f); });

(['A', 'B'] as Lado[]).forEach((lado) => {
  $<HTMLInputElement>('f' + lado).addEventListener('change', (e) => {
    const a = e.target as HTMLInputElement, f = a.files?.[0];
    if (lado === 'B' && a.files!.length > 1) void somarTakes([...a.files!]);
    else if (f) definir(lado, URL.createObjectURL(f), f.name.replace(/\.[^.]+$/, ''), f.type.startsWith('video/'));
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
  guardar: (quadro) => {
    const cena = $<HTMLInputElement>('cenaFoto').value.trim() || '1', campo = $<HTMLInputElement>('takeFoto'), n = Math.max(1, +campo.value || 1);
    const nome = t('nomeFoto', { c: cena, n, h: new Date().toLocaleTimeString(idiomaAtual() === 'pt' ? 'pt-BR' : 'en-US', { hour: '2-digit', minute: '2-digit' }) });
    atualizarProjeto(addToProject(obterProjeto(), 'referencias', { id: novoId('ref'), plano: $<HTMLSelectElement>('plano').value || undefined, nome, imagem: reduzir(quadro, 960).toDataURL('image/jpeg', 0.82), origem: 'continuidade' }));
    campo.value = String(n + 1);
    avisar(t('fotoGuardada', { n: nome }));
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
const noQuadro = (e: PointerEvent) => { const r = $('tela').getBoundingClientRect(), lim = (v: number) => Math.min(1, Math.max(0, v)); return [lim((e.clientX - r.left) / r.width), lim((e.clientY - r.top) / r.height)]; };
let canto: number[] | null = null;
$('visor').addEventListener('pointerdown', (e) => { if (!marcandoArea || !resultado) return; canto = noQuadro(e); $('visor').setPointerCapture(e.pointerId); });
$('visor').addEventListener('pointermove', (e) => { if (!canto) return; const [x, y] = noQuadro(e); rascunho = { x: Math.min(x, canto[0]), y: Math.min(y, canto[1]), w: Math.abs(x - canto[0]), h: Math.abs(y - canto[1]) }; desenharAreas(); });
$('visor').addEventListener('pointerup', () => {
  if (!canto) return;
  canto = null;
  if (rascunho && rascunho.w > 0.01 && rascunho.h > 0.01) { areas.push(rascunho); marcandoArea = false; rascunho = null; desenharAreas(); analisar(); }
  else { rascunho = null; desenharAreas(); }
});
$('visor').addEventListener('pointerdown', (e) => { if (marcandoArea) return; if (modo !== 'cortina' || !resultado) return; arrastando = true; $('visor').setPointerCapture(e.pointerId); mover(e); });
$('visor').addEventListener('pointermove', (e) => { if (arrastando) mover(e); });
$('visor').addEventListener('pointerup', () => { arrastando = false; });
aoMudarProjeto(listarProjeto);
listarProjeto(obterProjeto());
desenharLista();
document.documentElement.dataset.pronto = idiomaAtual();
