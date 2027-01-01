import { lerRede, type Rede } from './rede';
import { acharPessoas } from './pessoas';

let rede: Promise<Rede> | null = null;
addEventListener('message', async (e: MessageEvent<{ id: number; imagem: { width: number; height: number; data: Uint8ClampedArray }; w: number; h: number }>) => {
  const { id, imagem, w, h } = e.data;
  try {
    rede ??= fetch('pessoas.bin').then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.arrayBuffer(); }).then(lerRede);
    postMessage({ id, mascara: acharPessoas(imagem, await rede, w, h) });
  } catch { rede = null; postMessage({ id, mascara: null }); }
});
