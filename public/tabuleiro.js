// Controle de combate de Wilderfeast desenhado em SVG.
// Monstro no centro, faixas de 0 a 4 Pernadas abrindo em leque, e uma faixa à parte
// para quem está em outro Terreno (o livro manda "mover o marcador para fora do controle").
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const C = { x: 205, y: 335 };
  const R0 = 118; // raio do círculo do Monstro (0 Pernada)
  const RI = 72; // disco interno com o nome do Monstro
  const B = [R0, 268, 418, 568, 718]; // limites das faixas 1..4
  const A = (27 * Math.PI) / 180; // meia-abertura do leque
  const FAIXA_Y = 742; // centro da faixa "outro Terreno"
  const TOKEN_R = 21;

  const svg = document.getElementById('tabuleiro');
  let opcoes = { onSoltar: () => {}, podeArrastar: () => false };
  let arrasto = null;

  function el(tag, attrs = {}, pai) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    if (pai) pai.appendChild(e);
    return e;
  }
  const polar = (r, ang) => ({ x: C.x + r * Math.cos(ang), y: C.y + r * Math.sin(ang) });

  function arco(r, a0, a1) {
    const p0 = polar(r, a0);
    const p1 = polar(r, a1);
    return `M${p0.x},${p0.y} A${r},${r} 0 0 1 ${p1.x},${p1.y}`;
  }
  function setor(r0, r1) {
    const a = polar(r0, -A), b = polar(r1, -A), c = polar(r1, A), d = polar(r0, A);
    return `M${a.x},${a.y} L${b.x},${b.y} A${r1},${r1} 0 0 1 ${c.x},${c.y} L${d.x},${d.y} A${r0},${r0} 0 0 0 ${a.x},${a.y} Z`;
  }
  const rMeio = (d) => (d === 0 ? (RI + R0) / 2 : (B[d - 1] + B[d]) / 2);

  function desenharFundo(g, combate, estado) {
    // Leque
    for (let k = 1; k <= 4; k++) {
      el('path', { d: setor(B[k - 1], B[k]), class: `faixa faixa-${k}`, 'data-d': k }, g);
    }
    for (let k = 1; k <= 4; k++) {
      el('path', { d: arco(B[k] - 7, -A + 0.01, A - 0.01), class: 'arco-duplo' }, g);
      el('path', { d: arco(B[k], -A, A), class: 'arco' }, g);
    }
    const e1 = polar(B[4], -A), e0 = polar(R0, -A), f1 = polar(B[4], A), f0 = polar(R0, A);
    el('line', { x1: e0.x, y1: e0.y, x2: e1.x, y2: e1.y, class: 'arco' }, g);
    el('line', { x1: f0.x, y1: f0.y, x2: f1.x, y2: f1.y, class: 'arco' }, g);
    // Números das faixas: marca d'água no meio + selo na borda inferior do leque
    for (let k = 1; k <= 4; k++) {
      const p = polar(rMeio(k), 0);
      const w = el('text', { x: p.x, y: p.y + 30, class: 'num-marca' }, g);
      w.textContent = k;
      const q = polar(rMeio(k), A + 0.075);
      el('circle', { cx: q.x, cy: q.y, r: 17, class: 'num-bg' }, g);
      const t = el('text', { x: q.x, y: q.y + 7, class: 'num' }, g);
      t.textContent = k;
    }
    // Círculo do Monstro (0 Pernada)
    el('circle', { cx: C.x, cy: C.y, r: R0, class: 'zero-anel', 'data-d': 0 }, g);
    el('path', { d: `M${C.x},${C.y - R0} A${R0},${R0} 0 0 0 ${C.x},${C.y + R0} Z`, class: 'zero-metade' }, g);
    el('circle', { cx: C.x, cy: C.y, r: RI, class: 'monstro-disco' }, g);
    const banq = !combate && estado.banquete;
    const nome = combate ? `${combate.monstro.morto ? '☠ ' : ''}${combate.monstro.nome}` : banq ? banq.monstro.nome : '0';
    const comNome = combate || banq;
    const linhas = quebrar(nome, comNome ? 11 : 3);
    linhas.slice(0, 3).forEach((ln, i) => {
      const t = el('text', {
        x: C.x,
        y: C.y + (i - (Math.min(3, linhas.length) - 1) / 2) * 19 + (comNome ? 6 : 26),
        class: comNome ? 'monstro-nome' : 'zero-num',
      }, g);
      t.textContent = ln;
    });
    if (combate) {
      const t = el('text', { x: C.x, y: C.y + RI + 30, class: 'monstro-terreno' }, g);
      t.textContent = `⛰ ${combate.monstro.terreno}`;
    }
    // Faixa de outros Terrenos
    const x0 = C.x - 10, x1 = C.x + B[4];
    el('rect', { x: x0, y: FAIXA_Y - 38, width: x1 - x0, height: 76, rx: 14, class: 'faixa-terreno' }, g);
    const lt = el('text', { x: x0 + 14, y: FAIXA_Y - 44, class: 'faixa-terreno-rotulo' }, g);
    lt.textContent = 'EM OUTRO TERRENO (mínimo de 2 Pernadas do Monstro)';
    for (let k = 0; k <= 4; k++) {
      const x = C.x + B[k];
      if (k < 4) el('line', { x1: x, y1: FAIXA_Y - 34, x2: x, y2: FAIXA_Y + 34, class: 'faixa-terreno-div' }, g);
      const xl = k === 0 ? x0 : C.x + B[k - 1];
      const t = el('text', { x: xl + 9, y: FAIXA_Y - 20, class: 'faixa-terreno-num' }, g);
      t.textContent = k;
    }
  }

  function quebrar(txt, max) {
    const palavras = String(txt).split(/\s+/);
    const out = [];
    let cur = '';
    for (const p of palavras) {
      if ((cur + ' ' + p).trim().length > max && cur) {
        out.push(cur);
        cur = p;
      } else cur = (cur + ' ' + p).trim();
    }
    if (cur) out.push(cur);
    return out;
  }

  // Calcula a posição de cada token.
  function posicoes(combate) {
    const pos = {};
    const terrenoM = combate.monstro.terreno;
    const grupos = {};
    for (const [id, t] of Object.entries(combate.tokens)) {
      const fora = t.terreno !== terrenoM;
      const chave = (fora ? 'f' : 'd') + t.distancia;
      (grupos[chave] = grupos[chave] || []).push(id);
    }
    for (const [chave, ids] of Object.entries(grupos)) {
      ids.sort();
      const d = Number(chave.slice(1));
      if (chave[0] === 'f') {
        const xm = d === 0 ? C.x + (B[0] - 10) / 2 - 5 : C.x + rMeio(d);
        const passo = 48;
        ids.forEach((id, i) => {
          pos[id] = { x: xm + (i - (ids.length - 1) / 2) * passo, y: FAIXA_Y };
        });
      } else {
        const r = rMeio(d);
        const passo = (d === 0 ? TOKEN_R * 2 + 8 : TOKEN_R * 2 + 34) / r; // espaço para o nome embaixo
        const lim = d === 0 ? Math.PI * 0.75 : A - 0.08;
        // slots alternados evitando o número da faixa no eixo central
        const slots = [0];
        for (let s = 1; s * passo <= lim; s++) slots.push(-s * passo, s * passo);
        ids.forEach((id, i) => {
          if (i < slots.length) pos[id] = polar(r, slots[i]);
          else {
            // excedente: segunda fileira
            const j = i - slots.length;
            pos[id] = polar(r + (j % 2 ? 30 : -30), (Math.floor(j / 2) + 0.5) * passo * (j % 2 ? 1 : -1));
          }
        });
      }
    }
    return pos;
  }

  function iniciais(nome) {
    const p = String(nome).trim().split(/\s+/);
    return ((p[0]?.[0] || '') + (p[1]?.[0] || p[0]?.[1] || '')).toUpperCase();
  }

  function render(estado) {
    svg.innerHTML = '';
    const combate = estado.combate;
    const fundo = el('g', {}, svg);
    desenharFundo(fundo, combate, estado);
    if (!combate) {
      const t = el('text', { x: 560, y: FAIXA_Y + 6, class: 'aviso-vazio' }, svg);
      t.textContent = estado.banquete ? `🍖 O Banquete de ${estado.banquete.monstro.nome} está servido` : 'Nenhuma Caçada em andamento';
      return;
    }
    const pos = posicoes(combate);
    // Linhas de Agrupar
    const gLinhas = el('g', {}, svg);
    const porGrupo = {};
    for (const [id, t] of Object.entries(combate.tokens)) if (t.grupo) (porGrupo[t.grupo] = porGrupo[t.grupo] || []).push(id);
    for (const ids of Object.values(porGrupo)) {
      for (let i = 1; i < ids.length; i++) {
        const a = pos[ids[0]], b = pos[ids[i]];
        if (a && b) el('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'linha-grupo' }, gLinhas);
      }
    }
    const gTokens = el('g', {}, svg);
    for (const [id, t] of Object.entries(combate.tokens)) {
      const f = estado.ferais[id];
      if (!f || !pos[id]) continue;
      desenharToken(gTokens, id, f, t, pos[id], estado);
    }
  }

  function desenharToken(pai, id, f, t, p, estado) {
    const combate = estado.combate;
    const meu = f.donoId && f.donoId === estado.voce.jogadorId;
    const arrastavel = opcoes.podeArrastar(id);
    const cond = f.condicoes || {};
    const g = el('g', {
      class: `token${meu ? ' meu' : ''}${arrastavel ? ' arrastavel' : ''}${cond.Escondido ? ' escondido' : ''}${f.morto ? ' morto' : cond.Ferido >= 3 && !f.forcandoBarra ? ' caido' : ''}`,
      transform: `translate(${p.x},${p.y})`,
      'data-id': id,
    }, pai);
    const titulo = el('title', {}, g);
    titulo.textContent = `${f.nome} — ${t.distancia} Pernada(s), ${t.terreno}`;
    if (combate.alvo === id) el('circle', { r: TOKEN_R + 9, class: 'alvo' }, g);
    if (f.guarda) el('circle', { r: TOKEN_R + 4, class: 'guarda' }, g);
    el('circle', { r: TOKEN_R, fill: f.cor, class: 'token-corpo' }, g);
    const ini = el('text', { y: 7, class: 'token-ini' }, g);
    ini.textContent = iniciais(f.nome);
    const nome = el('text', { y: TOKEN_R + 17, class: 'token-nome' }, g);
    nome.textContent = f.nome;
    if (t.terreno !== combate.monstro.terreno) {
      const tt = el('text', { y: -TOKEN_R - 8, class: 'token-terreno' }, g);
      tt.textContent = t.terreno;
    }
    if (cond.Ferido) {
      el('circle', { cx: TOKEN_R - 3, cy: -TOKEN_R + 3, r: 9, class: 'badge-ferido' }, g);
      const b = el('text', { x: TOKEN_R - 3, y: -TOKEN_R + 7.5, class: 'badge-txt' }, g);
      b.textContent = cond.Ferido;
    }
    const icones = [];
    if (cond.Exposto) icones.push('!');
    if (cond.Preso) icones.push('⛓');
    if (cond.Amedrontado) icones.push('😨');
    if (cond.Envenenado) icones.push('🤢');
    if (f.morto) icones.push('☠');
    if (t.recuando) icones.push('↩');
    if (f.ataquePendente) icones.push('⚔');
    if (icones.length) {
      const b = el('text', { x: -TOKEN_R - 2, y: -TOKEN_R + 6, class: 'badge-icones' }, g);
      b.textContent = icones.join('');
    }
    if (combate.fase === 'rodada') {
      const acoes = el('text', { y: TOKEN_R + 31, class: 'token-acoes' }, g);
      acoes.textContent = f.acoes > 0 ? '◆'.repeat(Math.min(f.acoes, 6)) : '·';
    }
    if (arrastavel) g.addEventListener('pointerdown', (ev) => iniciarArrasto(ev, g, id, p));
  }

  // ---- arrastar e soltar

  function pontoSVG(ev) {
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX;
    pt.y = ev.clientY;
    return pt.matrixTransform(svg.getScreenCTM().inverse());
  }

  function distanciaNoPonto(p) {
    if (p.y > FAIXA_Y - 45) {
      const dx = p.x - C.x;
      if (dx < B[0]) return { d: 0, faixa: true };
      for (let k = 1; k <= 4; k++) if (dx < B[k]) return { d: k, faixa: true };
      return { d: 4, faixa: true };
    }
    const r = Math.hypot(p.x - C.x, p.y - C.y);
    if (r < R0) return { d: 0 };
    for (let k = 1; k <= 4; k++) if (r < B[k]) return { d: k };
    return { d: 4 };
  }

  function iniciarArrasto(ev, g, id, origem) {
    ev.preventDefault();
    g.setPointerCapture(ev.pointerId);
    const p0 = pontoSVG(ev);
    arrasto = { id, g, dx: p0.x - origem.x, dy: p0.y - origem.y, moveu: false };
    g.classList.add('arrastando');
    svg.querySelectorAll('.faixa, .zero-anel').forEach((x) => x.classList.add('alvo-soltar'));
    g.addEventListener('pointermove', mover);
    g.addEventListener('pointerup', soltar, { once: true });
  }
  function mover(ev) {
    if (!arrasto) return;
    const p = pontoSVG(ev);
    arrasto.moveu = true;
    arrasto.g.setAttribute('transform', `translate(${p.x - arrasto.dx},${p.y - arrasto.dy})`);
    const { d } = distanciaNoPonto(p);
    svg.querySelectorAll('[data-d]').forEach((x) => x.classList.toggle('destaque', Number(x.dataset.d) === d));
  }
  function soltar(ev) {
    const a = arrasto;
    arrasto = null;
    if (!a) return;
    a.g.removeEventListener('pointermove', mover);
    svg.querySelectorAll('.alvo-soltar, .destaque').forEach((x) => x.classList.remove('alvo-soltar', 'destaque'));
    if (!a.moveu) return opcoes.onClicar && opcoes.onClicar(a.id);
    const { d } = distanciaNoPonto(pontoSVG(ev));
    opcoes.onSoltar(a.id, d);
  }

  window.Tabuleiro = {
    render,
    configurar(o) {
      opcoes = { ...opcoes, ...o };
    },
  };
})();
