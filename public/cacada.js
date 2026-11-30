// Módulo A CAÇADA no cliente: tabuleiro, ações dos ferais, painel do Monstro e Bestiário.
(function () {
  const { esc, M } = WF;
  const E = () => WF.estado;
  const C = () => WF.estado.combate;
  const nomeTerrenos = () => Object.keys(E().regras.terrenos);
  const infoTerreno = (t) => E().regras.terrenos[t] || 'Terreno personalizado';

  const nomeFase = (c) =>
    c.fase === 'posicionamento' ? 'Posicionamento' : c.fase === 'retirada' ? `Rodada ${c.rodada} · retirada` : `Rodada ${c.rodada}`;

  // ---------------------------------------------------------------- topo e tabuleiro

  function topo(e) {
    const c = e.combate;
    if (!c) return '';
    const alvo = c.alvo ? `🎯 ${esc(WF.nomeFeral(c.alvo))}` : c.monstro.condicoes?.Escondido && !WF.guia() ? '🎯 ?' : '';
    return `<span>Caçada · ${nomeFase(c).toLowerCase()}</span>${alvo ? `<span class="alvo-topo">${alvo}</span>` : ''}`;
  }

  function aoRender(e) {
    Tabuleiro.render(e);
    const c = e.combate;
    let d = '';
    if (!c) d = e.banquete ? `O Banquete de ${e.banquete.monstro.nome} está sendo preparado.` : WF.guia() ? 'Monte o monstro na aba Combate para começar uma Caçada.' : 'Esperando a Guia começar a Caçada.';
    else if (c.monstro.morto) d = 'O Monstro caiu. Hora do Banquete!';
    else if (c.fase === 'posicionamento')
      d = WF.guia()
        ? 'Posicionamento: arraste qualquer token. Depois clique em “Começar rodada 1”.'
        : c.iniciativa === 'ferais'
          ? 'Vocês têm a iniciativa: arraste seu token para qualquer faixa entre 2 e 4.'
          : 'O Monstro tem a iniciativa: a Guia posiciona os ferais.';
    else d = WF.guia() ? 'Arrastar um token = deslocamento involuntário (empurrão/puxão), sem custo.' : 'Arraste seu token uma faixa por vez — cada passo custa 1 Ação.';
    WF.$('#dica-tabuleiro').textContent = d;
  }

  Tabuleiro.configurar({
    podeArrastar(id) {
      if (!C()) return false;
      return WF.guia() || E().ferais[id]?.donoId === WF.eu();
    },
    onSoltar(id, d) {
      const c = C();
      const t = c.tokens[id];
      if (WF.guia() || c.fase === 'posicionamento') WF.enviar({ tipo: 'token.posicionar', id, distancia: d });
      else if (d === t.distancia - 1) WF.enviar({ tipo: 'mover', id, op: 'aproximar' });
      else if (d === t.distancia + 1) WF.enviar({ tipo: 'mover', id, op: 'distanciar' });
      else if (d !== t.distancia) WF.toast('Uma Pernada por vez — cada passo custa 1 Ação.', 'erro');
      Tabuleiro.render(E()); // devolve o token ao lugar até o servidor responder
    },
    onClicar(id) {
      if (WF.guia()) {
        WF.abertos.add(`fg-${id}`);
        WF.irPara('ferais');
        document.querySelector(`[data-chave="fg-${id}"]`)?.scrollIntoView({ behavior: 'smooth' });
      } else if (E().ferais[id]?.donoId === WF.eu()) WF.irPara('feral');
    },
  });

  // ---------------------------------------------------------------- resolução de ataque (dados na mesa)

  function blocoAtaquePendente(quem, atacante, pend) {
    const A = E().regras.acoes;
    const def = A[pend.acao];
    const sufixo = atacante === 'monstro' ? 'm' : atacante;
    const partesMonstro = C().monstro.partes;
    const efeito = {
      atacar_poderoso: 'acertou: [A] × 2 de Dano · errou: fica Exposto',
      atacar_preciso: 'acertou: [A] de Dano à Parte',
      atacar_ligeiro: 'acertou: [A] de Dano',
      atacar_sagaz: 'acertou: [A] de Dano à Parte · errou: fica Exposto',
    }[pend.acao];
    const alvoTxt = atacante === 'monstro' ? ` em ${esc(WF.nomeFeral(pend.alvoId))}${def.aParte ? ' (no UTENSÍLIO)' : ''}` : '';
    const base = { tipo: 'ataque.resolver', atacante, A: `$#atkA-${sufixo}`, parte: `$#atkP-${sufixo}`, dobras: `$#atkD-${sufixo}`, metades: `$#atkM-${sufixo}` };
    return `
    <div class="ataque-pendente">
      <div><b>⚔ ${def.nome}</b>${alvoTxt} <span class="mudo">— ${efeito}</span></div>
      <div class="linha">
        <label class="inline">[A] <input id="atkA-${sufixo}" type="number" min="0" placeholder="0" /></label>
        ${atacante !== 'monstro' && def.aParte ? `
          <select id="atkP-${sufixo}">
            <option value="">PARTE alvejada…</option>
            ${partesMonstro.map((p, i) => `<option value="${i}">${esc(p.nome)}${(p.quebrada || p.dur <= 0) ? ' (quebrada)' : ''}</option>`).join('')}
          </select>` : ''}
      </div>
      <details data-chave="mods-${sufixo}">
        <summary>Efeitos extras (Traços, PARTES passivas…)</summary>
        <div class="linha">
          <label class="inline">dobra × <input id="atkD-${sufixo}" type="number" min="0" value="0" /></label>
          <label class="inline">metade × <input id="atkM-${sufixo}" type="number" min="0" value="0" /></label>
        </div>
        <p class="mudo">Exposto, Guarda, PODEROSO e UTENSÍLIO/PARTE quebrada já entram sozinhos. Dobras e metades se somam e se cancelam (p. 45).</p>
      </details>
      <div class="linha">
        <button class="primario" ${M({ ...base, acertou: true })}>Acertou</button>
        <button ${M({ ...base, acertou: false })}>Errou</button>
        <button class="mini-btn" ${M({ tipo: 'ataque.cancelar', atacante })} title="Cancelar (as Ações não voltam)">×</button>
      </div>
    </div>`;
  }

  // ---------------------------------------------------------------- ações do feral (aparece acima da ficha)

  function blocoAcoesFeral(f) {
    const c = C();
    const t = c?.tokens[f.id];
    if (!t) return c ? '<p class="mudo">Este feral não está na Caçada.</p>' : '';
    const id = f.id;
    const rodando = c.fase !== 'posicionamento' && !c.monstro.morto;
    const terrenoM = c.monstro.terreno;
    const terrenos = [...new Set([terrenoM, ...nomeTerrenos()])].filter((x) => x !== t.terreno);
    const parcas = Object.keys(c.tokens).filter((x) => x !== id);
    const A = E().regras.acoes;
    const usado = (e) => f.estilosUsados?.includes(e);
    const lanches = E().despensa?.lanches || [];
    const btn = (acao) =>
      `<button ${M({ tipo: 'acao', id, acao, detalhe: `$#det-${id}` })} ${A[acao].ataque && (usado(A[acao].ataque) || f.ataquePendente) ? 'disabled' : ''}>
        ${A[acao].nome.replace('Atacar ', '⚔ ')}<small>${A[acao].custo ?? '?'}</small></button>`;
    const dist = t.terreno === terrenoM ? t.distancia : Math.max(2, t.distancia);
    const caido = f.morto || (f.condicoes?.Ferido >= 3 && !f.forcandoBarra);
    return `
    <div class="bloco-combate ${t.recuando ? 'recuando' : ''}">
      <div class="linha-acoes">
        <div>
          <b>Ações</b>
          ${WF.guia() || rodando ? `<button class="mini-btn" ${M({ tipo: 'feral.atualizar', id, patch: { acoes: Math.max(0, f.acoes - 1) } })}>−</button>` : ''}
          <span class="acoes">${f.acoes > 0 ? '◆'.repeat(f.acoes) : '—'}</span>
          ${WF.guia() ? `<button class="mini-btn" ${M({ tipo: 'feral.atualizar', id, patch: { acoes: f.acoes + 1 } })}>+</button>` : ''}
        </div>
        <div class="pos">${dist} Pernada(s) · ${esc(t.terreno)}${t.grupo ? ' · agrupado' : ''}${f.guarda ? ' · 🛡' : ''}${f.preparou ? ' · preparou' : ''}</div>
      </div>
      ${f.morto ? '<p class="alerta">☠ Fora da Caçada para sempre.</p>' : caido ? '<p class="alerta">Caído(a) com Ferido 3 — fora de ação. Na ficha, dá para escolher forçar a barra.</p>' : ''}
      ${f.ataquePendente ? blocoAtaquePendente(f, id, f.ataquePendente) : ''}
      ${rodando && !caido ? `
      <div class="mover">
        <button ${M({ tipo: 'mover', id, op: 'aproximar' })}>◀ Aproximar-se</button>
        <button ${M({ tipo: 'mover', id, op: 'distanciar' })}>Distanciar-se ▶</button>
      </div>
      <div class="linha">
        <select id="ter-${id}">${terrenos.map((x) => `<option value="${esc(x)}">${esc(x)} — ${esc(infoTerreno(x))}</option>`).join('')}</select>
        <button ${M({ tipo: 'terreno', id, terreno: `$#ter-${id}` })}>Trocar Terreno <small>1</small></button>
      </div>
      ${parcas.length ? `<div class="linha">
        <select id="grp-${id}">${parcas.map((x) => `<option value="${x}">${esc(WF.nomeFeral(x))}</option>`).join('')}</select>
        <button ${M({ tipo: 'agrupar', id, comId: `$#grp-${id}` })}>Agrupar <small>1</small></button>
      </div>` : ''}
      <div class="grade-acoes">
        ${btn('atacar_ligeiro')}${btn('atacar_sagaz')}${btn('atacar_poderoso')}${btn('atacar_preciso')}
        ${btn('guarda')}${btn('preparar')}${btn('provocar')}${btn('consertar')}${btn('improvisar')}
      </div>
      ${lanches.length ? `<div class="linha">
        <select id="lan-${id}">${lanches.map((l) => `<option value="${l.id}">${esc(l.nome)} (${l.porcoes}) · +${l.vigor} Vigor, ${esc(WF.descreverEfeito(l.efeito))}</option>`).join('')}</select>
        <button ${M({ tipo: 'acao', id, acao: 'comer', lancheId: `$#lan-${id}` })}>Comer <small>1</small></button>
      </div>` : ''}
      <div class="linha">
        <input id="det-${id}" placeholder="Descrição para o log (opcional)" />
      </div>
      <div class="linha">
        <span class="mini">Usar Traço custando</span>
        <input id="tc-${id}" type="number" min="0" value="1" />
        <button ${M({ tipo: 'acao', id, acao: 'traco', custo: `$#tc-${id}`, detalhe: `$#det-${id}` })}>Ação(ões)</button>
      </div>` : !rodando ? '<p class="mudo">As ações liberam quando a Guia começar a rodada.</p>' : ''}
      ${c.fase !== 'posicionamento' && !f.morto ? `
        <label class="check recuar"><input type="checkbox" ${t.recuando ? 'checked' : ''} ${M({ tipo: 'combate.recuar', id, valor: '$v' })}/> Recuar no fim da rodada</label>` : ''}
    </div>`;
  }

  // ---------------------------------------------------------------- painel do Monstro para jogadores

  function painelMonstroPublico() {
    const c = C();
    if (!c) return '<p class="mudo">Nenhuma Caçada em andamento.</p>';
    const m = c.monstro;
    return `
      <h2 class="titulo-monstro">${m.morto ? '☠ ' : ''}${esc(m.nome)}</h2>
      <p class="mudo">${nomeFase(c)} · Terreno: ${esc(m.terreno)} · Alvo: ${c.alvo ? esc(WF.nomeFeral(c.alvo)) : m.condicoes?.Escondido ? 'desconhecido (Escondido)' : '—'}</p>
      ${m.morto ? '<p class="alerta ok">O Monstro caiu! A Guia vai abrir O Banquete.</p>' : ''}
      ${m.ataquePendente ? `<p class="alerta">O Monstro ataca ${esc(WF.nomeFeral(m.ataquePendente.alvoId))} — ${esc(E().regras.acoes[m.ataquePendente.acao].nome)}.</p>` : ''}
      <label>Partes visíveis</label>
      <ul class="partes-publicas">
        ${m.partes.map((p) => `<li class="${p.quebrada ? 'quebrada' : ''}">${esc(p.nome)}${p.quebrada ? ' <b>QUEBRADA</b>' : ''}${p.queimado ? ' 🔥' : ''}</li>`).join('')}
      </ul>
      <label>Condições</label>
      ${WF.blocoCondicoes(m, null)}
      <p class="mudo">Vigor, Estilos e Traços ficam com a Guia — vocês descobrem no Banquete.</p>`;
  }

  // ---------------------------------------------------------------- painel de combate da Guia

  function painelCombateGuia() {
    const c = C();
    if (!c) return formIniciarCombate();
    const m = c.monstro;
    const tm = c.turnosMonstro;
    const ids = Object.keys(c.tokens);
    const A = E().regras.acoes;
    const usado = (e) => m.estilosUsados?.includes(e);
    const terrenos = nomeTerrenos().filter((x) => x !== m.terreno);

    if (m.morto) {
      return `
      <div class="morte-monstro">
        <h2>☠ ${esc(m.nome)} caiu</h2>
        <p>Forçando a barra com Ferido 3, o Monstro sofreu o último golpe. A Caçada acabou.</p>
        <button class="primario grande" ${M({ tipo: 'banquete.iniciar', fonte: 'combate' })}>🍖 Começar O Banquete</button>
        <button ${M({ tipo: 'monstro.atualizar', patch: { morto: false } })}>Desfazer (não morreu)</button>
        <button class="perigo" ${M({ tipo: 'combate.encerrar' })}>Encerrar sem Banquete</button>
      </div>`;
    }

    const botaoRodada = c.fase === 'posicionamento' ? 'Começar rodada 1' : c.fase === 'retirada' ? 'Encerrar retirada ▸' : 'Próxima rodada ▸';
    const recuando = ids.filter((x) => c.tokens[x].recuando);
    return `
    <div class="controle-rodada">
      <div>
        <b>${nomeFase(c)}</b>
        <span class="mudo">iniciativa: ${c.iniciativa === 'ferais' ? 'matilha' : 'Monstro'}</span>
      </div>
      <button class="primario" ${M({ tipo: 'combate.rodada' })}>${botaoRodada}</button>
    </div>
    ${recuando.length || c.monstroRecuando ? `<p class="aviso-retirada">↩ Recuando no fim da rodada: ${[...(c.monstroRecuando ? [esc(m.nome)] : []), ...recuando.map((x) => esc(WF.nomeFeral(x)))].join(', ')}</p>` : ''}
    <label class="check livre"><input type="checkbox" id="livre" data-fn="livre" data-fixo="1" ${WF.livre ? 'checked' : ''}/> Ignorar custo de Ações (correções da Guia)</label>

    <div class="bloco-combate monstro">
      <div class="linha-acoes">
        <div><b>Monstro</b> <span class="acoes">${m.acoes > 0 ? '◆'.repeat(m.acoes) : '—'}</span>
          <button class="mini-btn" ${M({ tipo: 'monstro.atualizar', patch: { acoes: Math.max(0, (m.acoes || 0) - 1) } })}>−</button>
          <button class="mini-btn" ${M({ tipo: 'monstro.atualizar', patch: { acoes: (m.acoes || 0) + 1 } })}>+</button>
        </div>
        <div class="pos">turnos ${tm.feitos}/${ids.length} · completos ${tm.completos}/${tm.completosMax}</div>
      </div>
      ${m.ataquePendente ? blocoAtaquePendente(m, 'monstro', m.ataquePendente) : ''}
      ${c.fase === 'rodada' ? `
      <div class="mover">
        <button ${M({ tipo: 'monstro.turno', modo: 'curto' })}>Turno curto <small>1</small></button>
        <button ${M({ tipo: 'monstro.turno', modo: 'completo' })} ${tm.completos >= tm.completosMax ? 'disabled' : ''}>Turno completo <small>3</small></button>
      </div>` : ''}
      <div class="linha">
        <span class="mini">Alvo</span>
        <select ${M({ tipo: 'combate.alvo', id: '$v' })}>
          <option value="">(nenhum)</option>
          ${ids.map((x) => `<option value="${x}" ${c.alvo === x ? 'selected' : ''}>${esc(WF.nomeFeral(x))}</option>`).join('')}
        </select>
        <button ${M({ tipo: 'combate.alvo', sugerir: true })} title="Preso → Exposto → mais próximo">Sugerir</button>
      </div>
      ${c.alvoMotivo ? `<p class="mudo">Motivo: ${esc(c.alvoMotivo)}. O critério especial do Bestiário fica com você.</p>` : ''}
      <div class="linha">
        <select id="mm-alvo">${ids.map((x) => `<option value="${x}" ${c.alvo === x ? 'selected' : ''}>${esc(WF.nomeFeral(x))}</option>`).join('')}</select>
        <button ${M({ tipo: 'monstro.mover', alvoId: '$#mm-alvo', op: 'aproximar' })}>◀ Aproximar</button>
        <button ${M({ tipo: 'monstro.mover', alvoId: '$#mm-alvo', op: 'distanciar' })}>Distanciar ▶</button>
      </div>
      <div class="linha">
        <select id="m-ter">${terrenos.map((x) => `<option value="${esc(x)}">${esc(x)} — ${esc(infoTerreno(x))}</option>`).join('')}</select>
        <button ${M({ tipo: 'monstro.terreno', terreno: '$#m-ter' })}>Trocar Terreno <small>1</small></button>
      </div>
      <div class="grade-acoes">
        ${['guarda', 'preparar', 'improvisar'].map((a) => `<button ${M({ tipo: 'monstro.acao', acao: a, detalhe: '$#m-det' })}>${A[a].nome}<small>${A[a].custo}</small></button>`).join('')}
      </div>
      <div class="linha"><input id="m-det" placeholder="Descrição para o log (opcional)" /></div>
      <div class="linha">
        <span class="mini">Traço custando</span><input id="m-tc" type="number" min="0" value="1" />
        <button ${M({ tipo: 'monstro.acao', acao: 'traco', custo: '$#m-tc', detalhe: '$#m-det' })}>Ação(ões)</button>
      </div>
      ${c.fase !== 'posicionamento' ? `<label class="check recuar"><input type="checkbox" ${c.monstroRecuando ? 'checked' : ''} ${M({ tipo: 'combate.recuar', id: 'monstro', valor: '$v' })}/> Monstro recua no fim da rodada</label>` : ''}
    </div>

    ${fichaMonstro(m, c)}

    <div class="encerrar">
      <button ${M({ tipo: 'combate.encerrar', manterMonstro: true })} title="Guarda Vigor, Durabilidade e Condições do Monstro">Interromper (guardar Monstro)</button>
      <button class="perigo" ${M({ tipo: 'combate.encerrar' })}>Encerrar Caçada</button>
    </div>`;
  }

  function fichaMonstro(m, c) {
    const A = E().regras.acoes;
    const usado = (e) => m.estilosUsados?.includes(e);
    return `
    <div class="ficha-monstro">
      <div class="ficha-topo">
        <input id="m-nome" class="nome" value="${esc(m.nome)}" ${M({ tipo: 'monstro.atualizar', patch: { nome: '$v' } })} />
        <span class="mudo">${esc(m.estagio)} · ${esc(m.terreno)}</span>
      </div>
      <div class="campo-vigor">
        <label>Vigor</label>${WF.barra(m.vigor, WF.vigorMax(m), m.condicoes?.Ferido ? 'ferido' : '')}
        <input id="m-vig" type="number" value="${m.vigor}" ${M({ tipo: 'monstro.atualizar', patch: { vigor: '$v' } })} />
        / <input id="m-vigm" type="number" value="${m.vigorMax}" ${M({ tipo: 'monstro.atualizar', patch: { vigorMax: '$v' } })} />
      </div>
      ${m.condicoes?.Ferido >= 3 ? '<p class="alerta">Ferido 3 — o Monstro força a barra: o próximo Dano o mata.</p>' : ''}
      <div class="linha-dano">
        <input id="m-qtd" type="number" min="0" value="5" />
        <select id="m-parte"><option value="">no Vigor</option>${m.partes.map((p, i) => `<option value="${i}">à Parte: ${esc(p.nome)}</option>`).join('')}</select>
        <button ${M({ tipo: 'monstro.dano', valor: '$#m-qtd', parte: '$#m-parte' })}>Dano</button>
        <button ${M({ tipo: 'monstro.dano', valor: '$#m-qtd', op: 'curar' })}>Curar</button>
      </div>
      <div class="estilos ro">
        ${Object.entries(m.estilos).map(([k, v]) => `<span><small>${k.toUpperCase()}</small><b>${v}</b></span>`).join('')}
      </div>
      ${m.habilidades ? `<p class="hab">${esc(m.habilidades)}</p>` : ''}
      <label>Condições</label>
      ${WF.blocoCondicoes(m, { tipo: 'monstro.condicao' })}
      <label>Partes</label>
      ${m.partes.map((p, i) => {
        const quebrada = p.dur <= 0;
        return `
        <div class="parte ${quebrada ? 'quebrada' : ''}">
          <div class="parte-topo">
            <b>${esc(p.nome)}</b>
            ${p.alcance != null ? `<span class="tag">Alcance ${p.alcance}${p.ataque ? ` (${esc(p.ataque)})` : ''}</span>` : ''}
            <span class="dur"><input id="m-pd-${i}" type="number" value="${p.dur}" ${M({ tipo: 'monstro.atualizar', patch: { parte: { idx: i, dur: '$v' } } })}/>/${p.durMax}</span>
            <label class="check"><input type="checkbox" ${p.queimado ? 'checked' : ''} ${M({ tipo: 'monstro.atualizar', patch: { parte: { idx: i, queimado: '$v' } } })}/>🔥</label>
          </div>
          ${p.texto ? `<p class="${quebrada ? 'riscado' : ''}">${esc(p.texto)}</p>` : ''}
          ${p.seQuebrada ? `<p class="se-quebrada ${quebrada ? 'ativo' : ''}">◇ Se Quebrada: ${esc(p.seQuebrada)}</p>` : ''}
          ${p.alcance != null && c.fase !== 'posicionamento' ? `<div class="grade-acoes mini">
            ${['ligeiro', 'sagaz', 'poderoso', 'preciso'].map((e) => `<button ${M({ tipo: 'monstro.acao', acao: `atacar_${e}`, parte: i, detalhe: '$#m-det' })} ${usado(e) || m.ataquePendente ? 'disabled' : ''}>⚔ ${e.toUpperCase()}<small>${A['atacar_' + e].custo}</small></button>`).join('')}
          </div>` : ''}
        </div>`;
      }).join('')}
      <label>Traços</label>
      <ul class="tracos">${m.tracos.map((t) => `<li>${esc(t)}</li>`).join('') || '<li class="mudo">—</li>'}</ul>
      ${m.comportamento ? `<label>Comportamento</label><p class="comportamento">${esc(m.comportamento)}</p>` : ''}
    </div>`;
  }

  function formIniciarCombate() {
    const e = E();
    const ferais = Object.values(e.ferais).filter((f) => !f.morto);
    const bib = e.biblioteca || [];
    if (e.banquete) return '<p class="mudo">Há um Banquete em andamento — conclua-o na aba Banquete antes de outra Caçada.</p>';
    return `
    <form class="cartao-leve" data-fn="iniciarCombate">
      <h3>Começar uma Caçada</h3>
      ${e.monstroPausado ? `<label class="check destaque-retomar"><input type="checkbox" name="retomar" /> Retomar <b>${esc(e.monstroPausado.nome)}</b> (recuou com Vigor/Durabilidade/Condições guardados)</label>` : ''}
      <label>Monstro</label>
      <select name="modeloId">${bib.map((m) => `<option value="${m.id}">${esc(m.nome)}</option>`).join('') || '<option value="">(bestiário vazio)</option>'}</select>
      <div class="linha">
        <div><label>Estágio</label><select name="estagio">${e.regras.estagios.map((x) => `<option ${x === 'Adulto' ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
        <div><label>Terreno do Monstro</label><select name="terrenoMonstro">${nomeTerrenos().map((t) => `<option>${esc(t)}</option>`).join('')}</select></div>
      </div>
      <label>Iniciativa</label>
      <label class="check"><input type="radio" name="iniciativa" value="ferais" ${e.rastrosConhecidos ? 'checked' : ''} /> Matilha (encontraram Rastros) — ferais escolhem 2 a 4 Pernadas</label>
      <label class="check"><input type="radio" name="iniciativa" value="monstro" ${e.rastrosConhecidos ? '' : 'checked'} /> Monstro (sem Rastros) — você posiciona de 0 a 4</label>
      <p class="mudo">${e.rastrosConhecidos ? 'A matilha descobriu Rastros na Trilha.' : 'Nenhum Rastro descoberto na Trilha.'}</p>
      <label>Ferais na Caçada</label>
      ${ferais.map((f) => `<label class="check"><input type="checkbox" name="participantes" value="${f.id}" checked /> ${esc(f.nome)}</label>`).join('') || '<p class="mudo">Nenhum feral criado ainda.</p>'}
      <button class="primario">Montar o monstro e começar</button>
    </form>`;
  }

  // ---------------------------------------------------------------- Bestiário

  let editor = null;

  function modeloVazio() {
    return {
      nome: '',
      linhagem: '',
      estilos: { ligeiro: 0, poderoso: 0, preciso: 0, sagaz: 0 },
      habilidades: '',
      tracos: [],
      partes: [{ nome: '', alcance: 1, ataque: 'GOLPEAR', durabilidade: 20, texto: '', seQuebrada: '' }],
      comportamento: '',
    };
  }

  function painelBiblioteca() {
    if (editor) return editorMonstro();
    const bib = E().biblioteca || [];
    return `
      <div class="linha"><h3>Bestiário</h3><button class="primario" data-fn="novoModelo">+ Novo monstro</button></div>
      <p class="mudo">Cadastre a ficha Adulta do livro. O estágio (Jovem, Ancião, Zênite) é aplicado na hora de começar a Caçada.</p>
      ${bib.map((m) => `
        <div class="modelo">
          <div><b>${esc(m.nome)}</b><br/><span class="mudo">${esc(m.linhagem || '')} · ${m.partes.length} parte(s) · ${m.tracos.length} traço(s)</span></div>
          <div>
            <button data-fn="editarModelo" data-id="${m.id}">Editar</button>
            <button data-fn="duplicarModelo" data-id="${m.id}">Duplicar</button>
            <button class="perigo" data-fn="excluirModelo" data-id="${m.id}">×</button>
          </div>
        </div>`).join('') || '<p class="mudo">Vazio.</p>'}`;
  }

  function editorMonstro() {
    const e = editor;
    const inp = (path, val, attrs = '') => `<input data-ed="${path}" value="${esc(val ?? '')}" ${attrs}/>`;
    const area = (path, val, rows = 2, ph = '') => `<textarea data-ed="${path}" rows="${rows}" placeholder="${esc(ph)}">${esc(val ?? '')}</textarea>`;
    return `
    <div class="editor">
      <h3>${e.id ? 'Editar' : 'Novo'} monstro</h3>
      <label>Nome</label>${inp('nome', e.nome, 'maxlength="60"')}
      <label>Linhagem / descrição curta</label>${inp('linhagem', e.linhagem)}
      <label>Estilos</label>
      <div class="estilos">
        ${WF.ESTILOS.map((k) => `<label>${k.toUpperCase()}${inp('estilos.' + k, e.estilos[k], 'type="number" min="0" max="5"')}</label>`).join('')}
      </div>
      <label>Habilidades</label>${area('habilidades', e.habilidades, 2, 'AGARRAR +2, GOLPEAR +2, EXIBIR +3…')}
      <label>Traços (um por linha, como no livro: NOME N. texto)</label>${area('tracosTxt', e.tracosTxt ?? e.tracos.join('\n'), 5, 'AMEAÇAR 2. (Custo: 1 Sucesso PODEROSO) …')}
      <label>Partes</label>
      ${e.partes.map((p, i) => `
        <fieldset class="parte-ed">
          <div class="linha">
            ${inp(`partes.${i}.nome`, p.nome, 'placeholder="NOME DA PARTE"')}
            <button class="perigo" data-fn="removerParte" data-i="${i}">×</button>
          </div>
          <div class="linha">
            <label>Alcance${inp(`partes.${i}.alcance`, p.alcance ?? '', 'type="number" min="0" max="4" placeholder="—"')}</label>
            <label>Ataque${inp(`partes.${i}.ataque`, p.ataque, 'placeholder="GOLPEAR"')}</label>
            <label>Durab.${inp(`partes.${i}.durabilidade`, p.durabilidade, 'type="number" min="1"')}</label>
          </div>
          ${area(`partes.${i}.texto`, p.texto, 2, 'Passiva: …')}
          ${area(`partes.${i}.seQuebrada`, p.seQuebrada, 2, 'Se Quebrada: … (escreva “metade do Dano” para o app reduzir sozinho)')}
        </fieldset>`).join('')}
      <button data-fn="adicionarParte">+ Parte</button>
      <label>Comportamento</label>${area('comportamento', e.comportamento, 4, 'Critério especial de alvo, quando usa o turno completo…')}
      <div class="encerrar">
        <button data-fn="cancelarEditor">Cancelar</button>
        <button class="primario" data-fn="salvarModelo">Salvar no bestiário</button>
      </div>
    </div>`;
  }

  function setPath(obj, path, val) {
    const ks = path.split('.');
    let o = obj;
    for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
    o[ks.at(-1)] = val;
  }

  document.addEventListener('input', (e) => {
    const el = e.target;
    if (el.dataset.ed && editor) {
      let v = el.value;
      if (el.type === 'number' && v !== '') v = Number(v);
      setPath(editor, el.dataset.ed, v);
    }
  });

  // ---------------------------------------------------------------- registro

  WF.registrar({
    abas: [
      { chave: 'combate', nome: 'Combate', ordem: 10, visivel: () => WF.guia() },
      { chave: 'monstro', nome: 'Monstro', ordem: 30, visivel: () => !WF.guia() && !!C() },
      { chave: 'biblioteca', nome: 'Bestiário', ordem: 80, visivel: () => WF.guia() },
    ],
    paineis: { combate: painelCombateGuia, monstro: painelMonstroPublico, biblioteca: painelBiblioteca },
    blocoFeral: blocoAcoesFeral,
    topo,
    aoRender,
    fn: {
      iniciarCombate(form) {
        const d = new FormData(form);
        WF.enviar({
          tipo: 'combate.iniciar',
          modeloId: d.get('modeloId'),
          estagio: d.get('estagio'),
          terrenoMonstro: d.get('terrenoMonstro'),
          iniciativa: d.get('iniciativa'),
          retomar: !!d.get('retomar'),
          participantes: d.getAll('participantes'),
        });
      },
      novoModelo() {
        editor = modeloVazio();
        WF.renderPainel(true);
      },
      editarModelo(el) {
        editor = structuredClone(E().biblioteca.find((m) => m.id === el.dataset.id));
        WF.renderPainel(true);
      },
      duplicarModelo(el) {
        editor = structuredClone(E().biblioteca.find((m) => m.id === el.dataset.id));
        delete editor.id;
        editor.nome += ' (cópia)';
        WF.renderPainel(true);
      },
      excluirModelo(el) {
        const m = E().biblioteca.find((x) => x.id === el.dataset.id);
        if (confirm(`Excluir ${m.nome} do bestiário?`)) WF.enviar({ tipo: 'biblioteca.excluir', id: m.id });
      },
      adicionarParte() {
        editor.partes.push({ nome: '', alcance: '', ataque: '', durabilidade: 20, texto: '', seQuebrada: '' });
        WF.renderPainel(true);
      },
      removerParte(el) {
        editor.partes.splice(Number(el.dataset.i), 1);
        WF.renderPainel(true);
      },
      cancelarEditor() {
        editor = null;
        WF.renderPainel(true);
      },
      salvarModelo() {
        const m = { ...editor, tracos: (editor.tracosTxt ?? editor.tracos.join('\n')).split('\n') };
        delete m.tracosTxt;
        if (!String(m.nome).trim()) return WF.toast('Dê um nome ao monstro.', 'erro');
        WF.enviar({ tipo: 'biblioteca.salvar', modelo: m });
        editor = null;
        WF.toast('Monstro salvo no bestiário.');
      },
    },
  });
})();
