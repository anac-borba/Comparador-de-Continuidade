# Continuity Checker

*Leia em português: [README.md](README.md)*

A film tool that compares two takes of the same shot and points out what changed between them: an object that appeared or vanished, a costume in another color, different light, a camera off its mark. It runs entirely in the browser and never sends the images to a server.

**[Open the tool](https://anac-borba.github.io/Comparador-de-Continuidade/)** (interface in Portuguese)

![Continuity checker screen](docs/tela.png)

## What it finds

In the included example, made with [Previs 3D](https://github.com/anac-borba/Previs-3D), take 2 has four errors, and the tool finds all of them:

| Change in take 2 | How it is reported |
| --- | --- |
| The camera moved slightly | Overall finding: frame shifted by about 15 px |
| The key light got warmer | Overall finding: warmer light or white balance |
| The actor's costume changed color | Region 1, "Cor diferente" (different color) |
| A backpack appeared on the floor | Region 2, "Algo apareceu no take 2" (something appeared in take 2) |

## How it works

```mermaid
flowchart LR
  t1["Take 1"] & t2["Take 2"] --> lab["Downscale and Lab"] --> al["Alignment<br/>by edges"] --> glob["Global difference<br/>exposure and color"] --> loc["Local difference<br/>ΔE by region"] --> cls["Classification<br/>appeared, gone, color"]
```

The algorithm is in [`continuidade.js`](continuidade.js), with no libraries:

1. **Downscaling and Lab.** Both images are reduced to 480 px wide and converted to the Lab color space, where distances match human perception more closely.
2. **Alignment.** The camera shift is estimated by comparing edge maps, which do not change with the light, across every translation within a radius.
3. **Global difference.** The median difference in L, a and b separates what changed across the whole image (exposure, color temperature) from what changed in one place.
4. **Local difference.** Each pixel's ΔE, with the global difference already removed, is smoothed, thresholded and split into connected regions.
5. **Classification.** Edges found only in take 2 mean something appeared, and edges found only in take 1 mean something vanished. With no new edges, the region is a change in color or brightness.

## Run locally

```bash
python3 -m http.server 8000   # opens at http://localhost:8000
npm test                      # 6 tests with synthetic scenes (Node 22)
```

## License

MIT
