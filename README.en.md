# Continuity Checker

[![Tests](https://github.com/anac-borba/Comparador-de-Continuidade/actions/workflows/testes.yml/badge.svg)](https://github.com/anac-borba/Comparador-de-Continuidade/actions/workflows/testes.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6)
![MIT license](https://img.shields.io/badge/license-MIT-555)

*Leia em português: [README.md](README.md)*

**Status:** stable and complete. From here on, fixes only.

A film tool that compares two takes of the same shot and points out what changed between them: an object that appeared or vanished, a costume in another color, different light, a camera off its mark. It runs entirely in the browser and never sends the images to a server.

**[Open the tool](https://anac-borba.github.io/Comparador-de-Continuidade/)** (interface in Portuguese)

![Continuity checker screen](docs/tela.png)


Part of **[The Lumière project](https://anac-borba.github.io/en/projeto-lumiere/)**: the four tools share a `.lumiere` project file and the [cor-cinema](https://github.com/anac-borba/Gerador-de-LUT/tree/main/pacote) color library. Portuguese and English interface, light and dark mode, works offline. Written in TypeScript.

## New in 2.8

- **People separated from objects.** A neural network running in the browser finds the people, so a change in an actor’s position no longer mixes with a change in an object.
- **More than two takes** in the same comparison.
- Each difference can be marked as a mistake, intentional or ignored, and areas of the image can be left out.
- Lighting changes show up apart from the others.
- **Checklist** per scene, covering wardrobe, hair, props, light and camera, and a **PDF report** for the crew.
- The live camera keeps photos with scene, take and time.

## New in 2.7

- **Live camera.** Take 1 sits over the camera image, transparent, as an outline or alternating, so actor, props and tripod go back in place before rolling. The tool says which way to move the camera. Nothing is recorded or uploaded.

## New in 2.0

- **Video takes.** Pick a frame from each take, or scan both videos at 8 points and see where the differences are.
- **Measured accuracy.** On a synthetic set of 300 pairs with known changes, it finds **94%** of the changes and **85%** of its flags are correct; a moved camera is detected in 100% of cases with no false alarms. Full results in [`eval/sintetico.md`](eval/sintetico.md) (`npm run sintetico`).
- **Measured on recorded video.** On 60 frame pairs shot handheld, with one computer-made change in each, it finds **98%** of them, with 0.3 objects flagged by mistake per pair. Results in [`eval/mao.md`](eval/mao.md). The videos show museum visitors and are not published. Two takes of the same scene still need to be measured.
- **Lumière project.** Saves the takes and differences to the project and uses frames from the other tools as takes.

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

The algorithm is in [`src/continuidade.ts`](src/continuidade.ts), with no libraries:

1. **Downscaling and Lab.** Both images are reduced to 480 px wide and converted to the Lab color space, where distances match human perception more closely.
2. **Alignment.** The camera shift is estimated by comparing edge maps, which do not change with the light, across every translation within a radius.
3. **Global difference.** The median difference in L, a and b separates what changed across the whole image (exposure, color temperature) from what changed in one place.
4. **Local difference.** Each pixel's ΔE, with the global difference already removed, is smoothed, thresholded and split into connected regions.
5. **Classification.** Edges found only in take 2 mean something appeared, and edges found only in take 1 mean something vanished. With no new edges, the region is a change in color or brightness.

## Run locally

```bash
npm ci
npm run build && python3 -m http.server 8000 -d site   # opens at http://localhost:8000
npm test                                                # unit tests, type check and an end-to-end test in Chrome
```

## License

MIT
