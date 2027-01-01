import type { Rede } from './rede';
import type { ImagemRGBA } from './continuidade';

/** Recortes quadrados que cobrem o quadro. Gente pequena só aparece para a rede quando o recorte chega perto. */
export function recortes(largura: number, altura: number): [number, number, number][] {
  const m = Math.min(largura, altura), r: [number, number, number][] = [];
  const cobrir = (lado: number) => {
    const nx = Math.max(1, Math.ceil((largura / lado - 1) / 0.6) + 1), ny = Math.max(1, Math.ceil((altura / lado - 1) / 0.6) + 1);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) r.push([nx > 1 ? ((largura - lado) * i) / (nx - 1) : (largura - lado) / 2, ny > 1 ? ((altura - lado) * j) / (ny - 1) : (altura - lado) / 2, lado]);
  };
  cobrir(m);
  cobrir(m * 0.62);
  return r;
}

/** Onde há gente, de 0 a 1, numa grade de `w` por `h` que cobre a imagem inteira. */
export function acharPessoas(img: ImagemRGBA, rede: Rede, w: number, h: number): Float32Array {
  const fora = new Float32Array(w * h), N = rede.lado, entrada = new Float32Array(N * N * 3);
  for (const [x0, y0, lado] of recortes(img.width, img.height)) {
    for (let y = 0, k = 0; y < N; y++) for (let x = 0; x < N; x++, k += 3) {
      const i = (Math.min(img.height - 1, Math.floor(y0 + ((y + 0.5) * lado) / N)) * img.width + Math.min(img.width - 1, Math.floor(x0 + ((x + 0.5) * lado) / N))) * 4;
      entrada[k] = img.data[i] / 255; entrada[k + 1] = img.data[i + 1] / 255; entrada[k + 2] = img.data[i + 2] / 255;
    }
    const m = rede.rodar(entrada), ex = img.width / w, ey = img.height / h;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = Math.floor((((x + 0.5) * ex - x0) / lado) * N), v = Math.floor((((y + 0.5) * ey - y0) / lado) * N);
      if (u < 0 || v < 0 || u >= N || v >= N) continue;
      const k = y * w + x;
      if (m[v * N + u] > fora[k]) fora[k] = m[v * N + u];
    }
  }
  return fora;
}
