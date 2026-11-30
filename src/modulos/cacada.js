// Módulo A CAÇADA (cap. 5): controle de combate, rodadas, turnos do Monstro, ataques e retirada.
// Também cuida do Bestiário, que é de onde saem os Monstros.

module.exports = function cacada(H, api) {
  const { R, estado, log, recusa, uid } = api;

  if (estado.combate === undefined) estado.combate = null;
  if (estado.monstroPausado === undefined) estado.monstroPausado = null; // Monstro que recuou (p. 70)

  // ------------------------------------------------------------ utilidades

  const combate = () => estado.combate || recusa('Não há combate em andamento.');
  const token = (id) => combate().tokens[id] || recusa('Esse feral não está no combate.');
  const emRodada = () => estado.combate && estado.combate.fase !== 'posicionamento';
  const participantes = () => {
    const c = estado.combate;
    return c ? Object.keys(c.tokens).filter((id) => estado.ferais[id]) : [];
  };

  function gastarAcoes(f, custo, { livre = false } = {}) {
    if (!emRodada() || livre) return;
    if (f.acoes < custo) recusa(`${f.nome} tem ${f.acoes} Ação(ões); isso custa ${custo}.`);
    f.acoes -= custo;
  }
  function gastarAcoesMonstro(custo, livre) {
    const m = combate().monstro;
    if (m.morto) recusa('O Monstro está morto.');
    if (!emRodada() || livre) return;
    if (m.acoes < custo) recusa(`O Monstro tem ${m.acoes} Ação(ões); isso custa ${custo}. Comece um turno dele primeiro.`);
    m.acoes -= custo;
  }

  function sairDoGrupo(id) {
    const c = estado.combate;
    const t = c && c.tokens[id];
    if (!t || !t.grupo) return;
    const g = t.grupo;
    t.grupo = null;
    const resto = Object.values(c.tokens).filter((x) => x.grupo === g);
    if (resto.length === 1) resto[0].grupo = null;
  }

  function sugerirAlvo() {
    const c = estado.combate;
    const s = R.sugerirAlvo(c.tokens, estado.ferais, c.monstro.terreno);
    c.alvo = s.id;
    c.alvoMotivo = s.motivo;
    return s;
  }

  function inicioDeRodada(f, acoesBase) {
    const evs = [];
    f.guarda = false; // Levantar a Guarda dura até o início da próxima rodada
    const env = R.nivel(f, 'Envenenado');
    if (env && !f.morto) {
      const r = R.aplicarDano(f, env);
      evs.push(`${f.nome} sofre ${r.valor} de Dano (Envenenado ${env}).`, ...r.eventos);
    }
    const rev = R.nivel(f, 'Revigorado');
    if (rev) {
      const cur = R.curar(f, rev);
      R.setCondicao(f, 'Revigorado', rev - 1);
      evs.push(`${f.nome} recupera ${cur} de Vigor (Revigorado ${rev}).`);
    }
    if (acoesBase !== null) {
      const atord = R.nivel(f, 'Atordoado');
      f.acoes = Math.max(0, acoesBase + (acoesBase > 0 && f.preparou ? 1 : 0) - (acoesBase > 0 ? atord : 0));
      if (atord && acoesBase > 0) {
        R.setCondicao(f, 'Atordoado', 0); // turnos de ferais são sempre completos
        evs.push(`${f.nome} está Atordoado ${atord}: −${atord} Ação(ões).`);
      }
      if (acoesBase > 0) f.preparou = false;
      f.estilosUsados = [];
    }
    return evs;
  }

  function encerrar(manterMonstro, motivo) {
    const c = estado.combate;
    if (manterMonstro && !c.monstro.morto) {
      c.monstro.ataquePendente = null;
      estado.monstroPausado = c.monstro;
    }
    for (const id of Object.keys(c.tokens)) {
      const f = estado.ferais[id];
      if (f) Object.assign(f, { acoes: 0, guarda: false, preparou: false, estilosUsados: [], ataquePendente: null });
    }
    estado.combate = null;
    log(motivo, 'combate');
  }

  api.encerrarCombate = encerrar;

  // Depois de qualquer Dano: alvo caído troca de alvo; Monstro morto chama o Banquete.
  api.on('dano', () => {
    const c = estado.combate;
    if (!c) return;
    if (c.monstro.morto && !c.avisoMorte) {
      c.avisoMorte = true;
      c.monstro.acoes = 0;
      log(`${c.monstro.nome} caiu. A Caçada acabou — hora de preparar O Banquete!`, 'combate');
    }
    if (c.alvo && R.foraDeAcao(estado.ferais[c.alvo])) {
      const antes = api.nomeDe(c.alvo);
      const s = sugerirAlvo();
      log(`${antes} está fora de ação; o Monstro escolhe novo alvo: ${api.nomeDe(s.id)} (${s.motivo}).`, 'combate');
    }
  });

  api.on('feralExcluido', (id) => {
    const c = estado.combate;
    if (!c) return;
    sairDoGrupo(id);
    delete c.tokens[id];
    if (c.alvo === id) c.alvo = null;
  });

  // ------------------------------------------------------------ preparação

  H['combate.iniciar'] = (ctx, msg) => {
    api.exigirGuia(ctx);
    if (estado.combate) recusa('Já existe um combate. Encerre-o antes.');
    if (estado.banquete) recusa('Há um Banquete em andamento. Conclua-o antes.');
    let monstro;
    if (msg.retomar && estado.monstroPausado) {
      monstro = estado.monstroPausado;
    } else {
      const modelo = api.biblioteca.find((m) => m.id === msg.modeloId) || recusa('Escolha um monstro do bestiário.');
      monstro = R.instanciarMonstro(modelo, msg.estagio);
    }
    Object.assign(monstro, { acoes: 0, preparou: false, estilosUsados: [], ataquePendente: null, guarda: false });
    monstro.terreno = msg.terrenoMonstro || monstro.terreno || 'Chão';
    const ids = (msg.participantes || []).filter((id) => estado.ferais[id] && !estado.ferais[id].morto);
    if (!ids.length) recusa('Escolha ao menos um feral para o combate.');
    const iniciativa = msg.iniciativa === 'monstro' ? 'monstro' : 'ferais';
    const tokens = {};
    for (const id of ids) {
      tokens[id] = { distancia: 4, terreno: monstro.terreno, grupo: null, recuando: false };
      Object.assign(estado.ferais[id], { acoes: 0, guarda: false, preparou: false, estilosUsados: [], ataquePendente: null });
    }
    estado.combate = {
      fase: 'posicionamento',
      rodada: 0,
      iniciativa,
      monstro,
      tokens,
      alvo: null,
      alvoMotivo: null,
      monstroRecuando: false,
      turnosMonstro: { feitos: 0, completos: 0, completosMax: 0 },
    };
    estado.monstroPausado = null;
    log(
      `A Caçada começa: ${monstro.nome} (${monstro.estagio}). ${
        iniciativa === 'ferais'
          ? 'A matilha encontrou Rastros e tem a iniciativa — cada feral escolhe de 2 a 4 Pernadas.'
          : 'O Monstro tem a iniciativa — a Guia posiciona os ferais de 0 a 4 Pernadas.'
      }`,
      'combate'
    );
  };

  H['combate.entrar'] = (ctx, { id, distancia }) => {
    api.exigirGuia(ctx);
    const c = combate();
    api.feral(id);
    if (c.tokens[id]) recusa('Já está no combate.');
    c.tokens[id] = { distancia: Math.max(0, Math.min(4, Number(distancia) || 4)), terreno: c.monstro.terreno, grupo: null, recuando: false };
  };

  H['combate.sair'] = (ctx, { id }) => {
    api.exigirGuia(ctx);
    const c = combate();
    sairDoGrupo(id);
    delete c.tokens[id];
    if (c.alvo === id) c.alvo = null;
  };

  H['combate.encerrar'] = (ctx, { manterMonstro }) => {
    api.exigirGuia(ctx);
    const c = combate();
    encerrar(
      manterMonstro,
      manterMonstro ? `A Caçada foi interrompida. ${c.monstro.nome} fica registrado com Vigor, Durabilidade e Condições atuais.` : 'A Caçada terminou.'
    );
  };

  // Marca quem vai recuar no fim da rodada (p. 70). id = feral ou 'monstro'.
  H['combate.recuar'] = (ctx, { id, valor }) => {
    const c = combate();
    if (id === 'monstro') {
      api.exigirGuia(ctx);
      c.monstroRecuando = !!valor;
      log(valor ? `${c.monstro.nome} vai recuar no fim da rodada.` : `${c.monstro.nome} desistiu de recuar.`, 'combate');
      return;
    }
    const f = api.exigirControle(ctx, id);
    token(id).recuando = !!valor;
    log(valor ? `${f.nome} vai recuar no fim da rodada.` : `${f.nome} desistiu de recuar.`, 'combate');
  };

  // Avança a rodada: posicionamento → rodada 1 → rodadas normais, com rodada de retirada quando alguém recua.
  H['combate.rodada'] = (ctx) => {
    api.exigirGuia(ctx);
    const c = combate();
    const m = c.monstro;
    const evs = [];
    if (m.morto) recusa('O Monstro está morto. Comece O Banquete (ou encerre a Caçada).');

    if (c.fase === 'posicionamento') {
      c.fase = 'rodada';
      c.rodada = 1;
      if (c.iniciativa === 'ferais') {
        for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 1));
        m.acoes = 0;
        c.turnosMonstro = { feitos: 0, completos: 0, completosMax: 0 };
        log('Rodada 1 — a matilha tem a iniciativa: cada feral tem 1 Ação, em qualquer ordem. O Monstro não age.', 'combate');
      } else {
        for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 0));
        Object.assign(m, { acoes: 3, estilosUsados: [] });
        c.turnosMonstro = { feitos: 1, completos: 1, completosMax: 1 };
        const s = sugerirAlvo();
        log(`Rodada 1 — o Monstro tem a iniciativa e 3 Ações. A matilha não age. Alvo: ${api.nomeDe(s.id)} (${s.motivo}).`, 'combate');
      }
      evs.forEach((e) => log(e, 'dano'));
      return;
    }

    // Fim de uma rodada de retirada: quem recuou foge para uma Área adjacente.
    if (c.fase === 'retirada') {
      for (const id of participantes()) {
        if (c.tokens[id].recuando) {
          sairDoGrupo(id);
          delete c.tokens[id];
          if (c.alvo === id) c.alvo = null;
          log(`${api.nomeDe(id)} recuou para uma Área adjacente.`, 'combate');
        }
      }
      if (c.monstroRecuando) {
        return encerrar(true, `${m.nome} fugiu para uma Área adjacente. Atualizem os Rastros — a matilha volta à Trilha.`);
      }
      if (!participantes().length) {
        return encerrar(true, `A matilha recuou por completo e volta à Trilha. ${m.nome} mantém Vigor, Durabilidade e Condições.`);
      }
    } else {
      // Fim de rodada normal: alguém quer recuar? Começa a rodada de retirada.
      const recuandoF = participantes().filter((id) => c.tokens[id].recuando);
      if (recuandoF.length || c.monstroRecuando) {
        c.fase = 'retirada';
        c.rodada += 1;
        m.estilosUsados = [];
        if (c.monstroRecuando && !recuandoF.length) {
          for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 1));
          m.acoes = 0;
          c.turnosMonstro = { feitos: 0, completos: 0, completosMax: 0 };
          log('Rodada de retirada — o Monstro está recuando. Cada feral tem 1 Ação; o Monstro não age.', 'combate');
        } else if (recuandoF.length && !c.monstroRecuando) {
          for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 0));
          m.acoes = 3;
          c.turnosMonstro = { feitos: 1, completos: 1, completosMax: 1 };
          const s = sugerirAlvo();
          log(`Rodada de retirada — ${recuandoF.map(api.nomeDe).join(', ')} recua(m). O Monstro tem a iniciativa e 3 Ações; a matilha não age. Alvo: ${api.nomeDe(s.id)}.`, 'combate');
        } else {
          for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 0));
          m.acoes = 0;
          c.turnosMonstro = { feitos: 0, completos: 0, completosMax: 0 };
          log('Rodada de retirada — os dois lados recuam. Ninguém age.', 'combate');
        }
        evs.forEach((e) => log(e, 'dano'));
        return;
      }
    }

    // Rodada normal
    c.fase = 'rodada';
    c.rodada += 1;
    c.monstroRecuando = false;
    for (const id of participantes()) evs.push(...inicioDeRodada(estado.ferais[id], 3));
    evs.push(...inicioDeRodada(m, null));
    m.acoes = 0;
    c.turnosMonstro = { feitos: 0, completos: 0, completosMax: R.turnosCompletosPorRodada(m.estagio, participantes().length) };
    const s = sugerirAlvo();
    log(`Rodada ${c.rodada}. Cada feral tem 3 Ações. Alvo do Monstro: ${api.nomeDe(s.id)} (${s.motivo}).`, 'combate');
    if (!s.id) log('Sem alvo possível no começo da rodada: pelas regras, o Monstro recua. Marque “Monstro recua”.', 'combate');
    evs.forEach((e) => log(e, 'dano'));
    api.emit('dano');
  };

  H['combate.alvo'] = (ctx, { id, sugerir }) => {
    api.exigirGuia(ctx);
    const c = combate();
    if (sugerir) {
      const s = sugerirAlvo();
      log(`Alvo do Monstro: ${api.nomeDe(s.id)} (${s.motivo}).`, 'combate');
      return;
    }
    if (id && !c.tokens[id]) recusa('Esse feral não está no combate.');
    c.alvo = id || null;
    c.alvoMotivo = 'escolhido pela Guia';
    log(`Alvo do Monstro: ${api.nomeDe(id)}.`, 'combate');
  };

  // ------------------------------------------------------------ posição e movimento

  // Guia: posição livre (empurrões, puxões, correções). Jogador: só no posicionamento com iniciativa (2–4).
  H['token.posicionar'] = (ctx, { id, distancia, terreno }) => {
    const f = api.exigirControle(ctx, id);
    const c = combate();
    const t = token(id);
    const d = Math.floor(Number(distancia));
    if (!(d >= 0 && d <= 4)) recusa('Distância vai de 0 a 4 Pernadas.');
    if (ctx.papel !== 'guia') {
      if (c.fase !== 'posicionamento') recusa('Durante as rodadas, use Aproximar-se/Distanciar-se (1 Ação cada).');
      if (c.iniciativa !== 'ferais') recusa('O Monstro tem a iniciativa: a Guia posiciona os ferais.');
      if (d < 2) recusa('Com a iniciativa, a matilha começa entre 2 e 4 Pernadas.');
    }
    if (terreno) t.terreno = String(terreno).slice(0, 30);
    if (t.terreno !== c.monstro.terreno && d < 2) {
      // Puxado/empurrado a menos de 2 Pernadas: entra no Terreno de quem ficou parado (p. 66).
      t.terreno = c.monstro.terreno;
      if (c.fase !== 'posicionamento') log(`${f.nome} foi deslocado(a) e entrou no Terreno do Monstro (${t.terreno}).`, 'mov');
    }
    if (t.distancia !== d) {
      if (c.fase !== 'posicionamento') log(`${f.nome}: ${t.distancia} → ${d} Pernada(s) (deslocado pela Guia).`, 'mov');
      t.distancia = d;
    }
  };

  H['mover'] = (ctx, { id, op, livre }) => {
    const f = api.exigirControle(ctx, id);
    const c = combate();
    const t = token(id);
    if (R.nivel(f, 'Preso')) recusa(`${f.nome} está Preso e não pode se Mover.`);
    const nd = R.novaDistancia(t, c.monstro.terreno, op);
    gastarAcoes(f, 1, { livre: livre && ctx.papel === 'guia' });
    sairDoGrupo(id);
    log(`${f.nome} ${op === 'aproximar' ? 'se aproxima' : 'se distancia'}: ${t.distancia} → ${nd} Pernada(s).`, 'mov');
    t.distancia = nd;
  };

  H['terreno'] = (ctx, { id, terreno, livre }) => {
    const f = api.exigirControle(ctx, id);
    const c = combate();
    const t = token(id);
    terreno = String(terreno || '').trim().slice(0, 30);
    if (!terreno || terreno === t.terreno) recusa('Escolha um Terreno diferente.');
    if (R.nivel(f, 'Preso')) recusa(`${f.nome} está Preso e não pode se Mover.`);
    gastarAcoes(f, 1, { livre: livre && ctx.papel === 'guia' });
    sairDoGrupo(id);
    t.terreno = terreno;
    let extra = '';
    if (terreno !== c.monstro.terreno && t.distancia < 2) {
      t.distancia = 2;
      extra = ' A distância sobe para 2 Pernadas.';
    }
    log(`${f.nome} troca de Terreno: ${terreno}.${extra}`, 'mov');
  };

  H['agrupar'] = (ctx, { id, comId }) => {
    const f = api.exigirControle(ctx, id);
    const t = token(id);
    const o = token(comId);
    if (id === comId) recusa('Escolha outro parça.');
    if (R.distanciaEntre(t, o) !== 0) recusa('Só dá para Agrupar com um parça a 0 Pernada de você (mesma faixa e Terreno).');
    gastarAcoes(f, 1);
    sairDoGrupo(id);
    const g = o.grupo || uid(3);
    o.grupo = g;
    t.grupo = g;
    log(`${f.nome} se agrupa com ${api.nomeDe(comId)}.`, 'mov');
  };

  // ------------------------------------------------------------ ações dos ferais

  H['acao'] = (ctx, { id, acao, custo, detalhe, lancheId }) => {
    const f = api.exigirControle(ctx, id);
    const c = combate();
    const t = token(id);
    const def = R.ACOES_COMBATE[acao] || recusa('Ação desconhecida.');
    if (f.morto) recusa(`${f.nome} está morto(a).`);
    if (R.nivel(f, 'Ferido') >= 3 && !f.forcandoBarra) recusa(`${f.nome} está caído(a) com Ferido 3. Para agir, precisa forçar a barra.`);
    const preco = def.custo ?? Math.max(0, Math.floor(Number(custo) || 0));
    const extra = detalhe ? ` — ${String(detalhe).slice(0, 200)}` : '';
    const dist = R.distanciaAoMonstro(t, c.monstro.terreno);

    if (def.ataque) {
      if (f.ataquePendente) recusa('Resolva o Ataque anterior antes (acertou/falhou).');
      if (f.estilosUsados.includes(def.ataque)) recusa('Cada Ataque no mesmo turno precisa de um ESTILO diferente.');
      const alc = f.utensilio.dur <= 0 ? 1 : f.utensilio.alcance;
      if (dist > alc) recusa(`O Monstro está a ${dist} Pernada(s); o Alcance do UTENSÍLIO é ${alc}.`);
    }
    if (acao === 'preparar' && f.preparou) recusa('Só dá para Preparar uma vez por turno.');
    if (acao === 'provocar' && dist > 1) recusa('Para Provocar é preciso estar a 1 Pernada do Monstro.');
    if (acao === 'consertar' && f.utensilio.dur >= f.utensilio.durMax) recusa('O UTENSÍLIO já está inteiro.');
    if (acao === 'comer') {
      // O Lanche em si é consumido pelo módulo Banquete (despensa).
      if (!lancheId) recusa('Escolha um Lanche.');
      gastarAcoes(f, preco);
      api.emit('comerLanche', f, lancheId);
      return;
    }

    gastarAcoes(f, preco);

    if (def.ataque) {
      f.estilosUsados.push(def.ataque);
      f.ataquePendente = { acao };
    }
    if (acao === 'guarda') {
      f.guarda = true;
      R.setCondicao(f, 'Exposto', 0);
    }
    if (acao === 'preparar') f.preparou = true;
    if (acao === 'consertar') {
      f.utensilio.dur += 1;
      f.utensilio.queimado = false;
    }
    if (acao === 'provocar') {
      c.alvo = id;
      c.alvoMotivo = 'Provocou';
    }
    log(`${f.nome}: ${def.nome}${def.custo == null ? ` (${preco} Ação)` : ''}${extra}.`, 'acao');
  };

  // Resolve um Ataque declarado: acertou → Dano conforme o ESTILO; falhou → Exposto (PODEROSO/SAGAZ).
  H['ataque.resolver'] = (ctx, { atacante, acertou, A, parte, dobras, metades }) => {
    const c = combate();
    let quem, alvo, parteAlvo = null;
    const notas = [];
    let d = Math.max(0, Math.floor(Number(dobras) || 0));
    let m = Math.max(0, Math.floor(Number(metades) || 0));
    if (d) notas.push(`${d}× dobra extra`);
    if (m) notas.push(`${m}× metade extra`);

    if (atacante === 'monstro') {
      api.exigirGuia(ctx);
      quem = c.monstro;
    } else {
      quem = api.exigirControle(ctx, atacante);
    }
    const pend = quem.ataquePendente || recusa('Não há Ataque esperando resultado.');
    const def = R.ACOES_COMBATE[pend.acao];

    if (atacante === 'monstro') {
      alvo = estado.ferais[pend.alvoId] || recusa('O alvo do Ataque não existe mais.');
      const usada = quem.partes[pend.parte];
      if (R.parteCausaMetade(usada)) {
        m += 1;
        notas.push(`${usada.nome} quebrada`);
      }
      if (def.aParte) parteAlvo = alvo.utensilio;
    } else {
      alvo = c.monstro;
      if (R.parteCausaMetade(quem.utensilio, { utensilio: true })) {
        m += 1;
        notas.push('UTENSÍLIO quebrado');
      }
      if (def.aParte && acertou) {
        if (parte === '' || parte == null) recusa('Escolha a PARTE do Monstro que levou o golpe.');
        parteAlvo = c.monstro.partes[parte] || recusa('PARTE não encontrada.');
      }
    }
    quem.ataquePendente = null;

    if (!acertou) {
      log(`${quem.nome} errou o ${def.nome}.`, 'acao');
      if (def.falhaExpoe) {
        R.setCondicao(quem, 'Exposto', 1);
        log(`${quem.nome} ficou Exposto(a).`, 'dano');
      }
      api.emit('dano');
      return;
    }
    const a = Math.max(0, Math.floor(Number(A) || 0));
    if (def.dobra) {
      d += 1;
      notas.unshift('PODEROSO');
    }
    const r = R.aplicarDano(alvo, a, { parte: parteAlvo, dobras: d, metades: m });
    const todas = [...notas, ...r.notas];
    log(
      `${quem.nome} acerta ${def.nome} em ${alvo.nome}: [A] ${a} → ${r.valor} de Dano${parteAlvo ? ` à Parte (${parteAlvo.nome})` : ''}${todas.length ? ` [${todas.join(', ')}]` : ''}.`,
      'dano'
    );
    r.eventos.forEach((e) => log(e, 'dano'));
    api.emit('dano');
  };

  H['ataque.cancelar'] = (ctx, { atacante }) => {
    const c = combate();
    const quem = atacante === 'monstro' ? (api.exigirGuia(ctx), c.monstro) : api.exigirControle(ctx, atacante);
    quem.ataquePendente = null;
  };

  // ------------------------------------------------------------ Monstro (só Guia)

  H['monstro.turno'] = (ctx, { modo }) => {
    api.exigirGuia(ctx);
    const c = combate();
    if (c.fase !== 'rodada') recusa('Turnos do Monstro só nas rodadas normais.');
    const m = c.monstro;
    if (m.morto) recusa('O Monstro está morto.');
    const tm = c.turnosMonstro;
    const completo = modo === 'completo';
    if (completo && tm.completos >= tm.completosMax) recusa('O Monstro já usou seus turnos completos nesta rodada.');
    const base = completo ? 3 : 1;
    const atord = R.nivel(m, 'Atordoado');
    m.acoes = Math.max(0, base + (m.preparou ? 1 : 0) - atord);
    if (atord) R.setCondicao(m, 'Atordoado', completo ? 0 : atord - 1);
    m.preparou = false;
    m.estilosUsados = [];
    tm.feitos += 1;
    if (completo) tm.completos += 1;
    log(`Turno ${completo ? 'completo' : 'curto'} do Monstro (${m.acoes} Ação/Ações).`, 'combate');
  };

  H['monstro.mover'] = (ctx, { alvoId, op, livre }) => {
    api.exigirGuia(ctx);
    const c = combate();
    const t = token(alvoId);
    const m = c.monstro;
    if (R.nivel(m, 'Preso')) recusa('O Monstro está Preso.');
    const nd = R.novaDistancia(t, m.terreno, op);
    gastarAcoesMonstro(1, livre);
    // Quem estiver Agrupado com a criatura escolhida acompanha (p. 69).
    const ids = t.grupo ? Object.keys(c.tokens).filter((k) => c.tokens[k].grupo === t.grupo) : [alvoId];
    for (const k of ids) {
      const tk = c.tokens[k];
      try {
        tk.distancia = k === alvoId ? nd : R.novaDistancia(tk, m.terreno, op);
      } catch {
        /* esse parça não pode acompanhar */
      }
    }
    log(`O Monstro ${op === 'aproximar' ? 'se aproxima de' : 'se distancia de'} ${ids.map(api.nomeDe).join(' e ')}.`, 'mov');
  };

  H['monstro.terreno'] = (ctx, { terreno, livre }) => {
    api.exigirGuia(ctx);
    const c = combate();
    const m = c.monstro;
    terreno = String(terreno || '').trim().slice(0, 30);
    if (!terreno || terreno === m.terreno) recusa('Escolha um Terreno diferente.');
    gastarAcoesMonstro(1, livre);
    m.terreno = terreno;
    for (const t of Object.values(c.tokens)) if (t.terreno !== terreno && t.distancia < 2) t.distancia = 2;
    log(`O Monstro troca de Terreno: ${terreno}.`, 'mov');
  };

  H['monstro.acao'] = (ctx, { acao, parte, custo, detalhe, livre }) => {
    api.exigirGuia(ctx);
    const c = combate();
    const m = c.monstro;
    const def = R.ACOES_COMBATE[acao] || recusa('Ação desconhecida.');
    if (def.soFeral) recusa('Monstros não podem fazer isso.');
    const preco = def.custo ?? Math.max(0, Math.floor(Number(custo) || 0));
    let texto = def.nome;
    if (def.ataque) {
      if (m.ataquePendente) recusa('Resolva o Ataque anterior antes (acertou/falhou).');
      if (!c.alvo) recusa('O Monstro não tem alvo — não pode Atacar.');
      const p = m.partes[parte] || recusa('Escolha a PARTE que ataca.');
      if (p.alcance == null) recusa(`${p.nome} não tem Alcance.`);
      if (m.estilosUsados.includes(def.ataque)) recusa('Cada Ataque no mesmo turno precisa de um ESTILO diferente.');
      const dist = R.distanciaAoMonstro(c.tokens[c.alvo], m.terreno);
      if (dist > p.alcance) recusa(`${api.nomeDe(c.alvo)} está a ${dist} Pernada(s); ${p.nome} tem Alcance ${p.alcance}.`);
      texto += ` com ${p.nome} em ${api.nomeDe(c.alvo)}`;
    }
    if (acao === 'preparar' && m.preparou) recusa('Só dá para Preparar uma vez por turno.');
    gastarAcoesMonstro(preco, livre);
    if (def.ataque) {
      m.estilosUsados.push(def.ataque);
      m.ataquePendente = { acao, parte: Number(parte), alvoId: c.alvo };
    }
    if (acao === 'guarda') {
      m.guarda = true;
      R.setCondicao(m, 'Exposto', 0);
    }
    if (acao === 'preparar') m.preparou = true;
    log(`Monstro: ${texto}${detalhe ? ` — ${String(detalhe).slice(0, 200)}` : ''}.`, 'acao');
  };

  H['monstro.dano'] = (ctx, { valor, parte, op, dobras, metades }) => {
    api.exigirGuia(ctx);
    const m = combate().monstro;
    const v = Math.max(0, Math.floor(Number(valor) || 0));
    if (op === 'curar') {
      const c = R.curar(m, v);
      log(`O Monstro recupera ${c} de Vigor.`, 'dano');
      return;
    }
    const p = parte === '' || parte == null ? null : m.partes[parte];
    const r = R.aplicarDano(m, v, { parte: p, dobras: Number(dobras) || 0, metades: Number(metades) || 0 });
    log(`O Monstro sofre ${r.valor} de Dano${p ? ` à Parte (${p.nome})` : ''}${r.notas.length ? ` [${r.notas.join(', ')}]` : ''}.`, 'dano');
    r.eventos.forEach((e) => log(e, 'dano'));
    api.emit('dano');
  };

  H['monstro.condicao'] = (ctx, { cond, valor, delta }) => {
    api.exigirGuia(ctx);
    const m = combate().monstro;
    R.setCondicao(m, cond, delta !== undefined ? R.nivel(m, cond) + Number(delta) : valor);
    api.emit('dano');
  };

  H['monstro.atualizar'] = (ctx, { patch = {} }) => {
    api.exigirGuia(ctx);
    const m = combate().monstro;
    if (patch.vigorMax !== undefined) m.vigorMax = Math.max(1, Math.floor(Number(patch.vigorMax) || 1));
    if (patch.vigor !== undefined) m.vigor = Math.max(0, Math.min(R.vigorMaxEfetivo(m), Math.floor(Number(patch.vigor) || 0)));
    if (patch.acoes !== undefined) m.acoes = Math.max(0, Math.min(9, Math.floor(Number(patch.acoes) || 0)));
    if (patch.nome !== undefined) m.nome = String(patch.nome).slice(0, 60) || m.nome;
    if (patch.morto !== undefined) m.morto = !!patch.morto;
    if (patch.parte) {
      const p = m.partes[patch.parte.idx] || recusa('PARTE não encontrada.');
      if (patch.parte.dur !== undefined) {
        const nd = Math.max(0, Math.min(p.durMax, Math.floor(Number(patch.parte.dur) || 0)));
        if (nd > p.dur) p.queimado = false;
        p.dur = nd;
      }
      if (patch.parte.queimado !== undefined) p.queimado = !!patch.parte.queimado;
    }
    api.emit('dano');
  };

  // ------------------------------------------------------------ Bestiário (só Guia)

  H['biblioteca.salvar'] = (ctx, { modelo }) => {
    api.exigirGuia(ctx);
    const nome = String(modelo?.nome || '').trim();
    if (!nome) recusa('O monstro precisa de um nome.');
    const bib = api.biblioteca;
    const m = {
      id: modelo.id && bib.some((x) => x.id === modelo.id) ? modelo.id : uid(4),
      nome: nome.slice(0, 60),
      linhagem: String(modelo.linhagem || '').slice(0, 60),
      estilos: Object.fromEntries(R.ESTILOS.map((k) => [k, Math.max(0, Math.min(5, Math.floor(Number(modelo.estilos?.[k]) || 0)))])),
      habilidades: String(modelo.habilidades || '').slice(0, 1000),
      tracos: (Array.isArray(modelo.tracos) ? modelo.tracos : String(modelo.tracos || '').split('\n'))
        .map((s) => String(s).trim())
        .filter(Boolean)
        .slice(0, 30),
      partes: (modelo.partes || []).slice(0, 12).map((p) => ({
        nome: String(p.nome || 'PARTE').slice(0, 40),
        alcance: p.alcance === '' || p.alcance == null ? null : Math.max(0, Math.min(4, Math.floor(Number(p.alcance)))),
        ataque: String(p.ataque || '').slice(0, 80),
        durabilidade: Math.max(1, Math.floor(Number(p.durabilidade) || 20)),
        texto: String(p.texto || '').slice(0, 1000),
        seQuebrada: String(p.seQuebrada || '').slice(0, 1000),
      })),
      comportamento: String(modelo.comportamento || '').slice(0, 2000),
    };
    const i = bib.findIndex((x) => x.id === m.id);
    if (i >= 0) bib[i] = m;
    else bib.push(m);
    api.salvarBiblioteca();
  };

  H['biblioteca.excluir'] = (ctx, { id }) => {
    api.exigirGuia(ctx);
    api.biblioteca = api.biblioteca.filter((m) => m.id !== id);
    api.salvarBiblioteca();
  };

  // ------------------------------------------------------------ visão por papel

  function monstroPublico(m) {
    return {
      nome: m.nome,
      terreno: m.terreno,
      condicoes: m.condicoes,
      morto: m.morto,
      // Só de bater o olho dá pra ver quais são as Partes, não o que fazem (p. 62).
      partes: m.partes.map((p) => ({ nome: p.nome, quebrada: p.dur <= 0, queimado: p.queimado })),
      ataquePendente: m.ataquePendente ? { acao: m.ataquePendente.acao, alvoId: m.ataquePendente.alvoId } : null,
      oculto: true,
    };
  }

  return {
    visao(ctx) {
      const guia = ctx.papel === 'guia';
      let combateV = null;
      const c = estado.combate;
      if (c) {
        const escondido = R.nivel(c.monstro, 'Escondido') > 0;
        combateV = {
          ...c,
          monstro: guia ? c.monstro : monstroPublico(c.monstro),
          // Se o Monstro estiver Escondido, a Guia não revela o alvo (Apêndice C).
          alvo: guia || !escondido ? c.alvo : null,
          alvoMotivo: guia ? c.alvoMotivo : null,
        };
      }
      return {
        combate: combateV,
        monstroPausado: guia && estado.monstroPausado ? { nome: estado.monstroPausado.nome } : null,
        biblioteca: guia ? api.biblioteca : null,
      };
    },
  };
};
