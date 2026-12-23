# Continuidade

*Read in English: [README.en.md](README.en.md)*

Ferramenta para cinema que compara dois takes do mesmo plano e aponta o que mudou entre eles: um objeto que apareceu ou sumiu, um figurino com outra cor, a luz diferente, a câmera fora da marca. Roda inteira no navegador, sem enviar as imagens para nenhum servidor.

**[Abrir a ferramenta](https://anac-borba.github.io/Comparador-de-Continuidade/)**

![Tela da ferramenta de continuidade](docs/tela.png)

## O que ela encontra

No exemplo incluído, gerado na [Previs 3D](https://github.com/anac-borba/Previs-3D), o take 2 tem quatro erros, e a ferramenta encontra todos:

| Mudança no take 2 | Como aparece |
| --- | --- |
| A câmera deslocou um pouco | Achado geral: quadro deslocado cerca de 15 px |
| A luz principal ficou mais quente | Achado geral: luz ou balanço de branco mais quente |
| O figurino do ator mudou de cor | Região 1, "Cor diferente" |
| Uma mochila apareceu no chão | Região 2, "Algo apareceu no take 2" |

## Como funciona

```mermaid
flowchart LR
  t1["Take 1"] & t2["Take 2"] --> lab["Redução e Lab"] --> al["Alinhamento<br/>por bordas"] --> glob["Diferença global<br/>exposição e cor"] --> loc["Diferença local<br/>ΔE em regiões"] --> cls["Classificação<br/>apareceu, sumiu, cor"]
```

O algoritmo está em [`continuidade.js`](continuidade.js), sem bibliotecas:

1. **Redução e Lab.** As duas imagens são reduzidas para 480 px de largura e convertidas para o espaço de cor Lab, em que distâncias correspondem melhor à percepção humana.
2. **Alinhamento.** O deslocamento da câmera é estimado comparando mapas de bordas, que não mudam com a luz, em todas as translações possíveis dentro de um raio.
3. **Diferença global.** A mediana da diferença de L, a e b separa o que mudou na imagem toda (exposição, temperatura de cor) do que mudou em um lugar só.
4. **Diferença local.** O ΔE de cada pixel, já descontada a diferença global, é suavizado, limiarizado e dividido em regiões conectadas.
5. **Classificação.** Contornos que só existem no take 2 indicam que algo apareceu, contornos que só existem no take 1 indicam que algo sumiu; sem contornos novos, a região é uma mudança de cor ou de brilho.

## Rodar localmente

```bash
python3 -m http.server 8000   # abre em http://localhost:8000
npm test                      # 6 testes com cenas sintéticas (Node 22)
```

## Licença

MIT
