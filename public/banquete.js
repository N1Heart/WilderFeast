// Módulo O BANQUETE no cliente: banquete feral (perguntas, revelações, graças, mutação)
// e a cozinha do dia a dia (despensa, cozinhar, Lanches).
(function () {
  const { esc, M } = WF;
  const E = () => WF.estado;
  const B = () => WF.estado.banquete;
  const val = (id) => document.getElementById(id)?.value ?? '';
  const marcado = (id) => !!document.getElementById(id)?.checked;

  // Mesma leitura de texto do servidor (rules.js), para mostrar só opções válidas.
  function lerHabilidades(txt) {
    const out = {};
    for (const p of String(txt || '').split(/[,;\n]/)) {
      const m = p.trim().match(/^(.+?)\s*(?:\+\s*(\d+))?$/);
      if (m && m[1]) out[m[1].trim().toUpperCase()] = m[2] ? Number(m[2]) : 1;
    }
    return out;
  }
  function nivelTraco(txt, nome) {
    for (const l of String(txt || '').split('\n')) {
      const m = l.trim().match(/^([^.(:\n]+?)(?:\s+(\d+))?\s*(?=[.(:]|$)/);
      if (m && m[1].trim().toUpperCase() === nome) return m[2] ? Number(m[2]) : 1;
    }
    return 0;
  }

  // Ideias de preparo (p. 78): role 1d6 em cada coluna.
  const PREPARO = {
    metodo: ['Cozido', 'Frito', 'Grelhado', 'Em salmoura', 'No vapor', 'Ensopado'],
    textura: ['borrachento', 'cremoso', 'crocante', 'firme', 'líquido', 'macio'],
    sabor: ['amargo', 'rico', 'salgado', 'azedo', 'picante', 'doce'],
  };
  const d6 = () => Math.floor(Math.random() * 6);

  // ---------------------------------------------------------------- Cozinha

  function seletorEfeito(prefixo) {
    const e = E();
    const tipo = val(`${prefixo}-tipo`) || 'nenhum';
    const campos = {
      estilo: `<select id="${prefixo}-estilo">${WF.ESTILOS.map((k) => `<option value="${k}">${k.toUpperCase()}</option>`).join('')}</select>`,
      habilidade: `<input id="${prefixo}-alvo" placeholder="HABILIDADE (ex.: NADAR)" />`,
      traco: `<input id="${prefixo}-alvo" placeholder="TRAÇO (ex.: VOAR)" />`,
      'condicao+': `<select id="${prefixo}-cond">${Object.keys(e.regras.condicoes).map((c) => `<option>${c}</option>`).join('')}</select>`,
      'condicao-': `<select id="${prefixo}-cond">${Object.keys(e.regras.condicoes).map((c) => `<option>${c}</option>`).join('')}</select>`,
      outro: `<input id="${prefixo}-texto" placeholder="Descreva o efeito" />`,
    };
    const temValor = !['nenhum', 'outro'].includes(tipo);
    return `
      <select id="${prefixo}-tipo" data-fn="redesenhar">
        ${Object.entries(e.regras.efeitosRefeicao).map(([k, n]) => `<option value="${k}" ${k === tipo ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
      <div class="linha">
        ${campos[tipo] || ''}
        ${temValor ? `<label class="inline">X = <input id="${prefixo}-valor" type="number" min="1" value="1" /></label>` : ''}
      </div>`;
  }

  function lerEfeito(prefixo) {
    const tipo = val(`${prefixo}-tipo`) || 'nenhum';
    const ef = { tipo, valor: Number(val(`${prefixo}-valor`)) || 1 };
    if (tipo === 'estilo') ef.alvo = val(`${prefixo}-estilo`);
    if (tipo === 'habilidade' || tipo === 'traco') ef.alvo = val(`${prefixo}-alvo`);
    if (tipo.startsWith('condicao')) ef.alvo = val(`${prefixo}-cond`);
    if (tipo === 'outro') ef.texto = val(`${prefixo}-texto`);
    return ef;
  }

  function painelCozinha() {
    const e = E();
    const d = e.despensa || { ingredientes: [], lanches: [] };
    const ferais = Object.values(e.ferais).filter((f) => !f.morto);
    const meus = WF.meusFerais().filter((f) => !f.morto);
    const emCombate = (id) => e.combate && e.combate.fase !== 'posicionamento' && e.combate.tokens[id];
    return `
    <h3>Despensa da matilha</h3>
    <p class="mudo">Ingredientes e Lanches são de todos — quem usa, já estava carregando.</p>
    <label>Ingredientes</label>
    ${d.ingredientes.map((i) => `
      <div class="ingrediente">
        <div><b>${esc(i.nome)}</b>${i.efeito ? `<br/><span class="mudo">${esc(i.efeito)}</span>` : ''}</div>
        <div class="qtd">
          <button class="mini-btn" ${M({ tipo: 'despensa.ingrediente', id: i.id, qtd: i.qtd - 1 })}>−</button>
          <b>${i.qtd}</b>
          <button class="mini-btn" ${M({ tipo: 'despensa.ingrediente', id: i.id, qtd: i.qtd + 1 })}>+</button>
        </div>
      </div>`).join('') || '<p class="mudo">Nenhum Ingrediente. Na colheita, vocês guardam [A] porções.</p>'}
    <form class="linha add-ingrediente" data-fn="addIngrediente">
      <input id="ing-nome" placeholder="Ingrediente" />
      <input id="ing-qtd" type="number" min="1" value="1" title="Porções" />
      <input id="ing-efeito" placeholder="Efeito (ex.: Receba (+1) PODEROSO)" />
      <button>Guardar</button>
    </form>

    <label>Lanches</label>
    ${d.lanches.map((l) => `
      <div class="lanche">
        <div><b>${esc(l.nome)}</b> <span class="mudo">· +${l.vigor} Vigor · ${esc(WF.descreverEfeito(l.efeito))}</span></div>
        <div class="linha">
          <span class="porcoes">${'●'.repeat(Math.min(l.porcoes, 12))} ${l.porcoes}</span>
          ${meus.length ? `
            <select id="lc-${l.id}">${meus.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select>
            <button ${M({ tipo: 'lanche.comer', feralId: `$#lc-${l.id}`, lancheId: l.id })} title="Em combate, coma pelo painel de ações (1 Ação)">Comer</button>` : ''}
          <button class="mini-btn perigo" ${M({ tipo: 'despensa.lanche', id: l.id, porcoes: l.porcoes - 1 })} title="Descartar 1 porção">−</button>
        </div>
      </div>`).join('') || '<p class="mudo">Nenhum Lanche guardado.</p>'}
    ${meus.some((f) => emCombate(f.id)) ? '<p class="mudo">Em combate, Comer um Lanche custa 1 Ação — use o painel do seu feral.</p>' : ''}

    <h3>Cozinhar</h3>
    <div class="cartao-leve cozinhar">
      <div class="linha">
        <input id="coz-nome" placeholder="Nome do prato" />
        <button data-fn="sortearPreparo" title="Ideias de preparo: método, textura e sabor (1d6 cada)">🎲 Ideia</button>
      </div>
      <label>Ingredientes usados <span class="mudo">(1 de Vigor por Ingrediente)</span></label>
      ${d.ingredientes.map((i) => `
        <div class="linha"><span class="flex1">${esc(i.nome)} <span class="mudo">(${i.qtd})</span></span>
        <input id="coz-q-${i.id}" type="number" min="0" max="${i.qtd}" value="0" /></div>`).join('') || '<p class="mudo">Sem Ingredientes: a refeição não recupera Vigor nem tem efeito.</p>'}
      <label>Efeito <span class="mudo">(uma refeição tem um só efeito; Ingredientes iguais acumulam o X)</span></label>
      ${seletorEfeito('coz')}
      <label>Quem está à mesa</label>
      <div class="comensais">
        ${ferais.map((f) => `<label class="check"><input type="checkbox" id="coz-c-${f.id}" checked /> ${esc(f.nome)}</label>`).join('')}
      </div>
      <label class="check"><input type="radio" name="coz-modo" id="coz-modo-servir" checked /> Servir fresca — todos recuperam o Vigor e recebem o efeito</label>
      <label class="check sub"><input type="checkbox" id="coz-vinc" /> Reforçaram um vínculo durante a refeição (Harmonia +1)</label>
      <label class="check"><input type="radio" name="coz-modo" id="coz-modo-guardar" /> Guardar como Lanche — porções = menor entre Harmonia (${e.harmonia}) e ferais presentes</label>
      <button class="primario" data-fn="cozinhar">Cozinhar</button>
    </div>`;
  }

  // ---------------------------------------------------------------- Banquete

  function blocoConhecido(b) {
    const m = b.monstro;
    const guia = WF.guia();
    const r = b.revelado;
    const estilos = guia
      ? Object.entries(m.estilos).map(([k, v]) => `<span class="chip-info ${k in r.estilos ? 'revelado' : ''}">${k.toUpperCase()} ${v}</span>`)
      : Object.entries(m.estilos).map(([k, v]) => `<span class="chip-info revelado">${k.toUpperCase()} ${v}</span>`);
    const habs = guia
      ? [...new Set([...Object.keys(m.habilidades), ...Object.keys(r.habilidades)])].map((k) => `<span class="chip-info ${k in r.habilidades ? 'revelado' : ''}">${esc(k)} +${m.habilidades[k] || 0}</span>`)
      : Object.entries(m.habilidades).map(([k, v]) => `<span class="chip-info revelado">${esc(k)} +${v}</span>`);
    const tracos = m.tracos
      .map((t, i) => {
        if (!t) return '';
        const rev = r.tracos.includes(i);
        return `<li class="${guia && !rev ? 'oculto-guia' : ''}">${esc(t.texto)}${guia && !rev ? ' <span class="mudo">(não revelado)</span>' : ''}</li>`;
      })
      .join('');
    const total = guia ? m.tracos.length : m.totalTracos;
    return `
      <div class="conhecido">
        <label>O que a matilha sabe sobre ${esc(m.nome)}</label>
        <div class="chips">${estilos.join('') || '<span class="mudo">Nenhum ESTILO revelado.</span>'}</div>
        <div class="chips">${habs.join('') || '<span class="mudo">Nenhuma HABILIDADE revelada.</span>'}</div>
        <ul class="tracos">${tracos || '<li class="mudo">Nenhum TRAÇO revelado.</li>'}</ul>
        ${total != null ? `<p class="mudo">${total} TRAÇO(S) no total.</p>` : ''}
      </div>`;
  }

  function formResponder(b) {
    const meus = WF.meusFerais().filter((f) => !f.morto);
    if (!meus.length) return '';
    const tipo = val('bq-tipo') || 'estilo';
    return `
    <div class="cartao-leve">
      <h3>Responder e perguntar</h3>
      ${meus.length > 1 ? `<select id="bq-f">${meus.map((f) => `<option value="${f.id}">${esc(f.nome)}</option>`).join('')}</select>` : `<input type="hidden" id="bq-f" value="${meus[0].id}" data-fixo="1" />`}
      <select id="bq-p">${E().regras.perguntasBanquete.map((p, i) => `<option value="${i}">${esc(p)}</option>`).join('')}</select>
      <textarea id="bq-r" rows="3" placeholder="Sua resposta, em cena…"></textarea>
      <label>Em troca, pergunte à Guia</label>
      <div class="linha">
        <select id="bq-tipo" data-fn="redesenhar">
          <option value="estilo" ${tipo === 'estilo' ? 'selected' : ''}>Quantos níveis em um ESTILO?</option>
          <option value="habilidade" ${tipo === 'habilidade' ? 'selected' : ''}>Quantos níveis em uma HABILIDADE?</option>
          <option value="traco" ${tipo === 'traco' ? 'selected' : ''}>Qual é um dos TRAÇOS?</option>
        </select>
        ${tipo === 'estilo' ? `<select id="bq-est">${WF.ESTILOS.map((k) => `<option value="${k}">${k.toUpperCase()}</option>`).join('')}</select>` : ''}
        ${tipo === 'habilidade' ? '<input id="bq-hab" placeholder="ex.: GOLPEAR" />' : ''}
      </div>
      ${tipo === 'traco' ? '<input id="bq-tra" placeholder="Opcional: seja específico (ex.: o que nos deixou Amedrontados?)" />' : ''}
      <button class="primario" data-fn="responderBanquete">Responder</button>
    </div>`;
  }

  function listaRespostas(b) {
    const P = E().regras.perguntasBanquete;
    if (!b.respostas.length) return '';
    return `
      <label>À mesa</label>
      ${b.respostas.map((r) => `
        <div class="resposta">
          <div class="mudo">${esc(WF.nomeFeral(r.feralId))} · ${esc(P[r.pergunta])}</div>
          <div>“${esc(r.resposta)}”</div>
          ${r.pedido ? `<div class="revelacao">→ ${r.revelacao ? esc(r.revelacao) : r.pedido.tipo === 'traco' ? `esperando a Guia revelar um TRAÇO${r.pedido.alvo ? ` (${esc(r.pedido.alvo)})` : ''}` : ''}</div>` : ''}
        </div>`).join('')}`;
  }

  function pedidosGuia(b) {
    if (!WF.guia()) return '';
    const opcoes = b.monstro.tracos.map((t, i) => `<option value="${i}" ${b.revelado.tracos.includes(i) ? 'class="ja"' : ''}>${b.revelado.tracos.includes(i) ? '✓ ' : ''}${esc(t.nome)}${t.nivel > 1 ? ' ' + t.nivel : ''}</option>`).join('');
    return `
      ${b.pedidos.map((p) => `
        <div class="pedido">
          <b>${esc(WF.nomeFeral(p.feralId))}</b> quer saber um TRAÇO${p.texto ? `: “${esc(p.texto)}”` : ''}
          <div class="linha">
            <select id="bq-rt-${p.id}">${opcoes}</select>
            <button class="primario" ${M({ tipo: 'banquete.revelarTraco', pedidoId: p.id, indice: `$#bq-rt-${p.id}` })}>Revelar</button>
          </div>
        </div>`).join('')}
      ${b.monstro.tracos.length ? `<div class="linha mudo">
        <span>Revelar outro TRAÇO:</span>
        <select id="bq-rt-livre">${opcoes}</select>
        <button ${M({ tipo: 'banquete.revelarTraco', indice: '$#bq-rt-livre' })}>Revelar</button>
      </div>` : ''}`;
  }

  // Opções de mutação: algo revelado em que o Monstro tem mais níveis que o feral.
  function opcoesMutacao(b, f) {
    const m = b.monstro;
    const r = b.revelado;
    const ops = [];
    for (const k of Object.keys(r.estilos)) {
      const mv = WF.guia() ? m.estilos[k] : r.estilos[k];
      if (mv > f.estilos[k]) ops.push([`estilo:${k}`, `ESTILO ${k.toUpperCase()} ${f.estilos[k]} → ${f.estilos[k] + 1}`]);
    }
    const minhas = lerHabilidades(f.habilidades);
    for (const k of Object.keys(r.habilidades)) {
      const mv = WF.guia() ? m.habilidades[k] || 0 : r.habilidades[k];
      if (mv > (minhas[k] || 0)) ops.push([`habilidade:${k}`, `HABILIDADE ${k} +${minhas[k] || 0} → +${(minhas[k] || 0) + 1}`]);
    }
    for (const i of r.tracos) {
      const t = m.tracos[i];
      if (!t || t.nome === 'ZÊNITE') continue;
      const meu = nivelTraco(f.tracos, t.nome);
      if (t.nivel > meu) ops.push([`traco:${i}`, `TRAÇO ${t.nome}${meu ? ` ${meu} → ${meu + 1}` : ' (novo)'}`]);
    }
    return ops;
  }

  function blocoEscolhas(b) {
    const meus = WF.meusFerais().filter((f) => !f.morto);
    const forms = meus
      .filter((f) => !b.escolhas[f.id])
      .map((f) => {
        const ops = opcoesMutacao(b, f);
        return `
        <div class="cartao-leve escolha">
          <h3>${esc(f.nome)}: o que herdar?</h3>
          <select id="bq-esc-${f.id}">
            ${ops.map(([v, n]) => `<option value="${esc(v)}">${esc(n)}</option>`).join('')}
            <option value="ceder">Ceder a porção (Comunidade +1 Saúde ou uma NPC)</option>
          </select>
          ${!ops.length ? '<p class="mudo">Nada revelado em que o Monstro supere este feral — dá para ceder a porção.</p>' : ''}
          <input id="bq-ced-${f.id}" placeholder="Se ceder: para quem?" />
          <button class="primario" data-fn="escolherMutacao" data-id="${f.id}">Escolher</button>
        </div>`;
      })
      .join('');
    const feitas = Object.entries(b.escolhas)
      .map(([id, e]) => `<li><b>${esc(WF.nomeFeral(id))}</b>: ${esc(e.descr)}</li>`)
      .join('');
    return `${forms}${feitas ? `<label>Escolhas</label><ul class="escolhas">${feitas}</ul>` : ''}`;
  }

  function formIniciarBanquete() {
    const e = E();
    if (!WF.guia()) return '<p class="mudo">Nenhum Banquete agora.</p>';
    const c = e.combate;
    const bib = e.biblioteca || [];
    return `
    <form class="cartao-leve" data-fn="iniciarBanquete">
      <h3>Começar O Banquete</h3>
      ${c ? `<label class="check"><input type="radio" name="fonte" value="combate" checked /> ${esc(c.monstro.nome)} (Caçada atual${c.monstro.morto ? ', caído' : ''} — encerra o combate)</label>` : ''}
      ${e.monstroPausado ? `<label class="check"><input type="radio" name="fonte" value="pausado" ${!c ? 'checked' : ''}/> ${esc(e.monstroPausado.nome)} (guardado)</label>` : ''}
      <label class="check"><input type="radio" name="fonte" value="modelo" ${!c && !e.monstroPausado ? 'checked' : ''}/> Do bestiário:</label>
      <div class="linha sub">
        <select name="modeloId">${bib.map((m) => `<option value="${m.id}">${esc(m.nome)}</option>`).join('')}</select>
        <select name="estagio">${e.regras.estagios.map((x) => `<option ${x === 'Adulto' ? 'selected' : ''}>${x}</option>`).join('')}</select>
      </div>
      <button class="primario">🍖 Começar</button>
    </form>
    <p class="mudo">No Banquete, cada pergunta respondida em cena vale uma pergunta à Guia sobre o Monstro. Depois das graças, cada feral herda +1 nível em algo em que o Monstro o supere, e a Harmonia volta ao máximo.</p>`;
  }

  function painelBanquete() {
    const b = B();
    if (!b) return formIniciarBanquete();
    const fase = b.fase === 'preparo';
    return `
      <h2 class="titulo-monstro">🍖 O Banquete de ${esc(b.monstro.nome)}</h2>
      <p class="mudo">${esc(b.monstro.estagio || '')} · ${fase ? 'preparando a refeição' : 'graças dadas — hora de herdar'}</p>
      ${blocoConhecido(b)}
      ${fase ? `${pedidosGuia(b)}${formResponder(b)}` : ''}
      ${listaRespostas(b)}
      ${fase ? `
        <div class="cartao-leve">
          <h3>Dar graças</h3>
          <textarea id="bq-prece" rows="2" placeholder="Obrigada por este presente, ${esc(b.monstro.nome)}. Nós o recebemos com amor."></textarea>
          <button class="primario" data-fn="darGracas">Dar graças e comer</button>
          <p class="mudo">Encerra as perguntas. Em branco, usa a Prece de Garra Velha.</p>
        </div>` : `
        <p class="gracas">“${esc(b.gracas?.prece)}” <span class="mudo">— ${esc(b.gracas?.quem)}</span></p>
        ${blocoEscolhas(b)}`}
      ${WF.guia() ? `
        <div class="encerrar">
          <button class="perigo" ${M({ tipo: 'banquete.cancelar' })}>Cancelar</button>
          <button class="primario" ${M({ tipo: 'banquete.concluir' })} ${fase ? 'disabled title="Dê graças antes"' : ''}>Concluir Banquete (Harmonia ao máximo)</button>
        </div>` : ''}`;
  }

  // ---------------------------------------------------------------- registro

  let banqueteAntes = null;

  WF.registrar({
    abas: [
      { chave: 'banquete', nome: 'Banquete', ordem: 15, visivel: () => !!B() || (WF.guia() && !E().combate) },
      { chave: 'cozinha', nome: 'Cozinha', ordem: 40 },
    ],
    paineis: { banquete: painelBanquete, cozinha: painelCozinha },
    // Quando o Banquete começa, todo mundo vai para a aba dele.
    aoRender(e) {
      const ativo = !!e.banquete;
      if (ativo && !banqueteAntes) WF.aba = 'banquete';
      banqueteAntes = ativo;
    },
    topo: (e) => (e.banquete ? `<span class="alvo-topo">🍖 Banquete · ${esc(e.banquete.monstro.nome)}</span>` : ''),
    fn: {
      redesenhar() {
        WF.renderPainel(true);
      },
      addIngrediente() {
        WF.enviar({ tipo: 'despensa.ingrediente', nome: val('ing-nome'), qtd: Number(val('ing-qtd')), efeito: val('ing-efeito') });
        ['ing-nome', 'ing-efeito'].forEach((id) => (document.getElementById(id).value = ''));
      },
      sortearPreparo() {
        const nome = `${PREPARO.metodo[d6()]}, ${PREPARO.textura[d6()]} e ${PREPARO.sabor[d6()]}`;
        document.getElementById('coz-nome').value = nome;
      },
      cozinhar() {
        const e = E();
        const usados = (e.despensa?.ingredientes || []).map((i) => ({ id: i.id, qtd: Number(val(`coz-q-${i.id}`)) || 0 })).filter((u) => u.qtd > 0);
        const comensais = Object.keys(e.ferais).filter((id) => marcado(`coz-c-${id}`));
        WF.enviar({
          tipo: 'cozinha.preparar',
          nome: val('coz-nome'),
          usados,
          efeito: lerEfeito('coz'),
          modo: marcado('coz-modo-guardar') ? 'guardar' : 'servir',
          comensais,
          vinculo: marcado('coz-vinc'),
        });
        document.querySelectorAll('[id^="coz-q-"]').forEach((x) => (x.value = 0));
        document.getElementById('coz-nome').value = '';
      },
      iniciarBanquete(form) {
        const d = new FormData(form);
        WF.enviar({ tipo: 'banquete.iniciar', fonte: d.get('fonte'), modeloId: d.get('modeloId'), estagio: d.get('estagio') });
        WF.irPara('banquete');
      },
      responderBanquete() {
        const tipo = val('bq-tipo') || 'estilo';
        const alvo = tipo === 'estilo' ? val('bq-est') : tipo === 'habilidade' ? val('bq-hab') : val('bq-tra');
        WF.enviar({ tipo: 'banquete.responder', feralId: val('bq-f'), pergunta: Number(val('bq-p')), resposta: val('bq-r'), pedido: { tipo, alvo } });
        document.getElementById('bq-r').value = '';
      },
      darGracas() {
        WF.enviar({ tipo: 'banquete.gracas', texto: val('bq-prece') });
      },
      escolherMutacao(el) {
        const id = el.dataset.id;
        const v = val(`bq-esc-${id}`);
        if (v === 'ceder') return WF.enviar({ tipo: 'banquete.escolher', feralId: id, escolha: 'ceder', destino: val(`bq-ced-${id}`) });
        const [escolha, alvo] = v.split(':');
        WF.enviar({ tipo: 'banquete.escolher', feralId: id, escolha, alvo });
      },
    },
  });
})();
