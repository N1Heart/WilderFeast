// Módulo A TRILHA (cap. 4) + Desafios e Temporizadores (cap. 3, p. 48).
// Temporizadores (N-Tiques) e Desafios (VA) servem para qualquer fase; a rodada de viagem usa os dois.

module.exports = function trilha(H, api) {
  const { R, estado, log, recusa, uid } = api;

  if (!estado.temporizadores) estado.temporizadores = [];
  if (!estado.desafios) estado.desafios = [];
  if (!estado.trilha) {
    estado.trilha = { regiao: '', areaAtual: null, areas: [], monstro: null, rodada: null, rodadasFeitas: 0 };
  }

  const T = () => estado.trilha;
  const texto = (s, n = 200) => String(s ?? '').trim().slice(0, n);
  const ESTILOS = R.ESTILOS;

  // Tabelas de Eventos (p. 59–60), resumidas.
  const EVENTOS = {
    pacifico: [
      null,
      { nome: 'Olhem a Vista', dica: 'A Guia diz O QUE é o espetáculo; a matilha decide quando seguir. Se alguém acrescentar um detalhe memorável, cada feral recupera 1 de Vigor.' },
      { nome: 'Olhem a Vista', dica: 'A Guia diz O QUE é o espetáculo; a matilha decide quando seguir. Se alguém acrescentar um detalhe memorável, cada feral recupera 1 de Vigor.' },
      { nome: 'Caminhar e Conversar', dica: 'A Guia diz ONDE estão; a matilha decide QUEM conversa e POR QUÊ. Os dois ferais da conversa recuperam 1 de Vigor.' },
      { nome: 'Caminhar e Conversar', dica: 'A Guia diz ONDE estão; a matilha decide QUEM conversa e POR QUÊ. Os dois ferais da conversa recuperam 1 de Vigor.' },
      { nome: 'Rostos Amigáveis', dica: 'A Guia diz QUEM aparece e O QUE oferecem; a matilha decide COMO reagir. Pode render informação, Ingredientes ou Vantagem.' },
      { nome: 'Rostos Amigáveis', dica: 'A Guia diz QUEM aparece e O QUE oferecem; a matilha decide COMO reagir. Pode render informação, Ingredientes ou Vantagem.' },
    ],
    perigoso: [
      null,
      { nome: 'Local Selvagem', dica: 'Lugar sem passagem humana. Quem não virar o bicho para resolver falha automaticamente (e virar o bicho não custa Harmonia se falhar).' },
      { nome: 'Clima Severo', dica: 'Desafio VA 10 se esperarem passar, ou VA 30 se seguirem mesmo assim — nesse caso, Desvantagem em PROCURAR e ATRAVESSAR na próxima rodada.' },
      { nome: 'Terreno Difícil', dica: 'Retome o Desafio de viagem com o mesmo total e VA; agora vale qualquer HABILIDADE, menos ATRAVESSAR.' },
      { nome: 'Encruzilhada', dica: 'Escolha entre rotas; a escolhida restringe a próxima rodada (só trilhar com Comunidade hostil, sem Forragear/Acampar, ou um ESTILO obrigatório para Viajar).' },
      { nome: 'Monstro Ferido', dica: 'Um monstro precisa de ajuda e ajudar é difícil. Abandoná-lo custa 1 de Harmonia.' },
      { nome: 'Encontro Hostil', dica: 'Desafio VA 10; cada Teste que falhar causa 1d8 (humanos) ou 1d20 (monstros) de Dano.' },
    ],
  };

  // ------------------------------------------------------------ Temporizadores

  const relogio = (id) => estado.temporizadores.find((t) => t.id === id) || recusa('Temporizador não encontrado.');

  function marcar(t, delta, motivo = '') {
    t.marcados += delta;
    if (t.marcados < 0) t.marcados = 0;
    while (t.marcados >= t.segmentos) {
      log(`⏰ ${t.nome} (${t.segmentos}-Tiques) completou${motivo ? ` — ${motivo}` : ''}!`, 'tempo');
      // Desafios presos a este Temporizador falham se ainda estiverem abertos.
      for (const d of estado.desafios) {
        if (d.temporizadorId === t.id && d.status === 'aberto') {
          d.status = 'falhou';
          log(`Desafio “${d.nome}” não foi superado a tempo: ${d.total}/${d.va}.`, 'tempo');
        }
      }
      if (t.ciclico) {
        t.marcados -= t.segmentos;
        t.ciclos += 1;
      } else {
        t.marcados = t.segmentos;
        break;
      }
    }
  }

  H['tempo.criar'] = (ctx, { nome, segmentos, secreto, viagem, ciclico }) => {
    api.exigirGuia(ctx);
    const n = Math.max(2, Math.min(24, Math.floor(Number(segmentos) || 4)));
    const t = { id: uid(3), nome: texto(nome, 60) || `${n}-Tiques`, segmentos: n, marcados: 0, ciclos: 0, secreto: !!secreto, viagem: !!viagem, ciclico: !!ciclico };
    estado.temporizadores.push(t);
    if (!t.secreto) log(`Temporizador: ${t.nome} (${n}-Tiques).`, 'tempo');
  };

  H['tempo.marcar'] = (ctx, { id, delta }) => {
    api.exigirGuia(ctx);
    const t = relogio(id);
    const d = Math.floor(Number(delta) || 1);
    marcar(t, d);
    if (!t.secreto) log(`${t.nome}: ${t.marcados}/${t.segmentos}.`, 'tempo');
  };

  H['tempo.atualizar'] = (ctx, { id, patch = {} }) => {
    api.exigirGuia(ctx);
    const t = relogio(id);
    if (patch.nome !== undefined) t.nome = texto(patch.nome, 60) || t.nome;
    for (const k of ['secreto', 'viagem', 'ciclico']) if (patch[k] !== undefined) t[k] = !!patch[k];
    if (patch.zerar) {
      t.marcados = 0;
      t.ciclos = 0;
    }
  };

  H['tempo.excluir'] = (ctx, { id }) => {
    api.exigirGuia(ctx);
    estado.temporizadores = estado.temporizadores.filter((t) => t.id !== id);
    for (const d of estado.desafios) if (d.temporizadorId === id) d.temporizadorId = null;
  };

  // ------------------------------------------------------------ Desafios

  const desafio = (id) => estado.desafios.find((d) => d.id === id) || recusa('Desafio não encontrado.');

  function novoDesafio({ nome, va, temporizadorId = null, tiquePorTeste = false, viagem = false, habilidade = '' }) {
    const d = {
      id: uid(3),
      nome: texto(nome, 80) || 'Desafio',
      va: Math.max(1, Math.floor(Number(va) || 10)),
      total: 0,
      testes: [],
      temporizadorId: temporizadorId || null,
      tiquePorTeste: !!tiquePorTeste,
      viagem,
      habilidade: texto(habilidade, 30).toUpperCase(),
      status: 'aberto',
    };
    estado.desafios.push(d);
    return d;
  }

  H['desafio.criar'] = (ctx, msg) => {
    api.exigirGuia(ctx);
    if (msg.temporizadorId) relogio(msg.temporizadorId);
    const d = novoDesafio(msg);
    log(`Desafio: ${d.nome} (VA ${d.va}).`, 'tempo');
  };

  // Um Teste dentro de um Desafio: se passar, soma o [A] ao total (p. 47).
  H['desafio.teste'] = (ctx, { id, feralId, estilo, habilidade, passou, A }) => {
    const f = api.exigirControle(ctx, feralId);
    const d = desafio(id);
    if (d.status !== 'aberto') recusa('Esse Desafio já terminou.');
    const est = String(estilo || '').toLowerCase();
    if (!ESTILOS.includes(est)) recusa('Escolha o ESTILO do Teste.');
    if (d.viagem && d.testes.some((t) => t.feralId === feralId && !t.extra)) recusa(`${f.nome} já fez seu ATRAVESSAR nesta rodada.`);
    const a = passou ? Math.max(0, Math.floor(Number(A) || 0)) : 0;
    const hab = texto(habilidade, 30).toUpperCase() || d.habilidade || '';
    d.testes.push({ feralId, estilo: est, habilidade: hab, passou: !!passou, A: a, extra: !!d.reaberto });
    d.total += a;
    log(`${f.nome} — ${hab ? hab + ' ' : ''}${est.toUpperCase()} em “${d.nome}”: ${passou ? `passou, +${a}` : 'falhou'} (${d.total}/${d.va}).`, 'tempo');
    if (d.tiquePorTeste && d.temporizadorId) {
      const t = estado.temporizadores.find((x) => x.id === d.temporizadorId);
      if (t) marcar(t, 1, `Teste em “${d.nome}”`);
    }
    if (d.status === 'aberto' && d.total >= d.va && !d.viagem) {
      d.status = 'superado';
      log(`✔ Desafio “${d.nome}” superado (${d.total}/${d.va})!`, 'tempo');
    }
  };

  H['desafio.ajustar'] = (ctx, { id, total, va, status, nome }) => {
    api.exigirGuia(ctx);
    const d = desafio(id);
    if (total !== undefined) d.total = Math.max(0, Math.floor(Number(total) || 0));
    if (va !== undefined) d.va = Math.max(1, Math.floor(Number(va) || 1));
    if (nome !== undefined) d.nome = texto(nome, 80) || d.nome;
    if (status && ['aberto', 'superado', 'falhou'].includes(status)) {
      d.status = status;
      if (status !== 'aberto') log(`Desafio “${d.nome}” ${status === 'superado' ? 'superado' : 'fracassou'} (${d.total}/${d.va}).`, 'tempo');
    }
  };

  H['desafio.excluir'] = (ctx, { id }) => {
    api.exigirGuia(ctx);
    estado.desafios = estado.desafios.filter((d) => d.id !== id);
    if (T().rodada?.desafioId === id) T().rodada.desafioId = null;
  };

  H['desafio.limpar'] = (ctx) => {
    api.exigirGuia(ctx);
    const emUso = T().rodada?.desafioId;
    estado.desafios = estado.desafios.filter((d) => d.status === 'aberto' || d.id === emUso);
  };

  // ------------------------------------------------------------ Região, Áreas e Rastros

  const area = (id) => T().areas.find((a) => a.id === id) || recusa('Área não encontrada.');
  const nomeArea = (id) => T().areas.find((a) => a.id === id)?.nome || '?';

  H['trilha.regiao'] = (ctx, { nome }) => {
    api.exigirGuia(ctx);
    T().regiao = texto(nome, 80);
  };

  H['trilha.area'] = (ctx, { id, nome, tamanho, rotas, notas, excluir }) => {
    api.exigirGuia(ctx);
    if (excluir) {
      area(id);
      T().areas = T().areas.filter((a) => a.id !== id);
      if (T().areaAtual === id) T().areaAtual = null;
      if (T().monstro?.areaId === id) T().monstro.areaId = null;
      return;
    }
    let a = id && T().areas.find((x) => x.id === id);
    if (!a) {
      nome = texto(nome, 60);
      if (!nome) recusa('Dê um nome à Área.');
      a = { id: uid(3), nome, tamanho: 'normal', rotas: '', notas: '', forragear: [], viajar: [], ingredientes: [], rastros: null };
      T().areas.push(a);
      if (!T().areaAtual) T().areaAtual = a.id;
      return;
    }
    if (nome !== undefined) a.nome = texto(nome, 60) || a.nome;
    if (tamanho !== undefined && ['normal', 'grande', 'pequena'].includes(tamanho)) a.tamanho = tamanho;
    if (rotas !== undefined) a.rotas = texto(rotas, 300);
    if (notas !== undefined) a.notas = texto(notas, 2000);
  };

  // Trilhar: a matilha aprende permanentemente um ESTILO para Forragear ou Viajar na Área (p. 56).
  H['trilha.aprender'] = (ctx, { areaId, lista: tipo, estilo, valor }) => {
    api.exigirGuia(ctx);
    const a = area(areaId);
    if (!['forragear', 'viajar'].includes(tipo)) recusa('Forragear ou Viajar?');
    const e = String(estilo).toLowerCase();
    if (!ESTILOS.includes(e)) recusa('ESTILO inválido.');
    const lista = a[tipo];
    const tem = lista.includes(e);
    if (valor && !tem) {
      lista.push(e);
      log(`A matilha aprendeu a ${tipo === 'forragear' ? 'Forragear' : 'Viajar'} em ${a.nome} usando ${e.toUpperCase()}.`, 'trilha');
    }
    if (!valor && tem) a[tipo] = lista.filter((x) => x !== e);
  };

  H['trilha.ingrediente'] = (ctx, { areaId, idx, nome, estilo, efeito, remover }) => {
    api.exigirGuia(ctx);
    const a = area(areaId);
    if (remover) {
      a.ingredientes.splice(Number(idx), 1);
      return;
    }
    nome = texto(nome, 60);
    const e = String(estilo).toLowerCase();
    if (!nome || !ESTILOS.includes(e)) recusa('Ingrediente precisa de nome e ESTILO de colheita.');
    a.ingredientes.push({ nome, estilo: e, efeito: texto(efeito, 300) });
  };

  // Rastros (p. 54): direção + Fresco/Antigo. Ficam ocultos até a matilha descobrir.
  H['trilha.rastros'] = (ctx, { areaId, tempo, direcao, descoberto }) => {
    api.exigirGuia(ctx);
    const a = area(areaId);
    if (!tempo) {
      a.rastros = null;
      return;
    }
    if (!['Fresco', 'Antigo'].includes(tempo)) recusa('Rastros são Frescos ou Antigos.');
    a.rastros = { tempo, direcao: direcao || null, descoberto: !!descoberto };
    if (descoberto) {
      log(`Rastros ${tempo === 'Fresco' ? 'Frescos' : 'Antigos'} em ${a.nome}, apontando para ${nomeArea(direcao)}. ${
        tempo === 'Fresco' ? 'Cada feral pode fazer uma pergunta à Guia sobre o Monstro.' : 'A Guia revela um fato sobre o Monstro.'
      }`, 'trilha');
    }
  };

  H['trilha.monstro'] = (ctx, { areaId, nome }) => {
    api.exigirGuia(ctx);
    if (!areaId) {
      T().monstro = null;
      return;
    }
    area(areaId);
    T().monstro = { areaId, nome: texto(nome, 60) || T().monstro?.nome || 'Monstro' };
    checarEncontro();
  };

  // Monstro muda de Área (p. 55): Antigos somem, Frescos envelhecem, novos Frescos na Área que ele deixa.
  H['trilha.moverMonstro'] = (ctx, { paraId }) => {
    api.exigirGuia(ctx);
    const m = T().monstro || recusa('Defina onde o Monstro está primeiro.');
    const para = area(paraId);
    for (const a of T().areas) {
      if (!a.rastros) continue;
      if (a.rastros.tempo === 'Antigo') a.rastros = null;
      else if (a.rastros.tempo === 'Fresco') a.rastros.tempo = 'Antigo';
    }
    if (m.areaId) {
      const origem = area(m.areaId);
      origem.rastros = { tempo: 'Fresco', direcao: para.id, descoberto: false };
    }
    m.areaId = para.id;
    log('Em algum lugar da Região, o Monstro se moveu…', 'trilha');
    checarEncontro();
  };

  H['trilha.irPara'] = (ctx, { areaId }) => {
    api.exigirGuia(ctx);
    const a = area(areaId);
    T().areaAtual = a.id;
    log(`A matilha chega em ${a.nome}.`, 'trilha');
    checarEncontro();
  };

  function checarEncontro() {
    const t = T();
    if (t.monstro?.areaId && t.monstro.areaId === t.areaAtual && !estado.combate) {
      const rastros = t.areas.some((a) => a.rastros?.descoberto);
      log(`${t.monstro.nome} está em ${nomeArea(t.areaAtual)} — A Caçada começa! (${rastros ? 'a matilha seguiu Rastros: iniciativa da matilha' : 'sem Rastros: o Monstro tem a iniciativa'})`, 'combate');
    }
  }

  // ------------------------------------------------------------ Rodada de viagem (p. 55–59)

  const rodada = () => T().rodada || recusa('Comece uma rodada de viagem primeiro.');
  const feraisAtivos = () => Object.values(estado.ferais).filter((f) => !f.morto);

  H['viagem.iniciar'] = (ctx) => {
    api.exigirGuia(ctx);
    if (T().rodada) recusa('Já há uma rodada de viagem em andamento.');
    if (!T().areaAtual) recusa('Defina a Área atual da matilha.');
    T().rodada = { n: T().rodadasFeitas + 1, etapa: 'trilhar', colheu: false, forrageou: {}, acampou: false, desafioId: null, evento: null };
    log(`Rodada de viagem ${T().rodada.n} em ${nomeArea(T().areaAtual)}. Trilhar (opcional): procurem uma Comunidade.`, 'trilha');
  };

  H['viagem.etapa'] = (ctx, { etapa }) => {
    api.exigirGuia(ctx);
    const r = rodada();
    if (!['trilhar', 'colher', 'viajar', 'evento'].includes(etapa)) recusa('Etapa inválida.');
    if (etapa === 'viajar' && !r.desafioId) {
      const a = area(T().areaAtual);
      let va = 5 * Math.max(1, feraisAtivos().length);
      if (a.tamanho === 'grande') va *= 2;
      if (a.tamanho === 'pequena') va = Math.ceil(va / 2);
      const d = novoDesafio({ nome: `Atravessar ${a.nome}`, va, viagem: true, habilidade: 'ATRAVESSAR' });
      r.desafioId = d.id;
      log(`Seguir viagem: Desafio VA ${va}. Cada feral faz um ATRAVESSAR (aprendidos aqui: ${a.viajar.map((e) => e.toUpperCase()).join(', ') || 'nenhum'}).`, 'trilha');
    }
    if (etapa === 'colher') log('Colher suprimentos: Forragear (PROCURAR com um ESTILO aprendido) e/ou Acampar.', 'trilha');
    r.etapa = etapa;
  };

  // Forragear: PROCURAR com um ESTILO aprendido na Área; passou → [A] porções de um Ingrediente desse ESTILO.
  H['viagem.forragear'] = (ctx, { feralId, estilo, passou, A, ingrediente, nomeLivre }) => {
    const f = api.exigirControle(ctx, feralId);
    const r = rodada();
    const a = area(T().areaAtual);
    if (r.forrageou[feralId]) recusa(`${f.nome} já Forrageou nesta rodada.`);
    const e = String(estilo || '').toLowerCase();
    if (!a.forragear.includes(e)) recusa(`A matilha não sabe Forragear em ${a.nome} com ${e.toUpperCase() || 'esse ESTILO'}.`);
    r.forrageou[feralId] = true;
    r.colheu = true;
    if (!passou) {
      log(`${f.nome} faz PROCURAR ${e.toUpperCase()} e não encontra nada.`, 'trilha');
      return;
    }
    const n = Math.max(0, Math.floor(Number(A) || 0));
    let ing = a.ingredientes[Number(ingrediente)];
    if (ing && ing.estilo !== e) recusa(`${ing.nome} se colhe com ${ing.estilo.toUpperCase()}.`);
    if (!ing) {
      const nome = texto(nomeLivre, 60);
      if (!nome) recusa('Escolha o Ingrediente colhido.');
      ing = { nome, efeito: '' };
    }
    if (n > 0) {
      const desp = estado.despensa.ingredientes;
      const igual = desp.find((i) => i.nome.toLowerCase() === ing.nome.toLowerCase());
      if (igual) igual.qtd += n;
      else desp.push({ id: uid(3), nome: ing.nome, qtd: n, efeito: ing.efeito || '' });
    }
    log(`${f.nome} faz PROCURAR ${e.toUpperCase()}: ${n} porção(ões) de ${ing.nome} para a despensa.`, 'trilha');
  };

  // Acampar (p. 57): remove Condições (menos Dissonante e Ferido), recupera <H> de Durabilidade, e cozinhem.
  H['viagem.acampar'] = (ctx) => {
    api.exigirPapel(ctx);
    const r = rodada();
    if (r.acampou) recusa('A matilha já acampou nesta rodada.');
    r.acampou = true;
    r.colheu = true;
    const h = estado.harmonia;
    for (const f of feraisAtivos()) {
      for (const c of Object.keys(f.condicoes || {})) if (c !== 'Dissonante' && c !== 'Ferido') delete f.condicoes[c];
      const antes = f.utensilio.dur;
      f.utensilio.dur = Math.min(f.utensilio.durMax, f.utensilio.dur + h);
      if (f.utensilio.dur > antes) f.utensilio.queimado = false;
    }
    log(`A matilha acampa: Condições removidas (menos Dissonante e Ferido) e UTENSÍLIOS recuperam ${h} de Durabilidade. Hora de cozinhar (aba Cozinha).`, 'trilha');
  };

  // Resultado do Desafio de viagem → Dano por ESTILO não aprendido + Evento.
  H['viagem.resultado'] = (ctx, { rolagem }) => {
    api.exigirGuia(ctx);
    const r = rodada();
    const d = desafio(r.desafioId || recusa('Comece a etapa Seguir Viagem primeiro.'));
    const a = area(T().areaAtual);
    const ok = d.total >= d.va;
    d.status = ok ? 'superado' : 'falhou';
    if (!ok) {
      const resta = d.va - d.total;
      const ids = [...new Set(d.testes.filter((t) => !a.viajar.includes(t.estilo)).map((t) => t.feralId))];
      for (const id of ids) {
        const f = estado.ferais[id];
        if (!f) continue;
        const res = R.aplicarDano(f, resta);
        log(`${f.nome} viajou com um ESTILO não aprendido e sofre ${res.valor} de Dano (VA restante ${resta}).`, 'dano');
        res.eventos.forEach((e) => log(e, 'dano'));
      }
    }
    const tipo = ok ? 'pacifico' : 'perigoso';
    const n = Number(rolagem) >= 1 ? Math.min(6, Math.floor(Number(rolagem))) : 1 + Math.floor(Math.random() * 6);
    r.evento = { tipo, rolagem: n, ...EVENTOS[tipo][n] };
    r.etapa = 'evento';
    log(`${ok ? '✔' : '✘'} ${d.nome}: ${d.total}/${d.va}. Evento ${ok ? 'Pacífico' : 'Perigoso'} (1d6 = ${n}): ${r.evento.nome}.`, 'trilha');
  };

  H['viagem.evento'] = (ctx, { natureza: tipo, rolagem }) => {
    api.exigirGuia(ctx);
    const r = rodada();
    const t = tipo === 'perigoso' ? 'perigoso' : 'pacifico';
    const n = Math.max(1, Math.min(6, Math.floor(Number(rolagem) || 1)));
    r.evento = { tipo: t, rolagem: n, ...EVENTOS[t][n] };
    log(`Evento trocado: ${r.evento.nome}.`, 'trilha');
  };

  // Atalhos dos Eventos
  H['viagem.vigorTodos'] = (ctx, { valor, ids }) => {
    api.exigirGuia(ctx);
    const alvos = ids?.length ? ids.map((i) => estado.ferais[i]).filter(Boolean) : feraisAtivos();
    const v = Math.max(0, Math.floor(Number(valor) || 1));
    for (const f of alvos) R.curar(f, v);
    log(`${alvos.map((f) => f.nome).join(', ')} recupera(m) ${v} de Vigor.`, 'trilha');
  };

  H['viagem.reabrir'] = (ctx) => {
    api.exigirGuia(ctx);
    const r = rodada();
    const d = desafio(r.desafioId || recusa('Não há Desafio de viagem.'));
    d.status = 'aberto';
    d.viagem = false; // agora qualquer feral pode testar de novo, com qualquer HABILIDADE menos ATRAVESSAR
    d.reaberto = true;
    d.habilidade = '';
    log(`Terreno Difícil: “${d.nome}” reaberto (${d.total}/${d.va}) — qualquer HABILIDADE, menos ATRAVESSAR.`, 'trilha');
  };

  // Fim da rodada: Temporizadores de viagem avançam 1 (+1 se colheram suprimentos); matilha segue para a próxima Área.
  H['viagem.concluir'] = (ctx, { proximaId }) => {
    api.exigirGuia(ctx);
    const r = rodada();
    for (const t of estado.temporizadores.filter((x) => x.viagem)) {
      marcar(t, r.colheu ? 2 : 1, 'fim da rodada de viagem');
      if (!t.secreto) log(`${t.nome}: ${t.marcados}/${t.segmentos}${r.colheu ? ' (colheram suprimentos: 2 tiques)' : ''}.`, 'tempo');
    }
    T().rodadasFeitas = r.n;
    T().rodada = null;
    if (proximaId) {
      const a = area(proximaId);
      T().areaAtual = a.id;
      log(`A matilha segue para ${a.nome}.`, 'trilha');
      checarEncontro();
    } else log('Rodada de viagem concluída.', 'trilha');
  };

  H['viagem.cancelar'] = (ctx) => {
    api.exigirGuia(ctx);
    rodada();
    T().rodada = null;
  };

  // ------------------------------------------------------------ visão

  return {
    visao(ctx) {
      const guia = ctx.papel === 'guia';
      const t = T();
      const trilhaV = guia
        ? t
        : {
            ...t,
            monstro: null,
            areas: t.areas.map((a) => ({
              ...a,
              rastros: a.rastros?.descoberto ? a.rastros : null,
              // Só aparecem os Ingredientes que dá para colher com ESTILOS aprendidos (p. 56).
              ingredientes: a.ingredientes.map((i) => (a.forragear.includes(i.estilo) ? i : null)),
            })),
          };
      return {
        trilha: trilhaV,
        rastrosConhecidos: t.areas.some((a) => a.rastros?.descoberto),
        temporizadores: guia ? estado.temporizadores : estado.temporizadores.filter((x) => !x.secreto),
        desafios: estado.desafios,
        eventosTrilha: EVENTOS,
      };
    },
  };
};
