# Gravar os takes de teste

Os números de hoje vêm de imagens desenhadas pelo computador. Falta saber como a ferramenta se sai com câmera, lente e luz de verdade. Dá para gravar em uma hora, com um celular e um tripé (ou uma pilha de livros).

## Antes

- Escolha 3 lugares: uma mesa com objetos, uma pessoa sentada e um cômodo mais aberto.
- Trave o foco e a exposição no celular: segure o dedo na tela até aparecer o aviso.
- Grave deitado, em 1080p. Cada take precisa de 5 segundos.
- **Anote o que você mudou antes de rodar a ferramenta.** Se anotar depois, acaba anotando o que ela achou.

## Os 15 pares

Em cada lugar, grave o take 1 e depois os cinco abaixo. Volte tudo ao lugar entre um e outro.

| Take 2 | O que mudar |
| --- | --- |
| a | Nada. Só pare e grave de novo. Mostra o alarme falso |
| b | Tire ou acrescente um objeto do tamanho de um copo |
| c | Troque a cor de algo: uma blusa, uma almofada, uma capa de livro |
| d | Mude duas coisas pequenas ao mesmo tempo |
| e | Vire o tripé um dedo para o lado, sem mexer na cena |

Se aparecer uma pessoa, peça para ela combinar com você antes: o vídeo vai para um repositório público. Se ela não quiser, use só objetos, ou guarde os vídeos fora do repositório e publique só o resultado.

## Anotar

Ponha os vídeos em `eval/reais/` e escreva um `lista.json`:

```json
[
  {
    "nome": "mesa b",
    "take1": "mesa-1.mp4", "take2": "mesa-b.mp4",
    "segundo1": 2, "segundo2": 2,
    "camera": false,
    "mudancas": [{ "tipo": "sumiu", "onde": [0.62, 0.40, 0.08, 0.15], "o_que": "o copo" }]
  }
]
```

- `tipo` é `apareceu`, `sumiu` ou `cor`.
- `onde` é esquerda, topo, largura e altura, de 0 a 1. O copo do exemplo começa a 62% da largura do quadro.
- `camera` é `true` só no take e.
- No take a, `mudancas` fica vazio: `[]`.

## Medir

Com o `ffmpeg` instalado:

```bash
npm run reais
```

O resultado sai em `eval/reais.md`: quantas mudanças achou, quantos apontamentos estavam certos, e a lista do que passou e do que foi alarme falso.
