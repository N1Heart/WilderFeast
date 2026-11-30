// Módulo A TRILHA no cliente: Temporizadores (N-Tiques), Desafios (VA), Áreas, Rastros e rodada de viagem.
// Fora do combate, a área do tabuleiro vira a "vista da Trilha" com os relógios e Desafios grandes.
(function () {
  const { esc, M } = WF;
  const E = () => WF.estado;
  const TR = () => WF.estado.trilha;
  const ESTILOS = WF.ESTILOS;
  const EST = (e) => e.toUpperCase();

  const ETAPAS = [
    ['trilhar', 'Trilhar'],
    ['colher', 'Colher suprimentos'],
    ['viajar', 'Seguir viagem'],
    ['evento', 'Evento'],
  ];

  const areaAtual = () => TR()?.areas.find((a) => a.id === TR().areaAtual) || null;
  const nomeArea = (id) => TR()?.areas.find((a) => a.id === id)?.nome || '?';

  // ---------------------------------------------------------------- relógio (N-Tiques) em SVG

  function relogioSVG(t, tam = 96, clicavel = false) {
    const r = tam / 2 - 4;
    const c = tam / 2;
    const n = t.segmentos;
    const fatias = [];
    for (let i = 0; i < n; i++) {
      const a0 = ((i / n) * 360 - 90) * (Math.PI / 180);
      const a1 = (((i + 1) / n) * 360 - 90) * (Math.PI / 180);
      const x0 = c + r * Math.cos(a0), y0 = c + r * Math.sin(a0);
      const x1 = c + r * Math.cos(a1), y1 = c + r * Math.sin(a1);
      const grande = 360 / n > 180 ? 1 : 0;
      fatias.push(`<path d="M${c},${c} L${x0},${y0} A${r},${r} 0 ${grande} 1 ${x1},${y1} Z" class="${i < t.marcados ? 'cheio' : 'vazio'}"/>`);
    }
    const completo = t.marcados >= t.segmentos;
    return `<svg class="relogio ${completo ? 'completo' : ''} ${clicavel ? 'clicavel' : ''}" viewBox="0 0 ${tam} ${tam}" width="${tam}" height="${tam}"
      ${clicavel ? M({ tipo: 'tempo.marcar', id: t.id, delta: 1 }) : ''}>${fatias.join('')}<circle cx="${c}" cy="${c}" r="${r}" class="borda"/></svg>`;
  }

  // ---------------------------------------------------------------- blocos de Desafio

  function barraDesafio(d) {
    const pct = Math.min(100, (100 * d.total) / d.va);
    return `<div class="barra desafio ${d.status}"><div style="width:${pct}%"></div><span>${d.total} / VA ${d.va}</span></div>`;
  }

  function cartaoDesafio(d, { grande = false } = {}) {
    const t = d.temporizadorId && E().temporizadores.find((x) => x.id === d.temporizadorId);
    const status = { aberto: '', superado: '<span class="selo ok">superado</span>', falhou: '<span class="selo ruim">fracassou</span>' }[d.status];
    return `
      <div class="cartao-desafio ${grande ? 'grande' : ''}">
        <div class="cd-topo"><b>${esc(d.nome)}</b> ${status}${t ? `<span class="mudo">⏰ ${esc(t.nome)} ${t.marcados}/${t.segmentos}</span>` : ''}</div>
        ${barraDesafio(d)}
        ${d.testes.length ? `<div class="contribuicoes">${d.testes.map((x) => `
          <span class="contrib ${x.passou ? '' : 'falha'}" style="--cor:${esc(E().ferais[x.feralId]?.cor || '#999')}"
            title="${esc(WF.nomeFeral(x.feralId))} — ${esc(x.habilidade)} ${EST(x.estilo)}">${esc(WF.nomeFeral(x.feralId).slice(0, 10))} ${x.passou ? '+' + x.A : '✗'}</span>`).join('')}</div>` : ''}
      </div>`;
  }

  // Formulário de Teste dentro de um Desafio (dados na mesa: informe passou/falhou e o [A]).
  function formTeste(d, p, { habilidadeFixa = '', aprendidos = null } = {}) {
    const meus = WF.meusFerais().filter((f) => !f.morto);
    if (!meus.length || d.status !== 'aberto') return '';
    const base = { tipo: 'desafio.teste', id: d.id, feralId: `$#${p}-f`, estilo: `$#${p}-e`, habilidade: habilidadeFixa || `$#${p}-h`, A: `$#${p}-a` };
    return `
      <div class="form-teste">
        <div class="linha">
          ${meus.length > 1 || WF.guia() ? `<select id="${p}-f">${meus.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select>` : `<input type="hidden" id="${p}-f" value="${meus[0].id}" />`}
          <select id="${p}-e">${ESTILOS.map((e) => `<option value="${e}">${EST(e)}${aprendidos ? (aprendidos.includes(e) ? ' ✓' : ' (não aprendido)') : ''}</option>`).join('')}</select>
          ${habilidadeFixa ? `<span class="tag">${esc(habilidadeFixa)}</span>` : `<input id="${p}-h" placeholder="HABILIDADE" class="curto" />`}
        </div>
        <div class="linha">
          <label class="inline">[A] <input id="${p}-a" type="number" min="0" placeholder="0" /></label>
          <button class="primario" ${M({ ...base, passou: true })}>Passou</button>
          <button ${M({ ...base, passou: false })}>Falhou</button>
        </div>
      </div>`;
  }

  // ---------------------------------------------------------------- vista da Trilha (lado esquerdo)

  function vista() {
    const e = E();
    const t = TR();
    const a = areaAtual();
    const r = t.rodada;
    const relogios = e.temporizadores;
    const desafios = e.desafios.filter((d) => d.status === 'aberto' || d.id === r?.desafioId);
    const encerrados = e.desafios.filter((d) => d.status !== 'aberto' && d.id !== r?.desafioId).slice(-3);
    return `
      <div class="vt-cabecalho">
        <div>
          <div class="vt-regiao">${esc(t.regiao || 'Região sem nome')}</div>
          <div class="vt-area">${a ? `📍 ${esc(a.nome)}` : 'A matilha ainda não está em nenhuma Área'}</div>
          ${a ? `<div class="vt-aprendido">
              Forragear: ${a.forragear.map(EST).join(', ') || '—'} · Viajar: ${a.viajar.map(EST).join(', ') || '—'}
              ${a.rastros ? ` · <b>Rastros ${a.rastros.tempo === 'Fresco' ? 'Frescos' : 'Antigos'} → ${esc(nomeArea(a.rastros.direcao))}</b>` : ''}
            </div>` : ''}
        </div>
        ${e.banquete ? `<div class="vt-banquete">🍖 Banquete: ${esc(e.banquete.monstro.nome)}</div>` : ''}
      </div>

      ${r ? `
        <div class="vt-rodada">
          <span class="mudo">Rodada de viagem ${r.n}</span>
          <div class="etapas">${ETAPAS.map(([k, n]) => `<span class="etapa ${k === r.etapa ? 'atual' : ''}">${n}</span>`).join('<i>›</i>')}</div>
          ${r.evento ? `<div class="evento ${r.evento.tipo}"><b>${r.evento.tipo === 'pacifico' ? 'Evento Pacífico' : 'Evento Perigoso'} · ${esc(r.evento.nome)}</b><p>${esc(r.evento.dica)}</p></div>` : ''}
        </div>` : ''}

      ${relogios.length ? `
        <div class="vt-relogios">
          ${relogios.map((x) => `
            <div class="vt-relogio">
              ${relogioSVG(x, 110, WF.guia())}
              <b>${esc(x.nome)}</b>
              <span class="mudo">${x.marcados}/${x.segmentos}${x.ciclos ? ` · ${x.ciclos}× completo` : ''}${x.secreto ? ' · secreto' : ''}${x.viagem ? ' · viagem' : ''}</span>
            </div>`).join('')}
        </div>` : ''}

      ${desafios.length || encerrados.length ? `
        <div class="vt-desafios">
          ${desafios.map((d) => cartaoDesafio(d, { grande: true })).join('')}
          ${encerrados.map((d) => cartaoDesafio(d)).join('')}
        </div>` : ''}

      ${t.areas.length ? `
        <div class="vt-mapa">
          ${t.areas.map((x) => `
            <div class="bolha ${x.id === t.areaAtual ? 'atual' : ''} tam-${x.tamanho}">
              <b>${esc(x.nome)}</b>
              ${x.rastros ? `<span class="rastro ${x.rastros.tempo}">${x.rastros.tempo === 'Fresco' ? '🐾' : '·🐾'} → ${esc(nomeArea(x.rastros.direcao))}${WF.guia() && !x.rastros.descoberto ? ' (oculto)' : ''}</span>` : ''}
              ${WF.guia() && t.monstro?.areaId === x.id ? `<span class="monstro-aqui">👹 ${esc(t.monstro.nome)}</span>` : ''}
              ${x.rotas ? `<span class="mudo">↔ ${esc(x.rotas)}</span>` : ''}
            </div>`).join('')}
        </div>` : ''}

      ${!relogios.length && !desafios.length && !t.areas.length && !r ? '<p class="vt-vazio">Use a aba Trilha para criar Temporizadores, Desafios e as Áreas da Região.</p>' : ''}`;
  }

  function relogiosMini() {
    const rel = E().temporizadores;
    const des = E().desafios.filter((d) => d.status === 'aberto');
    if (!rel.length && !des.length) return '';
    return `${rel.map((x) => `<div class="mini-relogio" title="${esc(x.nome)} ${x.marcados}/${x.segmentos}">${relogioSVG(x, 44, WF.guia())}<span>${esc(x.nome)}</span></div>`).join('')}
      ${des.map((d) => `<div class="mini-desafio"><span>${esc(d.nome)}</span>${barraDesafio(d)}</div>`).join('')}`;
  }

  function aoRender(e) {
    const emCombate = !!e.combate;
    const v = WF.$('#vista-trilha');
    WF.$('#tabuleiro').style.display = emCombate ? '' : 'none';
    v.style.display = emCombate ? 'none' : '';
    if (!emCombate) {
      v.innerHTML = vista();
      const r = e.trilha.rodada;
      WF.$('#dica-tabuleiro').textContent = r
        ? { trilhar: 'Trilhar: procurem uma Comunidade (ou estudem o território) para aprender ESTILOS e achar Rastros.', colher: 'Colher suprimentos: Forragear com ESTILOS aprendidos e/ou Acampar.', viajar: 'Seguir viagem: cada feral faz um ATRAVESSAR. A Guia confere o resultado.', evento: 'Resolvam o Evento na fase livre. Depois a Guia conclui a rodada.' }[r.etapa]
        : e.banquete ? `O Banquete de ${e.banquete.monstro.nome} está sendo preparado.` : 'Fase livre. A Guia começa uma rodada de viagem na aba Trilha.';
    }
    WF.$('#relogios-mini').innerHTML = emCombate ? relogiosMini() : '';
  }

  // ---------------------------------------------------------------- painel do jogador

  function painelTrilhaJogador() {
    const t = TR();
    const a = areaAtual();
    const r = t.rodada;
    const e = E();
    const desafiosAbertos = e.desafios.filter((d) => d.status === 'aberto' && d.id !== r?.desafioId);
    const meus = WF.meusFerais().filter((f) => !f.morto);
    let etapa = '';
    if (r && a) {
      if (r.etapa === 'trilhar') etapa = '<p>Procurem uma Comunidade em cena. A Guia registra o que vocês aprenderem: ESTILOS para Forragear/Viajar e Rastros.</p>';
      if (r.etapa === 'colher') {
        const ings = a.ingredientes.map((i, idx) => (i ? `<option value="${idx}">${esc(i.nome)} (${EST(i.estilo)})</option>` : '')).join('');
        const pendentes = meus.filter((f) => !r.forrageou[f.id]);
        etapa = `
          <h3>Forragear <span class="mudo">(PROCURAR)</span></h3>
          ${!a.forragear.length ? '<p class="mudo">A matilha ainda não sabe o que é seguro comer aqui — pulem esta etapa ou trilhem primeiro.</p>' : pendentes.length ? `
          <div class="form-teste">
            <div class="linha">
              ${pendentes.length > 1 ? `<select id="fo-f">${pendentes.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select>` : `<input type="hidden" id="fo-f" value="${pendentes[0].id}" />`}
              <select id="fo-e">${a.forragear.map((x) => `<option value="${x}">${EST(x)}</option>`).join('')}</select>
              <select id="fo-i"><option value="">Outro ingrediente…</option>${ings}</select>
            </div>
            <div class="linha">
              <input id="fo-n" placeholder="Nome (se outro)" class="curto" />
              <label class="inline">[A] <input id="fo-a" type="number" min="0" placeholder="0" /></label>
              <button class="primario" ${M({ tipo: 'viagem.forragear', feralId: '$#fo-f', estilo: '$#fo-e', ingrediente: '$#fo-i', nomeLivre: '$#fo-n', A: '$#fo-a', passou: true })}>Passou</button>
              <button ${M({ tipo: 'viagem.forragear', feralId: '$#fo-f', estilo: '$#fo-e', passou: false })}>Falhou</button>
            </div>
            <p class="mudo">Passou: [A] porções vão para a despensa.</p>
          </div>` : '<p class="mudo">Seus ferais já Forragearam nesta rodada.</p>'}
          <h3>Acampar</h3>
          ${r.acampou ? '<p class="mudo">A matilha já acampou. Cozinhem na aba Cozinha.</p>' : `<button ${M({ tipo: 'viagem.acampar' })}>⛺ Acampar</button>
          <p class="mudo">Remove Condições (menos Dissonante e Ferido), UTENSÍLIOS recuperam ${e.harmonia} de Durabilidade, e a matilha cozinha.</p>`}`;
      }
      if (r.etapa === 'viajar') {
        const d = e.desafios.find((x) => x.id === r.desafioId);
        const jaFoi = (id) => d?.testes.some((x) => x.feralId === id);
        etapa = d
          ? `${cartaoDesafio(d)}
             ${meus.some((f) => !jaFoi(f.id)) ? formTeste(d, 'tv', { habilidadeFixa: 'ATRAVESSAR', aprendidos: a.viajar }) : '<p class="mudo">Seu ATRAVESSAR já foi.</p>'}
             <p class="mudo">Viajar com um ESTILO não aprendido aqui é permitido, mas se o Desafio falhar você sofre Dano igual ao VA restante.</p>`
          : '';
      }
      if (r.etapa === 'evento' && r.evento) etapa = `<div class="evento ${r.evento.tipo}"><b>${esc(r.evento.nome)}</b><p>${esc(r.evento.dica)}</p></div>`;
    }
    return `
      <h3>${esc(t.regiao || 'A Trilha')}</h3>
      ${a ? `
        <div class="cartao-leve">
          <b>📍 ${esc(a.nome)}</b> ${a.tamanho !== 'normal' ? `<span class="tag">${a.tamanho}</span>` : ''}
          <div class="mudo">Forragear: ${a.forragear.map(EST).join(', ') || '—'} · Viajar: ${a.viajar.map(EST).join(', ') || '—'}</div>
          ${a.rastros ? `<div><b>Rastros ${a.rastros.tempo === 'Fresco' ? 'Frescos' : 'Antigos'}</b> → ${esc(nomeArea(a.rastros.direcao))}</div>` : ''}
          ${a.ingredientes.some(Boolean) ? `<div class="mudo">Ingredientes conhecidos: ${a.ingredientes.filter(Boolean).map((i) => `${esc(i.nome)} (${EST(i.estilo)})`).join(', ')}</div>` : ''}
          ${a.rotas ? `<div class="mudo">Rotas: ${esc(a.rotas)}</div>` : ''}
        </div>` : '<p class="mudo">A Guia ainda não colocou a matilha em uma Área.</p>'}
      ${r ? `<h3>Rodada de viagem ${r.n} · ${ETAPAS.find(([k]) => k === r.etapa)[1]}</h3>${etapa}` : ''}
      ${desafiosAbertos.length ? `<h3>Desafios</h3>${desafiosAbertos.map((d) => cartaoDesafio(d) + formTeste(d, `td-${d.id}`)).join('')}` : ''}`;
  }

  // ---------------------------------------------------------------- painel da Guia

  function blocoRodadaGuia() {
    const t = TR();
    const r = t.rodada;
    const a = areaAtual();
    const e = E();
    const areasOpt = (sel) => t.areas.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
    if (!r) {
      return `
        <div class="controle-rodada trilha">
          <div><b>Rodada de viagem</b> <span class="mudo">${t.rodadasFeitas} feita(s)</span></div>
          <button class="primario" ${M({ tipo: 'viagem.iniciar' })} ${!a ? 'disabled' : ''}>Começar rodada ▸</button>
        </div>
        ${t.areas.length ? `<div class="linha"><span class="mini">Matilha em</span><select ${M({ tipo: 'trilha.irPara', areaId: '$v' })}><option value="">—</option>${areasOpt(t.areaAtual)}</select></div>` : '<p class="mudo">Crie as Áreas da Região abaixo.</p>'}`;
    }
    const d = e.desafios.find((x) => x.id === r.desafioId);
    let corpo = '';
    if (r.etapa === 'trilhar' && a) {
      corpo = `
        <p class="mudo">O que a matilha aprendeu em cena com a Comunidade?</p>
        ${blocoAprendizado(a)}
        ${a.rastros && !a.rastros.descoberto ? `<button ${M({ tipo: 'trilha.rastros', areaId: a.id, tempo: a.rastros.tempo, direcao: a.rastros.direcao, descoberto: true })}>🐾 A matilha descobriu os Rastros ${a.rastros.tempo === 'Fresco' ? 'Frescos' : 'Antigos'}</button>` : ''}`;
    }
    if (r.etapa === 'colher') {
      const quem = Object.keys(r.forrageou).map(WF.nomeFeral).join(', ');
      corpo = `
        <p class="mudo">Forragearam: ${esc(quem) || 'ninguém ainda'} · ${r.acampou ? 'acamparam ✓' : 'não acamparam'}</p>
        ${r.acampou ? '' : `<button ${M({ tipo: 'viagem.acampar' })}>⛺ Acampar</button>`}
        <p class="mudo">Colher suprimentos avança os Temporizadores de viagem em 1 tique extra.</p>`;
    }
    if (r.etapa === 'viajar' && d) {
      const faltam = Object.values(e.ferais).filter((f) => !f.morto && !d.testes.some((x) => x.feralId === f.id));
      corpo = `
        ${cartaoDesafio(d)}
        <p class="mudo">${faltam.length ? `Faltam: ${faltam.map((f) => esc(f.nome)).join(', ')}` : 'Todos atravessaram.'}</p>
        ${formTeste(d, 'tvg', { habilidadeFixa: 'ATRAVESSAR', aprendidos: a?.viajar })}
        <div class="linha">
          <label class="inline">1d6 do Evento <input id="ev-d6" type="number" min="1" max="6" placeholder="auto" /></label>
          <button class="primario" ${M({ tipo: 'viagem.resultado', rolagem: '$#ev-d6' })}>Conferir resultado</button>
        </div>`;
    }
    if (r.etapa === 'evento') {
      const ev = r.evento;
      const atalhos = ev
        ? {
            'Olhem a Vista': `<button ${M({ tipo: 'viagem.vigorTodos', valor: 1 })}>Todos +1 Vigor</button>`,
            'Caminhar e Conversar': `<span class="mudo">Use “Curar 1” na ficha dos dois ferais da conversa.</span>`,
            'Clima Severo': `<button ${M({ tipo: 'desafio.criar', nome: 'Esperar o clima', va: 10 })}>Desafio VA 10 (esperar)</button><button ${M({ tipo: 'desafio.criar', nome: 'Seguir no temporal', va: 30 })}>VA 30 (seguir)</button>`,
            'Terreno Difícil': `<button ${M({ tipo: 'viagem.reabrir' })}>Reabrir o Desafio de viagem</button>`,
            'Monstro Ferido': `<button ${M({ tipo: 'harmonia.set', valor: e.harmonia - 1 })}>Abandonaram (Harmonia −1)</button>`,
            'Encontro Hostil': `<button ${M({ tipo: 'desafio.criar', nome: 'Encontro Hostil', va: 10 })}>Desafio VA 10</button>`,
          }[ev.nome] || ''
        : '';
      corpo = `
        ${ev ? `<div class="evento ${ev.tipo}"><b>${ev.tipo === 'pacifico' ? 'Pacífico' : 'Perigoso'} (1d6 = ${ev.rolagem}) · ${esc(ev.nome)}</b><p>${esc(ev.dica)}</p><div class="linha">${atalhos}</div></div>` : ''}
        <div class="linha">
          <select id="ev-tipo"><option value="pacifico">Pacífico</option><option value="perigoso" ${ev?.tipo === 'perigoso' ? 'selected' : ''}>Perigoso</option></select>
          <input id="ev-n" type="number" min="1" max="6" placeholder="1d6" />
          <button ${M({ tipo: 'viagem.evento', natureza: '$#ev-tipo', rolagem: '$#ev-n' })}>Trocar Evento</button>
        </div>
        <div class="linha">
          <span class="mini">Seguir para</span>
          <select id="prox-area"><option value="">(ficar em ${esc(a?.nome || '—')})</option>${t.areas.filter((x) => x.id !== t.areaAtual).map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join('')}</select>
          <button class="primario" ${M({ tipo: 'viagem.concluir', proximaId: '$#prox-area' })}>Concluir rodada</button>
        </div>`;
    }
    return `
      <div class="controle-rodada trilha">
        <div><b>Rodada de viagem ${r.n}</b> <span class="mudo">${esc(a?.nome || '')}</span></div>
        <button class="mini-btn" ${M({ tipo: 'viagem.cancelar' })} title="Cancelar rodada">×</button>
      </div>
      <div class="etapas botoes">
        ${ETAPAS.map(([k, n]) => `<button class="${k === r.etapa ? 'atual' : ''}" ${M({ tipo: 'viagem.etapa', etapa: k })} ${k === 'evento' && !r.evento ? 'disabled' : ''}>${n}</button>`).join('')}
      </div>
      ${corpo}`;
  }

  function blocoAprendizado(a) {
    const linha = (tipo, nome) => `
      <div class="linha aprender"><span class="mini">${nome}</span>
        ${ESTILOS.map((e) => `<label class="check"><input type="checkbox" ${a[tipo].includes(e) ? 'checked' : ''} ${M({ tipo: 'trilha.aprender', areaId: a.id, lista: tipo, estilo: e, valor: '$v' })} data-aprender="${tipo}"/> ${EST(e)}</label>`).join('')}
      </div>`;
    return linha('forragear', 'Forragear') + linha('viajar', 'Viajar');
  }

  function blocoAreasGuia() {
    const t = TR();
    const opts = (sel, vazio = '—') => `<option value="">${vazio}</option>` + t.areas.map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.nome)}</option>`).join('');
    return `
      <details data-chave="trilha-areas" class="secao">
        <summary>Região, Áreas e Rastros</summary>
        <label>Região</label>
        <input id="tr-regiao" value="${esc(t.regiao)}" ${M({ tipo: 'trilha.regiao', nome: '$v' })} placeholder="Ex.: Costa Sen" />
        <label>Monstro (só você vê)</label>
        <div class="linha">
          <input id="tr-mnome" placeholder="Nome" value="${esc(t.monstro?.nome || '')}" class="curto" />
          <select id="tr-marea">${opts(t.monstro?.areaId, 'fora do mapa')}</select>
          <button ${M({ tipo: 'trilha.monstro', nome: '$#tr-mnome', areaId: '$#tr-marea' })}>Definir</button>
        </div>
        ${t.monstro?.areaId ? `<div class="linha">
          <span class="mini">Mover Monstro para</span><select id="tr-mpara">${opts(null)}</select>
          <button ${M({ tipo: 'trilha.moverMonstro', paraId: '$#tr-mpara' })} title="Antigos somem, Frescos envelhecem, novos Frescos na Área que ele deixa">Mover</button>
        </div>` : ''}
        <label>Áreas</label>
        ${t.areas.map((a) => `
          <details data-chave="area-${a.id}" class="area-guia ${a.id === t.areaAtual ? 'atual' : ''}">
            <summary>${a.id === t.areaAtual ? '📍 ' : ''}${esc(a.nome)} ${a.rastros ? `<span class="mudo">🐾 ${a.rastros.tempo}${a.rastros.descoberto ? '' : ' (oculto)'}</span>` : ''}</summary>
            <div class="linha">
              <input id="ar-n-${a.id}" value="${esc(a.nome)}" ${M({ tipo: 'trilha.area', id: a.id, nome: '$v' })} />
              <select ${M({ tipo: 'trilha.area', id: a.id, tamanho: '$v' })}>
                ${['normal', 'grande', 'pequena'].map((x) => `<option ${x === a.tamanho ? 'selected' : ''}>${x}</option>`).join('')}
              </select>
            </div>
            <input id="ar-r-${a.id}" value="${esc(a.rotas)}" placeholder="Rotas (Áreas vizinhas)" ${M({ tipo: 'trilha.area', id: a.id, rotas: '$v' })} />
            ${blocoAprendizado(a)}
            <label>Ingredientes da Área</label>
            ${a.ingredientes.map((i, idx) => `<div class="linha"><span class="flex1">${esc(i.nome)} <span class="tag">${EST(i.estilo)}</span> <span class="mudo">${esc(i.efeito)}</span></span>
              <button class="mini-btn perigo" ${M({ tipo: 'trilha.ingrediente', areaId: a.id, idx, remover: true })}>×</button></div>`).join('')}
            <div class="linha">
              <input id="ai-n-${a.id}" placeholder="Ingrediente" class="curto" />
              <select id="ai-e-${a.id}">${ESTILOS.map((e) => `<option value="${e}">${EST(e)}</option>`).join('')}</select>
              <input id="ai-f-${a.id}" placeholder="Efeito" class="curto" />
              <button ${M({ tipo: 'trilha.ingrediente', areaId: a.id, nome: `$#ai-n-${a.id}`, estilo: `$#ai-e-${a.id}`, efeito: `$#ai-f-${a.id}` })}>+</button>
            </div>
            <label>Rastros</label>
            <div class="linha">
              <select id="ra-t-${a.id}"><option value="">nenhum</option>${['Fresco', 'Antigo'].map((x) => `<option ${a.rastros?.tempo === x ? 'selected' : ''}>${x}</option>`).join('')}</select>
              <span class="mini">→</span>
              <select id="ra-d-${a.id}">${opts(a.rastros?.direcao)}</select>
              <label class="check"><input type="checkbox" id="ra-v-${a.id}" ${a.rastros?.descoberto ? 'checked' : ''}/> descobertos</label>
              <button ${M({ tipo: 'trilha.rastros', areaId: a.id, tempo: `$#ra-t-${a.id}`, direcao: `$#ra-d-${a.id}`, descoberto: `$#ra-v-${a.id}` })}>Salvar</button>
            </div>
            <textarea id="ar-no-${a.id}" rows="2" placeholder="Notas: Traços da Área, Comunidades…" ${M({ tipo: 'trilha.area', id: a.id, notas: '$v' })}>${esc(a.notas)}</textarea>
            <div class="linha">
              ${a.id !== t.areaAtual ? `<button ${M({ tipo: 'trilha.irPara', areaId: a.id })}>📍 Matilha está aqui</button>` : ''}
              <button class="perigo" data-fn="excluirArea" data-id="${a.id}">Excluir</button>
            </div>
          </details>`).join('')}
        <form class="linha" data-fn="novaArea">
          <input id="nova-area" placeholder="Nova Área" class="flex1" />
          <button>+ Área</button>
        </form>
      </details>`;
  }

  function blocoTemporizadoresGuia() {
    const e = E();
    return `
      <h3>Temporizadores</h3>
      ${e.temporizadores.map((t) => `
        <div class="tempo-guia">
          ${relogioSVG(t, 54, true)}
          <div class="flex1">
            <b>${esc(t.nome)}</b> <span class="mudo">${t.marcados}/${t.segmentos}${t.ciclos ? ` · ${t.ciclos}×` : ''}</span>
            <div class="linha">
              <button class="mini-btn" ${M({ tipo: 'tempo.marcar', id: t.id, delta: -1 })}>−</button>
              <button class="mini-btn" ${M({ tipo: 'tempo.marcar', id: t.id, delta: 1 })}>+</button>
              <label class="check"><input type="checkbox" ${t.secreto ? 'checked' : ''} ${M({ tipo: 'tempo.atualizar', id: t.id, patch: { secreto: '$v' } })}/> secreto</label>
              <label class="check"><input type="checkbox" ${t.viagem ? 'checked' : ''} ${M({ tipo: 'tempo.atualizar', id: t.id, patch: { viagem: '$v' } })}/> viagem</label>
              <label class="check"><input type="checkbox" ${t.ciclico ? 'checked' : ''} ${M({ tipo: 'tempo.atualizar', id: t.id, patch: { ciclico: '$v' } })}/> recomeça</label>
              <button class="mini-btn" ${M({ tipo: 'tempo.atualizar', id: t.id, patch: { zerar: true } })} title="Zerar">↺</button>
              <button class="mini-btn perigo" ${M({ tipo: 'tempo.excluir', id: t.id })}>×</button>
            </div>
          </div>
        </div>`).join('') || '<p class="mudo">Nenhum Temporizador.</p>'}
      <form class="cartao-leve" data-fn="novoTempo">
        <div class="linha">
          <input id="nt-nome" placeholder="Nome (ex.: Monstro chega ao vilarejo)" class="flex1" />
          <select id="nt-seg">${[4, 6, 8, 10, 12].map((n) => `<option value="${n}">${n}-Tiques</option>`).join('')}</select>
        </div>
        <div class="linha">
          <label class="check"><input type="checkbox" id="nt-sec" /> secreto</label>
          <label class="check" title="Avança 1 a cada rodada de viagem (+1 se colherem suprimentos)"><input type="checkbox" id="nt-via" /> avança com a viagem</label>
          <label class="check" title="Quando completa, recomeça (ex.: o Monstro anda uma Área a cada volta)"><input type="checkbox" id="nt-cic" /> recomeça</label>
          <button>Criar</button>
        </div>
      </form>`;
  }

  function blocoDesafiosGuia() {
    const e = E();
    const r = TR().rodada;
    const lista = e.desafios.filter((d) => d.id !== r?.desafioId);
    return `
      <h3>Desafios</h3>
      ${lista.map((d) => `
        <div class="desafio-guia">
          ${cartaoDesafio(d)}
          <div class="linha">
            <span class="mini">Total</span><input id="dg-t-${d.id}" type="number" value="${d.total}" ${M({ tipo: 'desafio.ajustar', id: d.id, total: '$v' })} />
            <span class="mini">VA</span><input id="dg-v-${d.id}" type="number" value="${d.va}" ${M({ tipo: 'desafio.ajustar', id: d.id, va: '$v' })} />
            ${d.status === 'aberto' ? `<button ${M({ tipo: 'desafio.ajustar', id: d.id, status: 'superado' })}>✔</button><button ${M({ tipo: 'desafio.ajustar', id: d.id, status: 'falhou' })}>✘</button>` : `<button ${M({ tipo: 'desafio.ajustar', id: d.id, status: 'aberto' })}>Reabrir</button>`}
            <button class="mini-btn perigo" ${M({ tipo: 'desafio.excluir', id: d.id })}>×</button>
          </div>
          ${d.status === 'aberto' ? `<details data-chave="dg-teste-${d.id}"><summary>Registrar Teste</summary>${formTeste(d, `dg-${d.id}`)}</details>` : ''}
        </div>`).join('') || '<p class="mudo">Nenhum Desafio.</p>'}
      ${lista.some((d) => d.status !== 'aberto') ? `<button class="mini-btn" ${M({ tipo: 'desafio.limpar' })}>Limpar encerrados</button>` : ''}
      <form class="cartao-leve" data-fn="novoDesafio">
        <div class="linha">
          <input id="nd-nome" placeholder="Desafio (ex.: Desviar a debandada)" class="flex1" />
          <select id="nd-va"><option value="10">VA 10 · curto</option><option value="30">VA 30 · uma sessão</option><option value="50">VA 50 · várias sessões</option><option value="x">outro…</option></select>
          <input id="nd-vax" type="number" min="1" placeholder="VA" class="curto" />
        </div>
        <div class="linha">
          <select id="nd-tempo"><option value="">sem Temporizador</option>${e.temporizadores.map((t) => `<option value="${t.id}">⏰ ${esc(t.nome)}</option>`).join('')}</select>
          <label class="check"><input type="checkbox" id="nd-tique" /> marca 1 tique por Teste</label>
          <button>Criar</button>
        </div>
      </form>`;
  }

  function painelTrilhaGuia() {
    return `${blocoRodadaGuia()}${blocoTemporizadoresGuia()}${blocoDesafiosGuia()}${blocoAreasGuia()}`;
  }

  const val = (id) => document.getElementById(id)?.value ?? '';
  const marcado = (id) => !!document.getElementById(id)?.checked;

  // ---------------------------------------------------------------- registro

  WF.registrar({
    abas: [{ chave: 'trilha', nome: 'Trilha', ordem: 12 }],
    paineis: { trilha: () => (WF.guia() ? painelTrilhaGuia() : painelTrilhaJogador()) },
    aoRender,
    fn: {
      novoTempo() {
        WF.enviar({ tipo: 'tempo.criar', nome: val('nt-nome'), segmentos: Number(val('nt-seg')), secreto: marcado('nt-sec'), viagem: marcado('nt-via'), ciclico: marcado('nt-cic') });
        document.getElementById('nt-nome').value = '';
      },
      novoDesafio() {
        const va = val('nd-va') === 'x' ? Number(val('nd-vax')) : Number(val('nd-va'));
        WF.enviar({ tipo: 'desafio.criar', nome: val('nd-nome'), va, temporizadorId: val('nd-tempo') || null, tiquePorTeste: marcado('nd-tique') });
        document.getElementById('nd-nome').value = '';
      },
      novaArea() {
        WF.enviar({ tipo: 'trilha.area', nome: val('nova-area') });
        WF.abertos.add('trilha-areas');
        document.getElementById('nova-area').value = '';
      },
      excluirArea(el) {
        if (confirm('Excluir esta Área?')) WF.enviar({ tipo: 'trilha.area', id: el.dataset.id, excluir: true });
      },
    },
  });
})();
