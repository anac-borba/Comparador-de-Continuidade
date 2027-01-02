# Continuidade

[![Testes](https://github.com/anac-borba/Comparador-de-Continuidade/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Comparador-de-Continuidade/actions/workflows/testes.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-555)

*Read in English: [README.en.md](README.en.md)*

**Situação:** estável e completo. Daqui para a frente, só correções.

Ferramenta para cinema que compara dois takes do mesmo plano e aponta o que mudou entre eles: um objeto que apareceu ou sumiu, um figurino com outra cor, a luz diferente, a câmera fora da marca. Roda inteira no navegador, sem enviar as imagens para nenhum servidor.

**[Abrir a ferramenta](https://anac-borba.github.io/Comparador-de-Continuidade/)**

![Tela da ferramenta de continuidade](docs/tela.png)


Os projetos das quatro ferramentas ficam na **[central do Lumière](https://anac-borba.github.io/Gerador-de-LUT/projetos.html)**, que junta tudo por plano e gera o dossiê em PDF.

Faz parte do **[Projeto Lumière](https://anac-borba.github.io/projeto-lumiere/)**: as quatro ferramentas compartilham um arquivo de projeto `.lumiere` e a biblioteca de cor [cor-cinema](https://github.com/anac-borba/Gerador-de-LUT/tree/main/pacote). Interface em português e inglês, modo claro e escuro, funciona offline. Código em TypeScript.

## Novo na versão 2.8

- **Pessoas separadas dos objetos.** Uma rede neural que roda no navegador acha as pessoas, e a mudança na posição de um ator deixa de se misturar com a de um objeto.
- **Mais de dois takes** na mesma comparação.
- Cada diferença pode ser marcada como erro, proposital ou ignorada, e áreas da imagem podem ficar de fora.
- Mudança de luz aparece separada das outras.
- **Lista de conferência** por cena, com figurino, cabelo, objetos, luz e câmera, e **relatório em PDF** para a equipe.
- A câmera ao vivo guarda fotos com cena, take e hora.

## Novo na versão 2.7

- **Câmera ao vivo.** O take 1 fica por cima da imagem da câmera, transparente, em contorno ou alternando, para pôr ator, objeto e tripé de volta no lugar antes de gravar. A ferramenta avisa para que lado mover a câmera. Nada é gravado nem enviado.

## Novo na versão 2.0

- **Takes em vídeo.** Escolha o quadro de cada take ou varra os dois vídeos em 8 pontos e veja onde estão as diferenças.
- **Precisão medida.** Num conjunto sintético de 300 pares com mudanças conhecidas, encontra **94%** das mudanças e **85%** dos apontamentos estão certos; a câmera fora da marca é detectada em 100% dos casos, sem alarme falso. Resultado completo em [`eval/sintetico.md`](eval/sintetico.md) (`npm run sintetico`). Falta medir com takes gravados de verdade: o roteiro está em [`eval/GRAVACAO.md`](eval/GRAVACAO.md).
- **Medido em vídeo gravado.** Em 60 pares de quadros filmados com câmera na mão, com uma mudança posta por computador em cada um, encontra **98%** delas, com 0,3 objeto apontado por engano em cada par. Resultado em [`eval/mao.md`](eval/mao.md). Os vídeos mostram visitantes de um museu e não são publicados. Falta medir com dois takes da mesma cena.
- **Projeto Lumière.** Salva os takes e as diferenças no projeto e usa quadros das outras ferramentas como take.

## O que ela encontra

O exemplo incluído recria o laboratório de *Metrópolis* (1927) na [Previs 3D](https://github.com/anac-borba/Previs-3D). O take 2 tem três erros, e a ferramenta encontra todos:

| Mudança no take 2 | Como aparece |
| --- | --- |
| A câmera girou meio grau | Plano geral: quadro deslocado cerca de 13 px |
| A roupa do inventor mudou de cor | Região 1, "Cor diferente" |
| A esfera mudou de lugar | Regiões 2 e 3: "Algo sumiu no take 2" onde ela estava, "Algo apareceu no take 2" onde ela foi parar |

## Como funciona

```mermaid
flowchart LR
  t1["Take 1"] & t2["Take 2"] --> lab["Redução e Lab"] --> al["Alinhamento<br/>por bordas"] --> glob["Diferença global<br/>exposição e cor"] --> loc["Diferença local<br/>ΔE em regiões"] --> cls["Classificação<br/>apareceu, sumiu, cor"]
```

O algoritmo está em [`src/continuidade.ts`](src/continuidade.ts), sem bibliotecas:

1. **Redução e Lab.** As duas imagens são reduzidas para 480 px de largura e convertidas para o espaço de cor Lab, em que distâncias correspondem melhor à percepção humana.
2. **Alinhamento.** O deslocamento da câmera é estimado comparando mapas de bordas, que não mudam com a luz, em todas as translações possíveis dentro de um raio. Quando a câmera girou, chegou perto ou andou mais do que isso, pontos da cena são seguidos de um take ao outro e o take 2 é redesenhado da posição do take 1, com perspectiva e paralaxe.
3. **Diferença global.** A mediana da diferença de L, a e b separa o que mudou na imagem toda (exposição, temperatura de cor) do que mudou em um lugar só.
4. **Diferença local.** O ΔE de cada pixel, já descontada a diferença global, é suavizado, limiarizado e dividido em regiões conectadas.
5. **Classificação.** Contornos que só existem no take 2 indicam que algo apareceu, contornos que só existem no take 1 indicam que algo sumiu; sem contornos novos, a região é uma mudança de cor ou de brilho.

## Rodar localmente

```bash
npm ci
npm run build && python3 -m http.server 8000 -d site   # abre em http://localhost:8000
npm test                                                # testes, tipos e teste de ponta a ponta no Chrome
```

## Licença

MIT
