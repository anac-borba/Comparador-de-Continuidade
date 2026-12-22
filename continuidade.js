// Comparação de continuidade entre dois takes. Funciona no navegador (window.Continuidade) e no Node.
// Entrada: duas imagens { data: RGBA (Uint8ClampedArray), width, height }.
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Continuidade = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  const LARGURA_TRABALHO = 480;

  // Reduz a imagem pela média de cada bloco e converte para Lab (D65).
  function paraLab(img, largura) {
    const esc = img.width / largura;
    const w = largura, h = Math.max(1, Math.round(img.height / esc));
    const L = new Float32Array(w * h), A = new Float32Array(w * h), B = new Float32Array(w * h);
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const tab = new Float32Array(256); for (let i = 0; i < 256; i++) tab[i] = lin(i);
    for (let y = 0; y < h; y++) {
      const y0 = Math.floor(y * esc), y1 = Math.max(y0 + 1, Math.floor((y + 1) * esc));
      for (let x = 0; x < w; x++) {
        const x0 = Math.floor(x * esc), x1 = Math.max(x0 + 1, Math.floor((x + 1) * esc));
        let r = 0, g = 0, b = 0, n = 0;
        for (let yy = y0; yy < y1 && yy < img.height; yy++)
          for (let xx = x0; xx < x1 && xx < img.width; xx++) {
            const i = (yy * img.width + xx) * 4;
            r += tab[img.data[i]]; g += tab[img.data[i + 1]]; b += tab[img.data[i + 2]]; n++;
          }
        r /= n; g /= n; b /= n;
        const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
        const Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
        const Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
        const k = y * w + x;
        L[k] = 116 * Y - 16; A[k] = 500 * (X - Y); B[k] = 200 * (Y - Z);
      }
    }
    return { L, A, B, w, h, escala: esc };
  }

  // Magnitude do gradiente da luminância: alinhar por bordas ignora mudanças de luz.
  function bordas(lab) {
    const { L, w, h } = lab, G = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        G[k] = Math.abs(L[k + 1] - L[k - 1]) + Math.abs(L[k + w] - L[k - w]);
      }
    return G;
  }

  // Busca o deslocamento (dx, dy) de B em relação a A que minimiza a diferença de bordas.
  function estimarDeslocamento(ga, gb, w, h, raio) {
    const margem = raio + 1;
    let melhor = { dx: 0, dy: 0, custo: Infinity };
    for (let dy = -raio; dy <= raio; dy++)
      for (let dx = -raio; dx <= raio; dx++) {
        let s = 0;
        for (let y = margem; y < h - margem; y += 2)
          for (let x = margem; x < w - margem; x += 2) s += Math.abs(ga[y * w + x] - gb[(y + dy) * w + (x + dx)]);
        if (s < melhor.custo) melhor = { dx, dy, custo: s };
      }
    return melhor;
  }

  const mediana = (arr) => { const c = Float32Array.from(arr).sort(); return c.length ? c[c.length >> 1] : 0; };

  function desfocar(m, w, h, r) {
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      let s = 0, n = 0;
      for (let x = -r; x < w; x++) {
        if (x + r < w) { s += m[y * w + x + r]; n++; }
        if (x - r - 1 >= 0) { s -= m[y * w + x - r - 1]; n--; }
        if (x >= 0) tmp[y * w + x] = s / n;
      }
    }
    for (let x = 0; x < w; x++) {
      let s = 0, n = 0;
      for (let y = -r; y < h; y++) {
        if (y + r < h) { s += tmp[(y + r) * w + x]; n++; }
        if (y - r - 1 >= 0) { s -= tmp[(y - r - 1) * w + x]; n--; }
        if (y >= 0) out[y * w + x] = s / n;
      }
    }
    return out;
  }

  function comparar(imgA, imgB, opcoes) {
    const op = Object.assign({ limiar: 11, areaMinima: 0.002, raio: 16 }, opcoes || {});
    const la = paraLab(imgA, Math.min(LARGURA_TRABALHO, imgA.width));
    const lb = paraLab(imgB, la.w);
    const w = la.w, h = Math.min(la.h, lb.h);

    // 1. Alinhamento (a câmera pode ter mexido entre os takes).
    const { dx, dy } = estimarDeslocamento(bordas(la), bordas(lb), w, h, op.raio);
    const m = Math.max(Math.abs(dx), Math.abs(dy)) + 2;

    // 2. Diferença global de luz e cor (mediana: mudanças locais não contam).
    const dL = [], dA = [], dB = [];
    for (let y = m; y < h - m; y += 2)
      for (let x = m; x < w - m; x += 2) {
        const ka = y * w + x, kb = (y + dy) * w + (x + dx);
        dL.push(lb.L[kb] - la.L[ka]); dA.push(lb.A[kb] - la.A[ka]); dB.push(lb.B[kb] - la.B[ka]);
      }
    const g = { L: mediana(dL), a: mediana(dA), b: mediana(dB) };

    // 3. Mapa de diferença local (ΔE76) já descontando a diferença global.
    const mapa = new Float32Array(w * h);
    for (let y = m; y < h - m; y++)
      for (let x = m; x < w - m; x++) {
        const ka = y * w + x, kb = (y + dy) * w + (x + dx);
        mapa[ka] = Math.hypot(lb.L[kb] - la.L[ka] - g.L, lb.A[kb] - la.A[ka] - g.a, lb.B[kb] - la.B[ka] - g.b);
      }
    const suave = desfocar(mapa, w, h, 2);

    // 4. Regiões: limiar, fechamento leve e componentes conectados.
    let mascara = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) mascara[k] = suave[k] > op.limiar ? 1 : 0;
    const dil = desfocar(Float32Array.from(mascara), w, h, 3);
    for (let k = 0; k < w * h; k++) mascara[k] = dil[k] > 0.35 ? 1 : 0;

    const rotulo = new Int32Array(w * h), regioes = [], fila = new Int32Array(w * h);
    // Mapas binários de borda, e versões dilatadas, para saber onde surgiram ou sumiram contornos.
    const ga = bordas(la), gb = bordas(lb), T = 5;
    const ba = new Uint8Array(w * h), bb = new Uint8Array(w * h);
    for (let k = 0; k < w * h; k++) { ba[k] = ga[k] > T; bb[k] = gb[k] > T; }
    const dilatar = (b) => { const o = new Uint8Array(w * h); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; o[k] = b[k] | b[k - 1] | b[k + 1] | b[k - w] | b[k + w] | b[k - w - 1] | b[k - w + 1] | b[k + w - 1] | b[k + w + 1]; } return o; };
    const da = dilatar(ba), db = dilatar(bb);
    for (let k0 = 0; k0 < w * h; k0++) {
      if (!mascara[k0] || rotulo[k0]) continue;
      const id = regioes.length + 1;
      let ini = 0, fim = 0; fila[fim++] = k0; rotulo[k0] = id;
      let x0 = w, y0 = h, x1 = 0, y1 = 0, n = 0, somaE = 0, sL = 0, sA = 0, sB = 0, eA = 0, eB = 0;
      while (ini < fim) {
        const k = fila[ini++], x = k % w, y = (k / w) | 0;
        n++; somaE += mapa[k];
        const kb = (y + dy) * w + (x + dx);
        if (kb >= 0 && kb < w * h) { sL += lb.L[kb] - la.L[k] - g.L; sA += lb.A[kb] - la.A[k] - g.a; sB += lb.B[kb] - la.B[k] - g.b; if (bb[kb] && !da[k]) eB++; if (ba[k] && !db[kb]) eA++; }
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const v of [k - 1, k + 1, k - w, k + w]) {
          if (v < 0 || v >= w * h || rotulo[v] || !mascara[v]) continue;
          if ((v === k - 1 && x === 0) || (v === k + 1 && x === w - 1)) continue;
          rotulo[v] = id; fila[fim++] = v;
        }
      }
      const fracao = n / (w * h);
      if (fracao < op.areaMinima) continue;
      const mL = sL / n, mC = Math.hypot(sA / n, sB / n);
      // eB = contornos novos no take 2; eA = contornos do take 1 que não existem mais.
      const minimo = 0.03 * n;
      let tipo;
      if (eB > minimo && eB > 2 * eA) tipo = 'Algo apareceu no take 2';
      else if (eA > minimo && eA > 2 * eB) tipo = 'Algo sumiu no take 2';
      else if (mC > Math.abs(mL)) tipo = 'Cor diferente';
      else tipo = mL > 0 ? 'Mais claro no take 2' : 'Mais escuro no take 2';
      const e = la.escala;
      regioes.push({
        x: Math.round(x0 * e), y: Math.round(y0 * e), w: Math.round((x1 - x0 + 1) * e), h: Math.round((y1 - y0 + 1) * e),
        area: fracao, deltaE: somaE / n, tipo,
      });
    }
    regioes.forEach((r) => { const s = r.area * r.deltaE; r.gravidade = s > 1.2 ? 'Alta' : s > 0.35 ? 'Média' : 'Baixa'; });
    regioes.sort((p, q) => q.area * q.deltaE - p.area * p.deltaE);

    // 5. Achados globais em linguagem de set.
    const achados = [];
    const px = Math.hypot(dx, dy) * la.escala;
    if (px >= 2) achados.push(`A câmera mudou de posição: o quadro do take 2 está deslocado cerca de ${Math.round(px)} px.`);
    if (Math.abs(g.L) >= 3) achados.push(`A imagem toda está ${g.L > 0 ? 'mais clara' : 'mais escura'} no take 2 (ΔL ${g.L.toFixed(1)}).`);
    if (Math.abs(g.b) >= 3) achados.push(`A luz ou o balanço de branco está ${g.b > 0 ? 'mais quente' : 'mais frio'} no take 2 (Δb ${g.b.toFixed(1)}).`);

    return { deslocamento: { dx: dx * la.escala, dy: dy * la.escala }, global: g, achados, regioes, mapa: { dados: suave, largura: w, altura: h } };
  }

  return { comparar, paraLab, estimarDeslocamento, bordas };
});
