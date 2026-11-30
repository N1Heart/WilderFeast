// Núcleo do cliente: conexão, estado, utilidades de UI, fichas dos ferais e registro de módulos.
// Os módulos (cacada.js, banquete.js) chamam WF.registrar({...}) para adicionar abas, painéis e funções.
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const M = (obj) => `data-msg="${esc(JSON.stringify(obj))}"`;
  const ESTILOS = ['ligeiro', 'poderoso', 'preciso', 'sagaz'];
  const CORES = ['#d9534f', '#2f8f6a', '#3b6fd1', '#8a4fc7', '#c7771a', '#1f8fa3', '#b8457e', '#5c7a1f'];

  const params = new URLSearchParams(location.search);
  if (params.get('guia')) {
    sessionStorage.setItem('wf.chaveGuia', params.get('guia'));
    history.replaceState(null, '', location.pathname);
  }
  const chaveGuia = sessionStorage.getItem('wf.chaveGuia');

  const WF = (window.WF = {
    $, esc, M, ESTILOS, CORES,
    estado: null,
    aba: null,
    livre: false, // Guia: ignorar custo em Ações
    abertos: new Set(), // <details> abertos
    abas: [], // { chave, nome, ordem, visivel(estado) }
    paineis: {}, // chave -> () => html
    FN: {}, // data-fn -> (el) => void
    blocosFeral: [], // (f) => html, mostrado acima da ficha
    topo: [], // (estado) => html, no cabeçalho
    aoRender: [],
  });

  WF.guia = () => WF.estado?.voce.papel === 'guia';
  WF.eu = () => WF.estado?.voce.jogadorId;
  WF.nomeFeral = (id) => WF.estado.ferais[id]?.nome || '—';
  WF.meusFerais = () => Object.values(WF.estado.ferais).filter((f) => WF.guia() || f.donoId === WF.eu());

  WF.registrar = (mod) => {
    (mod.abas || []).forEach((a) => WF.abas.push(a));
    Object.assign(WF.paineis, mod.paineis || {});
    Object.assign(WF.FN, mod.fn || {});
    if (mod.blocoFeral) WF.blocosFeral.push(mod.blocoFeral);
    if (mod.topo) WF.topo.push(mod.topo);
    if (mod.aoRender) WF.aoRender.push(mod.aoRender);
  };

  // ---------------------------------------------------------------- conexão

  let ws = null;
  function conectar() {
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onopen = () => {
      $('#conexao').className = 'conectado';
      ws.send(JSON.stringify({ tipo: 'ola', chaveGuia, tokenJogador: localStorage.getItem('wf.token') }));
    };
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.tipo === 'estado') {
        WF.estado = m.estado;
        render();
      } else if (m.tipo === 'erro') WF.toast(m.mensagem, 'erro');
      else if (m.tipo === 'entrou') localStorage.setItem('wf.token', m.tokenJogador);
    };
    ws.onclose = (ev) => {
      $('#conexao').className = 'desconectado';
      if (ev.code === 4000) {
        localStorage.removeItem('wf.token');
        WF.toast('A Guia removeu você da mesa.', 'erro');
      }
      setTimeout(conectar, 1500);
    };
  }

  WF.enviar = (msg) => {
    if (WF.guia() && WF.livre && msg.livre === undefined) msg.livre = true;
    if (ws?.readyState === 1) ws.send(JSON.stringify(msg));
    else WF.toast('Sem conexão com o servidor.', 'erro');
  };

  // "$v" = valor do próprio campo; "$#id" = valor de outro campo; "$#id:num" converte para número.
  function resolver(x, valor) {
    if (typeof x === 'string') {
      if (x === '$v') return valor;
      if (x.startsWith('$#')) {
        const e = document.getElementById(x.slice(2));
        return e ? (e.type === 'checkbox' ? e.checked : e.value) : undefined;
      }
      return x;
    }
    if (Array.isArray(x)) return x.map((y) => resolver(y, valor));
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, resolver(v, valor)]));
    return x;
  }
  const enviarDe = (el, valor) => WF.enviar(resolver(JSON.parse(el.dataset.msg), valor));

  // ---------------------------------------------------------------- utilidades de UI

  WF.toast = (texto, tipo = '') => {
    const t = document.createElement('div');
    t.className = `toast ${tipo}`;
    t.textContent = texto;
    $('#toasts').appendChild(t);
    setTimeout(() => t.classList.add('saindo'), 3800);
    setTimeout(() => t.remove(), 4300);
  };

  WF.barra = (v, max, cls = '') =>
    `<div class="barra ${cls}"><div style="width:${Math.max(0, Math.min(100, (100 * v) / Math.max(1, max)))}%"></div><span>${v}/${max}</span></div>`;

  WF.vigorMax = (c) => Math.max(1, c.vigorMax + (c.condicoes?.Descansado || 0) - (c.condicoes?.Fadigado || 0));

  WF.descreverEfeito = (e) => {
    if (!e || e.tipo === 'nenhum') return 'sem efeito';
    switch (e.tipo) {
      case 'estilo': return `+${e.valor} ${e.alvo.toUpperCase()}`;
      case 'habilidade': return `+${e.valor} ${e.alvo}`;
      case 'traco': return `${e.alvo}${e.valor > 1 ? ' ' + e.valor : ''}`;
      case 'condicao+': return `recebe ${e.alvo} ${e.valor}`;
      case 'condicao-': return `remove ${e.valor} de ${e.alvo}`;
      case 'durabilidade': return `+${e.valor} Durabilidade`;
      default: return e.texto || 'efeito especial';
    }
  };

  WF.blocoCondicoes = (criatura, base) => {
    const max = WF.estado.regras.condicoes;
    const chips = Object.entries(criatura.condicoes || {})
      .map(([c, n]) => `
        <span class="chip cond-${c.toLowerCase()}">
          ${base ? `<button ${M({ ...base, cond: c, delta: -1 })}>−</button>` : ''}
          ${c}${max[c] > 1 ? ` ${n}` : ''}
          ${base && n < max[c] ? `<button ${M({ ...base, cond: c, delta: 1 })}>+</button>` : ''}
        </span>`)
      .join('');
    const add = base
      ? `<select class="add-cond" ${M({ ...base, cond: '$v', delta: 1 })}>
           <option value="">+ Condição</option>
           ${Object.keys(max).filter((c) => !criatura.condicoes?.[c]).map((c) => `<option>${c}</option>`).join('')}
         </select>`
      : '';
    return `<div class="condicoes">${chips || (base ? '' : '<span class="mudo">nenhuma</span>')}${add}</div>`;
  };

  // Ficha completa de um feral.
  WF.fichaFeral = (f, { editavel }) => {
    const id = f.id;
    const up = (patch) => M({ tipo: 'feral.atualizar', id, patch });
    const dis = editavel ? '' : 'disabled';
    const u = f.utensilio;
    const ferido = f.condicoes?.Ferido || 0;
    const buff = f.refeicao?.efeito;
    const bonusEstilo = (k) => (buff?.tipo === 'estilo' && buff.alvo === k ? buff.valor : 0);
    return `
    <div class="ficha ${f.morto ? 'morto' : ''}" style="--cor:${esc(f.cor)}">
      <div class="ficha-topo">
        <input type="color" value="${esc(f.cor)}" ${up({ cor: '$v' })} ${dis} title="Cor do token" />
        <input id="nome-${id}" class="nome" value="${esc(f.nome)}" ${up({ nome: '$v' })} ${dis} />
      </div>
      ${f.morto ? `<p class="alerta">☠ ${esc(f.nome)} morreu.${WF.guia() ? ` <button ${up({ morto: false })}>Desfazer</button>` : ''}</p>` : ''}
      ${ferido >= 3 && !f.morto ? `
        <div class="ferido3">
          <b>Ferido 3.</b>
          <label class="check"><input type="radio" name="fb-${id}" ${!f.forcandoBarra ? 'checked' : ''} ${up({ forcandoBarra: false })} ${dis}/> Permanecer caído(a)</label>
          <label class="check"><input type="radio" name="fb-${id}" ${f.forcandoBarra ? 'checked' : ''} ${up({ forcandoBarra: true })} ${dis}/> Forçar a barra (age, mas o próximo Dano mata)</label>
        </div>` : ''}

      <div class="campo-vigor">
        <label>Vigor</label>
        ${WF.barra(f.vigor, WF.vigorMax(f), ferido ? 'ferido' : '')}
        <input id="vig-${id}" type="number" value="${f.vigor}" ${up({ vigor: '$v' })} ${dis} />
        / <input id="vigm-${id}" type="number" value="${f.vigorMax}" ${up({ vigorMax: '$v' })} ${dis} />
      </div>
      ${editavel ? `
      <div class="linha-dano">
        <input id="qtd-${id}" type="number" min="0" value="5" title="Valor" />
        <button ${M({ tipo: 'feral.vigor', id, op: 'dano', valor: `$#qtd-${id}` })} title="Exposto dobra, Guarda reduz à metade">Dano</button>
        <button ${M({ tipo: 'feral.vigor', id, op: 'dano', valor: `$#qtd-${id}`, parte: 'utensilio' })}>Dano à Parte</button>
        <button ${M({ tipo: 'feral.vigor', id, op: 'gastar', valor: `$#qtd-${id}` })} title="Gastar Vigor (o excedente é pago depois de ficar Ferido)">Gastar</button>
        <button ${M({ tipo: 'feral.vigor', id, op: 'curar', valor: `$#qtd-${id}` })}>Curar</button>
      </div>` : ''}
      ${buff ? `<div class="refeicao">🍲 <b>${esc(f.refeicao.origem)}</b>: ${esc(WF.descreverEfeito(buff))} <span class="mudo">(até a próxima refeição)</span>
        ${editavel ? `<button class="mini-btn" ${up({ limparRefeicao: true })} title="Encerrar efeito">×</button>` : ''}</div>` : ''}

      <label>Utensílio</label>
      <div class="utensilio">
        <select ${M({ tipo: 'feral.atualizar', id, patch: { utensilio: { tipo: '$v' } } })} ${dis}>
          ${WF.estado.regras.utensilios.map((x) => `<option ${x === u.tipo ? 'selected' : ''}>${x}</option>`).join('')}
        </select>
        <label class="check"><input type="checkbox" ${u.queimado ? 'checked' : ''} ${M({ tipo: 'feral.atualizar', id, patch: { utensilio: { queimado: '$v' } } })} ${dis}/> Queimado</label>
        ${u.dur <= 0 ? '<span class="quebrado" title="Alcance volta a 1 e causa metade do Dano">QUEBRADO</span>' : ''}
      </div>
      <div class="utensilio">
        <span class="mini">Durabilidade</span>
        <input id="ud-${id}" type="number" value="${u.dur}" ${M({ tipo: 'feral.atualizar', id, patch: { utensilio: { dur: '$v' } } })} ${dis} />/
        <input id="udm-${id}" type="number" value="${u.durMax}" ${M({ tipo: 'feral.atualizar', id, patch: { utensilio: { durMax: '$v' } } })} ${dis} />
        <span class="mini">Alcance</span>
        <input id="ua-${id}" type="number" min="0" max="4" value="${u.alcance}" ${M({ tipo: 'feral.atualizar', id, patch: { utensilio: { alcance: '$v' } } })} ${dis} />
      </div>

      <div class="estilos">
        ${ESTILOS.map((k) => `
          <label>${k.toUpperCase()}${bonusEstilo(k) ? ` <span class="bonus">+${bonusEstilo(k)}</span>` : ''}<input id="est-${k}-${id}" type="number" min="1" max="6" value="${f.estilos[k]}"
            ${M({ tipo: 'feral.atualizar', id, patch: { estilos: { [k]: '$v' } } })} ${dis} /></label>`).join('')}
      </div>

      <label>Condições</label>
      ${WF.blocoCondicoes(f, editavel ? { tipo: 'feral.condicao', id } : null)}

      <details data-chave="txt-${id}">
        <summary>Habilidades, Traços e notas</summary>
        <label>Habilidades</label>
        <textarea id="hab-${id}" rows="2" placeholder="GOLPEAR +1, ESTUDAR +1…" ${up({ habilidades: '$v' })} ${dis}>${esc(f.habilidades)}</textarea>
        <label>Traços e Técnicas (um por linha)</label>
        <textarea id="tra-${id}" rows="4" ${up({ tracos: '$v' })} ${dis}>${esc(f.tracos)}</textarea>
        <label>Notas</label>
        <textarea id="not-${id}" rows="2" ${up({ notas: '$v' })} ${dis}>${esc(f.notas)}</textarea>
      </details>
    </div>`;
  };

  WF.formNovoFeral = (paraGuia) => `
    <form class="novo-feral cartao-leve" data-fn="criarFeral">
      <h3>${paraGuia ? 'Novo feral' : 'Crie seu feral'}</h3>
      <input name="nome" placeholder="Nome" maxlength="40" required />
      <div class="linha">
        <select name="utensilio">${WF.estado.regras.utensilios.map((u) => `<option>${u}</option>`).join('')}</select>
        <input name="cor" type="color" value="${CORES[Math.floor(Math.random() * CORES.length)]}" />
      </div>
      <div class="estilos">
        ${ESTILOS.map((k, i) => `<label>${k.toUpperCase()}<input name="${k}" type="number" min="1" max="5" value="${[3, 2, 1, 1][i]}" /></label>`).join('')}
      </div>
      <p class="mudo">Um Estilo em 3, outro em 2 e o resto em 1, conforme o Utensílio. Vigor começa em 20 e o Utensílio com 20 de Durabilidade.</p>
      ${paraGuia ? `<select name="donoId"><option value="">(sem jogador)</option>${WF.estado.jogadores.map((j) => `<option value="${j.id}">${esc(j.nome)}</option>`).join('')}</select>` : ''}
      <button class="primario">Criar</button>
    </form>`;

  // ---------------------------------------------------------------- painéis do núcleo

  function painelMeuFeral() {
    const meus = Object.values(WF.estado.ferais).filter((f) => f.donoId === WF.eu());
    if (!meus.length) return WF.formNovoFeral(false);
    return meus.map((f) => WF.blocosFeral.map((b) => b(f)).join('') + WF.fichaFeral(f, { editavel: true })).join('<hr/>');
  }

  function painelMatilha() {
    const lista = Object.values(WF.estado.ferais);
    if (!lista.length) return '<p class="mudo">Ninguém criou feral ainda.</p>';
    const c = WF.estado.combate;
    return lista
      .map((f) => {
        const dono = WF.estado.jogadores.find((j) => j.id === f.donoId);
        const t = c?.tokens[f.id];
        return `
        <div class="resumo ${f.morto ? 'morto' : ''}" style="--cor:${esc(f.cor)}">
          <div class="resumo-topo"><b>${f.morto ? '☠ ' : ''}${esc(f.nome)}</b> <span class="mudo">${esc(f.utensilio.tipo)} · ${esc(dono?.nome || 'sem jogador')}</span>
          ${t ? `<span class="pos">${t.distancia} Pern. · ${esc(t.terreno)}</span>` : ''}</div>
          ${WF.barra(f.vigor, WF.vigorMax(f), f.condicoes?.Ferido ? 'ferido' : '')}
          ${f.refeicao ? `<div class="refeicao mini">🍲 ${esc(WF.descreverEfeito(f.refeicao.efeito))}</div>` : ''}
          ${WF.blocoCondicoes(f, null)}
        </div>`;
      })
      .join('');
  }

  function painelFeraisGuia() {
    const c = WF.estado.combate;
    return (
      Object.values(WF.estado.ferais)
        .map((f) => {
          const naCacada = c?.tokens[f.id];
          return `
        <details class="feral-guia" data-chave="fg-${f.id}" style="--cor:${esc(f.cor)}">
          <summary>
            <b>${f.morto ? '☠ ' : ''}${esc(f.nome)}</b>
            <span class="mudo">${f.vigor}/${f.vigorMax}${f.condicoes?.Ferido ? ` · Ferido ${f.condicoes.Ferido}` : ''}${naCacada ? ` · ${naCacada.distancia} Pern.` : ''}</span>
          </summary>
          <div class="linha">
            <span class="mini">Jogador</span>
            <select ${M({ tipo: 'feral.dono', id: f.id, donoId: '$v' })}>
              <option value="">(sem jogador)</option>
              ${WF.estado.jogadores.map((j) => `<option value="${j.id}" ${j.id === f.donoId ? 'selected' : ''}>${esc(j.nome)}</option>`).join('')}
            </select>
            ${c ? (naCacada ? `<button ${M({ tipo: 'combate.sair', id: f.id })}>Tirar da Caçada</button>` : `<button ${M({ tipo: 'combate.entrar', id: f.id, distancia: 4 })}>Pôr na Caçada</button>`) : ''}
            <button class="perigo" data-fn="excluirFeral" data-id="${f.id}">Excluir</button>
          </div>
          ${WF.blocosFeral.map((b) => b(f)).join('')}
          ${WF.fichaFeral(f, { editavel: true })}
        </details>`;
        })
        .join('') + WF.formNovoFeral(true)
    );
  }

  function painelMesa() {
    const e = WF.estado;
    return `
      <h3>Harmonia</h3>
      <div class="linha">
        <button ${M({ tipo: 'harmonia.set', valor: e.harmonia - 1 })}>−</button>
        <b class="harmonia-grande">${e.harmonia}</b> / <input id="h-max" type="number" min="0" value="${e.harmoniaMax}" ${M({ tipo: 'harmonia.set', max: '$v' })} />
        <button ${M({ tipo: 'harmonia.set', valor: e.harmonia + 1 })}>+</button>
      </div>
      <h3>Jogadores</h3>
      ${e.jogadores.map((j) => `
        <div class="linha jogador">
          <span class="dot ${j.online ? 'on' : ''}"></span> ${esc(j.nome)}
          <span class="mudo">${Object.values(e.ferais).filter((f) => f.donoId === j.id).map((f) => esc(f.nome)).join(', ') || 'sem feral'}</span>
          <button class="perigo" data-fn="removerJogador" data-id="${j.id}">Remover</button>
        </div>`).join('') || '<p class="mudo">Ninguém entrou ainda. Mande o endereço que aparece no terminal (sem o ?guia=…).</p>'}
      <h3>Para os jogadores</h3>
      <p class="mudo">Eles entram por <code>http://SEU-IP:${location.port || 80}/</code> na mesma rede. Pela internet, use um túnel (ngrok, Cloudflare Tunnel, Tailscale…).</p>`;
  }

  WF.registrar({
    abas: [
      { chave: 'feral', nome: 'Meu feral', ordem: 10, visivel: () => !WF.guia() },
      { chave: 'matilha', nome: 'Matilha', ordem: 20, visivel: () => !WF.guia() },
      { chave: 'ferais', nome: 'Ferais', ordem: 20, visivel: () => WF.guia() },
      { chave: 'mesa', nome: 'Mesa', ordem: 90, visivel: () => WF.guia() },
    ],
    paineis: { feral: painelMeuFeral, matilha: painelMatilha, ferais: painelFeraisGuia, mesa: painelMesa },
    fn: {
      livre(el) {
        WF.livre = el.checked;
      },
      criarFeral(form) {
        const d = new FormData(form);
        WF.enviar({
          tipo: 'feral.criar',
          nome: d.get('nome'),
          utensilio: d.get('utensilio'),
          cor: d.get('cor'),
          donoId: d.get('donoId') || undefined,
          estilos: Object.fromEntries(ESTILOS.map((k) => [k, Number(d.get(k))])),
        });
        form.reset();
      },
      excluirFeral(el) {
        if (confirm(`Excluir ${WF.nomeFeral(el.dataset.id)}?`)) WF.enviar({ tipo: 'feral.excluir', id: el.dataset.id });
      },
      removerJogador(el) {
        if (confirm('Remover este jogador da mesa?')) WF.enviar({ tipo: 'jogador.remover', id: el.dataset.id });
      },
    },
  });

  // ---------------------------------------------------------------- render

  let pendente = false;

  function render() {
    const e = WF.estado;
    if (!e) return;
    $('#entrada').classList.toggle('oculto', !!e.voce.papel);
    if (!e.voce.papel) setTimeout(() => $('#nome-jogador')?.focus(), 50);
    document.body.classList.toggle('modo-guia', WF.guia());
    renderTopo();
    WF.aoRender.forEach((fn) => fn(e));
    renderAbas();
    WF.renderPainel();
    renderLog();
  }
  WF.render = render;

  function renderTopo() {
    const e = WF.estado;
    const pips = Array.from({ length: e.harmoniaMax }, (_, i) => `<i class="${i < e.harmonia ? 'on' : ''}"></i>`).join('');
    const online = e.jogadores.filter((j) => j.online).length;
    $('#topo-info').innerHTML = `
      <span class="harmonia" title="Harmonia">Harmonia <b class="pips">${pips}</b></span>
      ${WF.topo.map((fn) => fn(e)).join('')}
      <span class="papel">${WF.guia() ? 'Guia' : esc(e.jogadores.find((j) => j.id === WF.eu())?.nome || '')} · ${online} jogador(es) on-line</span>`;
  }

  function abasVisiveis() {
    return WF.abas.filter((a) => !a.visivel || a.visivel(WF.estado)).sort((a, b) => a.ordem - b.ordem);
  }
  function renderAbas() {
    const lista = abasVisiveis();
    if (!lista.some((a) => a.chave === WF.aba)) WF.aba = lista[0]?.chave;
    $('#abas').innerHTML = lista.map((a) => `<button data-aba="${a.chave}" class="${a.chave === WF.aba ? 'ativa' : ''}">${a.nome}</button>`).join('');
  }
  WF.irPara = (aba) => {
    WF.aba = aba;
    renderAbas();
    WF.renderPainel(true);
  };

  // Re-render do painel preservando foco; adia se alguém está digitando.
  WF.renderPainel = (forcar = false) => {
    const painel = $('#painel');
    const ativo = document.activeElement;
    const dentro = ativo && painel.contains(ativo) && /INPUT|TEXTAREA/.test(ativo.tagName) && !['checkbox', 'radio'].includes(ativo.type);
    if (!forcar && dentro && ativo.value !== ativo.defaultValue && !ativo.dataset.ed && !ativo.dataset.local) {
      pendente = true;
      return;
    }
    pendente = false;
    // Guarda o que foi digitado em campos locais (sem data-msg) para não perder ao redesenhar.
    const locais = {};
    painel.querySelectorAll('input[id]:not([data-msg]), textarea[id]:not([data-msg]), select[id]:not([data-msg])').forEach((x) => {
      locais[x.id] = ['checkbox', 'radio'].includes(x.type) ? x.checked : x.value;
    });
    const chave = ativo && painel.contains(ativo) ? ativo.id || ativo.dataset.ed : null;
    const sel = dentro ? [ativo.selectionStart, ativo.selectionEnd] : null;
    const scroll = painel.scrollTop;
    const fn = WF.paineis[WF.aba];
    painel.innerHTML = fn ? fn() : '';
    for (const [id, v] of Object.entries(locais)) {
      const x = document.getElementById(id);
      if (x && !x.dataset.msg && !x.dataset.fixo) {
        if (['checkbox', 'radio'].includes(x.type)) x.checked = v;
        else if (x.tagName === 'SELECT') {
          if ([...x.options].some((o) => o.value === v)) x.value = v;
        } else x.value = v;
      }
    }
    painel.scrollTop = scroll;
    painel.querySelectorAll('details[data-chave]').forEach((d) => {
      d.open = WF.abertos.has(d.dataset.chave);
    });
    if (chave) {
      const novo = document.getElementById(chave) || painel.querySelector(`[data-ed="${CSS.escape(chave)}"]`);
      if (novo) {
        novo.focus();
        if (sel && novo.setSelectionRange && novo.type !== 'number') try { novo.setSelectionRange(...sel); } catch {}
      }
    }
  };

  let ultimoLog = 0;
  function renderLog() {
    const box = $('#log');
    const noFim = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = WF.estado.log
      .map((l) => {
        const h = new Date(l.t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
        return `<div class="l-${l.tipo}"><time>${h}</time>${esc(l.texto)}</div>`;
      })
      .join('');
    const ult = WF.estado.log.at(-1)?.t || 0;
    if (noFim || ult !== ultimoLog) box.scrollTop = box.scrollHeight;
    ultimoLog = ult;
  }

  // ---------------------------------------------------------------- eventos

  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-aba]');
    if (a) return WF.irPara(a.dataset.aba);
    const f = e.target.closest('button[data-fn]');
    if (f) {
      e.preventDefault();
      return WF.FN[f.dataset.fn](f);
    }
    const b = e.target.closest('button[data-msg], svg[data-msg]');
    if (b) {
      e.preventDefault();
      enviarDe(b);
    }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.fn && (el.tagName === 'INPUT' || el.tagName === 'SELECT')) return WF.FN[el.dataset.fn](el);
    if (el.dataset.msg && /INPUT|SELECT|TEXTAREA/.test(el.tagName)) {
      if (el.tagName === 'SELECT' && el.value === '' && el.classList.contains('add-cond')) return;
      if (el.type === 'radio' && !el.checked) return;
      el.defaultValue = el.value;
      enviarDe(el, el.type === 'checkbox' ? el.checked : el.value);
    }
  });

  document.addEventListener('submit', (e) => {
    const form = e.target;
    if (form.dataset.fn) {
      e.preventDefault();
      WF.FN[form.dataset.fn](form);
    }
  });

  document.addEventListener('toggle', (e) => {
    const d = e.target;
    if (d.dataset?.chave) d.open ? WF.abertos.add(d.dataset.chave) : WF.abertos.delete(d.dataset.chave);
  }, true);

  WF.iniciar = () => {
    $('#painel').addEventListener('focusout', () => setTimeout(() => pendente && WF.renderPainel(), 0));
    $('#form-entrada').addEventListener('submit', (e) => {
      e.preventDefault();
      const nome = $('#nome-jogador').value.trim();
      if (nome) WF.enviar({ tipo: 'entrar', nome });
    });
    $('#chat').addEventListener('submit', (e) => {
      e.preventDefault();
      const i = $('#chat-texto');
      if (i.value.trim()) WF.enviar({ tipo: 'log.msg', texto: i.value });
      i.value = '';
    });
    conectar();
  };
})();
