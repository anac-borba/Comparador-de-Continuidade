(() => {
  const $ = (id) => document.getElementById(id);
  const LARGURA_MAX = 1600;
  const COR = { Alta: '#e0614f', Média: '#e9b44c', Baixa: '#7fa6d9' };
  const takes = { A: null, B: null };
  let resultado = null, modo = 'cortina', cortina = 0.5, selecionada = -1;

  function carregarImagem(src) {
    return new Promise((ok, erro) => {
      const im = new Image();
      im.onload = () => {
        const e = Math.min(1, LARGURA_MAX / im.naturalWidth);
        const cv = document.createElement('canvas');
        cv.width = Math.round(im.naturalWidth * e); cv.height = Math.round(im.naturalHeight * e);
        const g = cv.getContext('2d');
        g.drawImage(im, 0, 0, cv.width, cv.height);
        ok({ canvas: cv, dados: g.getImageData(0, 0, cv.width, cv.height), url: src });
      };
      im.onerror = erro;
      im.src = src;
    });
  }

  async function definir(lado, src) {
    try { takes[lado] = await carregarImagem(src); } catch (e) { return; }
    const mini = $('mini' + lado);
    mini.src = src; mini.hidden = false;
    if (takes.A && takes.B) analisar();
  }

  ['A', 'B'].forEach((lado) => {
    $('f' + lado).addEventListener('change', (e) => { const f = e.target.files[0]; if (f) definir(lado, URL.createObjectURL(f)); });
    const z = $('z' + lado);
    z.addEventListener('dragover', (e) => { e.preventDefault(); z.classList.add('sobre'); });
    z.addEventListener('dragleave', () => z.classList.remove('sobre'));
    z.addEventListener('drop', (e) => { e.preventDefault(); z.classList.remove('sobre'); const f = e.dataTransfer.files[0]; if (f && f.type.startsWith('image/')) definir(lado, URL.createObjectURL(f)); });
  });
  $('exemplo').addEventListener('click', async () => { await definir('A', 'exemplos/take1.jpg'); await definir('B', 'exemplos/take2.jpg'); });

  function analisar() {
    let { A, B } = takes;
    // O take 2 é redimensionado para a largura do take 1, se precisar.
    if (B.canvas.width !== A.canvas.width) {
      const cv = document.createElement('canvas');
      cv.width = A.canvas.width; cv.height = Math.round(B.canvas.height * (A.canvas.width / B.canvas.width));
      const g = cv.getContext('2d'); g.drawImage(B.canvas, 0, 0, cv.width, cv.height);
      B = { canvas: cv, dados: g.getImageData(0, 0, cv.width, cv.height) };
    }
    takes.Bn = B;
    resultado = Continuidade.comparar(A.dados, B.dados);
    selecionada = -1;
    $('visor').querySelector('.vazio').hidden = true;
    $('tela').hidden = false;
    desenharLista();
    desenhar();
  }

  function desenharLista() {
    const r = resultado;
    $('achados').innerHTML = r.achados.length
      ? r.achados.map((a) => `<li>${a}</li>`).join('')
      : '<li>Câmera, exposição e balanço de branco iguais nos dois takes.</li>';
    $('regioes').innerHTML = r.regioes.length
      ? r.regioes.map((g, i) => `<li data-i="${i}" class="${i === selecionada ? 'sel' : ''}"><span class="n" style="background:${COR[g.gravidade]}">${i + 1}</span><div>${g.tipo}<small>${(g.area * 100).toFixed(1)}% do quadro · ΔE ${g.deltaE.toFixed(0)}</small></div><span class="tag" style="color:${COR[g.gravidade]}">${g.gravidade}</span></li>`).join('')
      : '<li class="nada" style="display:block;background:none;padding:0;cursor:default">Nenhuma diferença local encontrada.</li>';
    $('regioes').querySelectorAll('li[data-i]').forEach((li) => li.addEventListener('click', () => {
      selecionada = +li.dataset.i === selecionada ? -1 : +li.dataset.i;
      desenharLista(); desenhar();
    }));
  }

  // Desenha o take 2 deslocado para coincidir com o take 1.
  function desenharB(g) {
    const { dx, dy } = resultado.deslocamento;
    g.drawImage(takes.Bn.canvas, -dx, -dy);
  }

  function desenhar() {
    if (!resultado) return;
    const A = takes.A.canvas, cv = $('tela'), g = cv.getContext('2d');
    cv.width = A.width; cv.height = A.height;
    g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    const mostrarRot = (a, b) => { $('rA').style.display = a ? 'block' : 'none'; $('rB').style.display = b ? 'block' : 'none'; };
    $('cortina').style.display = modo === 'cortina' ? 'block' : 'none';

    if (modo === 'a') { g.drawImage(A, 0, 0); mostrarRot(true, false); }
    else if (modo === 'b') { desenharB(g); mostrarRot(false, true); }
    else if (modo === 'cortina') {
      g.drawImage(A, 0, 0);
      const x = Math.round(cv.width * cortina);
      g.save(); g.beginPath(); g.rect(x, 0, cv.width - x, cv.height); g.clip(); desenharB(g); g.restore();
      $('cortina').style.left = cortina * 100 + '%';
      mostrarRot(true, true);
    } else {
      // Mapa: take 1 em cinza escuro e a diferença por cima, do âmbar ao vermelho.
      g.filter = 'grayscale(1) brightness(.45)'; g.drawImage(A, 0, 0); g.filter = 'none';
      const { dados, largura, altura } = resultado.mapa;
      const m = document.createElement('canvas'); m.width = largura; m.height = altura;
      const mg = m.getContext('2d'), id = mg.createImageData(largura, altura);
      for (let k = 0; k < dados.length; k++) {
        const t = Math.min(1, dados[k] / 40);
        id.data[k * 4] = 255; id.data[k * 4 + 1] = Math.round(200 - 140 * t); id.data[k * 4 + 2] = 60; id.data[k * 4 + 3] = t < 0.12 ? 0 : Math.round(230 * t);
      }
      mg.putImageData(id, 0, 0);
      g.imageSmoothingEnabled = true;
      g.drawImage(m, 0, 0, cv.width, cv.height);
      mostrarRot(false, false);
    }

    // Caixas numeradas.
    const esp = Math.max(2, cv.width / 400);
    resultado.regioes.forEach((r, i) => {
      if (selecionada >= 0 && i !== selecionada) return;
      g.strokeStyle = COR[r.gravidade]; g.lineWidth = esp;
      g.strokeRect(r.x, r.y, r.w, r.h);
      const raio = esp * 7;
      g.fillStyle = COR[r.gravidade];
      g.beginPath(); g.arc(r.x + raio * 0.2, r.y + raio * 0.2, raio, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#16130b'; g.font = `600 ${raio * 1.1}px Inter, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(i + 1), r.x + raio * 0.2, r.y + raio * 0.25);
    });
  }

  document.querySelectorAll('[data-modo]').forEach((b) => b.addEventListener('click', () => {
    modo = b.dataset.modo;
    document.querySelectorAll('[data-modo]').forEach((x) => x.classList.toggle('ativo', x === b));
    desenhar();
  }));

  // Arrastar a cortina (ou clicar em qualquer ponto do visor no modo cortina).
  let arrastando = false;
  const mover = (e) => {
    const r = $('visor').getBoundingClientRect();
    cortina = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    desenhar();
  };
  $('visor').addEventListener('pointerdown', (e) => { if (modo !== 'cortina' || !resultado) return; arrastando = true; $('visor').setPointerCapture(e.pointerId); mover(e); });
  $('visor').addEventListener('pointermove', (e) => { if (arrastando) mover(e); });
  $('visor').addEventListener('pointerup', () => { arrastando = false; });
})();
