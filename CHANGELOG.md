# Mudanças

Todas as versões do projeto, da mais nova para a mais antiga.

## 2.9.0 — 2027-01-02

- **Câmera na mão.** O take 2 é posto na posição de câmera do take 1, com giro, perspectiva e a diferença entre o que está perto e o que está longe. Antes, só um deslocamento de poucos pixels era corrigido.
- Medido em vídeo gravado de verdade: em 60 pares com câmera na mão, as mudanças encontradas passaram de 60% para 98%, e os objetos apontados sem ter mudado caíram de 5,6 para 0,3 por par. Veja `eval/mao.md`.
- O que o take 2 não filmou fica de fora da comparação.

## 2.8.0 — 2027-01-01

- **Pessoas separadas dos objetos.** Uma rede neural que roda no navegador acha as pessoas, e a mudança na posição de um ator deixa de se misturar com a de um objeto.
- **Mais de dois takes** na mesma comparação.
- Cada diferença pode ser marcada como erro, proposital ou ignorada, e áreas da imagem podem ficar de fora.
- Mudança de luz aparece separada das outras.
- **Lista de conferência** por cena, com figurino, cabelo, objetos, luz e câmera, e **relatório em PDF** para a equipe.
- A câmera ao vivo guarda fotos com cena, take e hora.
- Correção: num navegador que não informa quantas câmeras há, a câmera ao vivo fechava sozinha logo depois de abrir.
- Um passeio curto pela ferramenta na primeira visita, e de novo no botão "?".

## 2.7.0 — 2027-01-01

- **Câmera ao vivo.** O take 1 fica por cima da imagem da câmera, transparente, em contorno ou alternando, para pôr ator, objeto e tripé de volta no lugar antes de gravar. A ferramenta avisa para que lado mover a câmera. Nada é gravado nem enviado.
- Correção: o site guardado para uso sem internet agora se renova com qualquer arquivo que mude, não só com o código.
- A câmera ao vivo agora é testada também no Firefox e no WebKit, o motor do Safari.

## 2.6.0 — 2027-01-01

- Quem recebe o link da ferramenta no LinkedIn ou no WhatsApp vê uma imagem dela.
- Quando só a luz muda sobre a mesma superfície, a diferença deixa de aparecer como alta. A comparação olha se a textura continua a mesma nos dois takes.
- Correção: em cena muito escura, a mudança de cor ou de força da luz não era avisada, porque o preto não muda. Agora a medida usa só a parte iluminada do quadro.
- Novo visual, inspirado no visor de uma câmera de cinema: a imagem ocupa a tela, e os dados técnicos ficam no topo. A fonte agora é a Archivo, servida pelo próprio site.
- Takes de exemplo novos: o laboratório de *Metrópolis* (1927) recriado na Previs, com figurino, posição da esfera e câmera diferentes.

## 2.5.0 — 2026-12-25

- Vários projetos: cada projeto fica guardado no navegador, e a [central](https://anac-borba.github.io/Gerador-de-LUT/projetos.html) abre, duplica e exclui qualquer um deles. “Novo projeto” não apaga mais o anterior.
- Correção: com o armazenamento do navegador cheio, o projeto deixava de ser salvo sem aviso. Agora ele passa para o IndexedDB, que tem muito mais espaço, e, se nem isso funcionar, a ferramenta avisa.
- A comparação salva o tamanho do take, e o dossiê marca as diferenças no lugar certo. A central abre a ferramenta com o plano já escolhido.
- **Segurança:** nomes e imagens de um arquivo `.lumiere` iam para a página sem tratamento, e um projeto preparado por outra pessoa podia rodar código nela. Agora todo texto do projeto é tratado, só imagens embutidas são aceitas e a página recusa scripts de fora. Um teste abre um projeto hostil a cada mudança.
- Biblioteca Cor Cinema atualizada: um EXR cortado não congela mais a página, e o código de tempo em 23,976 e 29,97 quadros por segundo conta quadros inteiros.
- Um projeto salvo que não pode ser lido é guardado numa cópia em vez de apagado.
- Acessibilidade: a página passa no axe (WCAG 2.1 AA) no celular e no computador, no claro e no escuro, e o CI barra qualquer problema novo.
- O aviso do visor ficou legível no modo claro.

## 2.4.0 — 2026-12-23

- Visual novo em preto, branco e cinza, igual nas quatro ferramentas, no caderno e na página do projeto.
- Barra do topo mais compacta no celular.
- O campo do nome mostra "Dar nome ao projeto" enquanto o projeto não tem nome.

## 2.3.0 — 2026-12-23

- cor-cinema 2.3.0.

## 2.2.0 — 2026-12-23

- cor-cinema 2.2.0 e link para o Caderno de cinema na barra do projeto.

## 2.0.1 — 23/12/2026

- Corrige o modo claro: clicar em qualquer lugar da página trocava a cortina pelo mapa de diferenças.

## 2.0.0 — 2026-12-23

- Compara takes em vídeo: escolha o quadro de cada take ou varra os dois vídeos em 8 pontos e veja onde estão as diferenças.
- Precisão medida num conjunto sintético de 300 pares com mudanças conhecidas: 94% das mudanças encontradas e 86% dos apontamentos corretos (`npm run sintetico`).
- Salva os dois takes e as diferenças no projeto Lumière e usa quadros salvos pelas outras ferramentas como take.
- Interface em português e inglês, modo claro e escuro, funciona offline.
- Código em TypeScript; teste de ponta a ponta com dois vídeos.

## 1.0.0 — 22/12/2026

Primeira versão estável.

- Alinha dois takes do mesmo plano e compara cor no espaço Lab.
- Aponta e classifica as diferenças: objeto que apareceu ou sumiu, mudança de cor e luz, movimento de câmera.
- Tudo roda no navegador.
