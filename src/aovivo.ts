import { avisar, t } from '../lumiere-ui/ui';
import { bordas, paraLab } from './continuidade';
import { aconselhar, encaixar, niveis, type Nivel } from './guia';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
type Sobre = 'transparente' | 'contorno' | 'alternar';

interface Opcoes {
  take1: () => HTMLCanvasElement | null;
  capturado: (lado: 'A' | 'B', quadro: HTMLCanvasElement) => void;
  guardar: (quadro: HTMLCanvasElement) => void;
  aoAbrir: (aberta: boolean) => void;
}

export function criarAoVivo({ take1, capturado, guardar, aoAbrir }: Opcoes) {
  const video = $<HTMLVideoElement>('camera'), sobre = $<HTMLCanvasElement>('sobreposto'), caixa = $('aoVivo'), cena = video.parentElement!;
  let fluxo: MediaStream | null = null, pedido = 0, lado: 'environment' | 'user' = 'environment', modo: Sobre = 'transparente', alvo: Nivel[] | null = null;
  let relogio = 0, troca = 0;

  const proporcao = () => { const a = take1(); return a ? a.width / a.height : video.videoWidth / (video.videoHeight || 1) || 16 / 9; };

  /** O recorte do vídeo que cai dentro da proporção do take 1, igual ao que se vê na tela. */
  function quadroAtual(largura: number) {
    const W = video.videoWidth, H = video.videoHeight, A = proporcao();
    const w = Math.min(W, H * A), h = w / A, cv = document.createElement('canvas');
    cv.width = Math.round(Math.min(largura, w)); cv.height = Math.round(cv.width / A);
    cv.getContext('2d', { willReadFrequently: true })!.drawImage(video, (W - w) / 2, (H - h) / 2, w, h, 0, 0, cv.width, cv.height);
    return cv;
  }
  const pixels = (cv: HTMLCanvasElement) => cv.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height);

  function desenharContorno(a: HTMLCanvasElement) {
    const lab = paraLab(pixels(a), 640), g = bordas(lab), id = new ImageData(lab.w, lab.h);
    const corte = Float32Array.from(g).sort()[Math.floor(g.length * 0.9)] || 1;
    for (let k = 0; k < g.length; k++) { id.data[k * 4] = id.data[k * 4 + 1] = id.data[k * 4 + 2] = 255; id.data[k * 4 + 3] = Math.max(0, Math.min(1, (g[k] / corte - 0.55) / 0.9)) * 255; }
    sobre.width = lab.w; sobre.height = lab.h;
    sobre.getContext('2d')!.putImageData(id, 0, 0);
  }

  function atualizar() {
    const a = take1(), tem = !!a;
    cena.style.setProperty('--ar', String(proporcao()));
    sobre.hidden = $('modoSobre').hidden = !tem;
    $('refazerTake1').hidden = !tem;
    $('campoForca').hidden = !tem || modo === 'alternar';
    $('capturar').textContent = t(tem ? 'capturar2' : 'capturar1');
    document.querySelectorAll<HTMLElement>('[data-sobre]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.sobre === modo)));
    $('guia').hidden = true;
    alvo = a ? niveis(pixels(a)) : null;
    clearInterval(troca);
    if (!a) return;
    if (modo === 'contorno') desenharContorno(a);
    else { sobre.width = a.width; sobre.height = a.height; sobre.getContext('2d')!.drawImage(a, 0, 0); }
    const forca = +$<HTMLInputElement>('forca').value / 100;
    sobre.style.opacity = modo === 'alternar' ? '1' : String(modo === 'contorno' ? 0.3 + forca * 0.7 : forca);
    if (modo === 'alternar') { let ve = true; troca = setInterval(() => { ve = !ve; sobre.style.opacity = ve ? '1' : '0'; }, 700) as unknown as number; }
  }

  function guiar() {
    if (!alvo || !video.videoWidth || document.hidden) return;
    const c = aconselhar(encaixar(alvo, niveis(pixels(quadroAtual(480))))), g = $('guia');
    g.hidden = !c;
    if (!c) return;
    const texto = t('guia-' + c);
    if (g.textContent !== texto) g.textContent = texto;
    g.classList.toggle('igual', c === 'igual');
  }

  function parar() {
    pedido++;
    clearInterval(relogio); clearInterval(troca);
    fluxo?.getTracks().forEach((f) => f.stop());
    fluxo = null; video.srcObject = null;
    ($('capturar') as HTMLButtonElement).disabled = ($('guardarFoto') as HTMLButtonElement).disabled = true;
  }

  async function ligar() {
    parar();
    const meu = pedido;
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('', 'NotFoundError');
      const novo = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: lado, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (meu !== pedido) { novo.getTracks().forEach((f) => f.stop()); return; }
      fluxo = novo;
      video.srcObject = novo;
      video.muted = true;
      await new Promise<void>((ok) => { video.addEventListener('loadeddata', () => ok(), { once: true }); video.play().then(ok, () => setTimeout(() => video.play().then(ok, () => undefined), 300)); });
      if (meu !== pedido) return;
      atualizar();
      ($('capturar') as HTMLButtonElement).disabled = ($('guardarFoto') as HTMLButtonElement).disabled = false;
      relogio = setInterval(guiar, 450) as unknown as number;
      const cameras = await Promise.resolve(navigator.mediaDevices.enumerateDevices?.() ?? []).then((l) => l.filter((d) => d.kind === 'videoinput'), () => []);
      $('virarCamera').hidden = cameras.length < 2;
    } catch (e) {
      if (meu !== pedido) return;
      const nome = (e as DOMException).name;
      fechar();
      avisar(t(nome === 'NotAllowedError' || nome === 'SecurityError' ? 'cameraNegada' : nome === 'NotReadableError' ? 'cameraOcupada' : 'cameraFalta'), 6000);
    }
  }

  function abrir() { caixa.hidden = false; aoAbrir(true); atualizar(); void ligar(); }
  function fechar() { if (caixa.hidden) return; parar(); caixa.hidden = true; aoAbrir(false); }

  function capturar() {
    if (!fluxo) return;
    const qual = take1() ? 'B' : 'A', quadro = quadroAtual(1600);
    if (qual === 'B') { capturado('B', quadro); fechar(); } else { capturado('A', quadro); atualizar(); avisar(t('take1Pronto')); }
  }

  $('abrirCamera').addEventListener('click', () => (caixa.hidden ? abrir() : fechar()));
  $('fecharCamera').addEventListener('click', fechar);
  $('capturar').addEventListener('click', capturar);
  $('guardarFoto').addEventListener('click', () => { if (fluxo) guardar(quadroAtual(1600)); });
  $('refazerTake1').addEventListener('click', () => { if (fluxo) { capturado('A', quadroAtual(1600)); atualizar(); avisar(t('take1Pronto')); } });
  $('virarCamera').addEventListener('click', () => { lado = lado === 'user' ? 'environment' : 'user'; void ligar(); });
  $('forca').addEventListener('input', () => { const f = +$<HTMLInputElement>('forca').value / 100; sobre.style.opacity = String(modo === 'contorno' ? 0.3 + f * 0.7 : f); });
  document.querySelectorAll<HTMLElement>('[data-sobre]').forEach((b) => b.addEventListener('click', () => { modo = b.dataset.sobre as Sobre; atualizar(); }));
  video.addEventListener('resize', () => cena.style.setProperty('--ar', String(proporcao())));
  addEventListener('pagehide', parar);
  addEventListener('pageshow', (e) => { if (e.persisted && !caixa.hidden) void ligar(); });
  return { atualizar: () => { if (!caixa.hidden) atualizar(); }, fechar };
}
