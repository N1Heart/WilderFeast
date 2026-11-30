// Módulo O BANQUETE (cap. 6): o banquete feral depois da Caçada e as refeições do dia a dia
// (despensa compartilhada de Ingredientes e Lanches, cozinhar, servir ou guardar, comer Lanche).

module.exports = function banquete(H, api) {
  const { R, estado, log, recusa, uid } = api;

  if (!estado.despensa) estado.despensa = { ingredientes: [], lanches: [] };
  if (estado.banquete === undefined) estado.banquete = null;

  const texto = (s, n = 200) => String(s ?? '').trim().slice(0, n);

  // ------------------------------------------------------------ efeitos de refeição (p. 76)

  function normalizarEfeito(e = {}) {
    const tipo = e.tipo in R.EFEITOS_REFEICAO ? e.tipo : 'nenhum';
    const valor = Math.max(1, Math.floor(Number(e.valor) || 1));
    let alvo = texto(e.alvo, 60);
    if (tipo === 'estilo') {
      alvo = alvo.toLowerCase();
      if (!R.ESTILOS.includes(alvo)) recusa('Escolha o ESTILO do efeito.');
    }
    if (tipo === 'habilidade' || tipo === 'traco') {
      alvo = alvo.toUpperCase();
      if (!alvo) recusa('Diga qual HABILIDADE/TRAÇO o efeito concede.');
    }
    if (tipo.startsWith('condicao') && !(alvo in R.CONDICOES)) recusa('Escolha a Condição do efeito.');
    return { tipo, alvo, valor, texto: texto(e.texto, 300) };
  }

  function descreverEfeito(e) {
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
  }

  // Aplica uma refeição/Lanche a um feral: recupera Vigor e recebe o efeito.
  // Efeitos de ESTILO/HABILIDADE/TRAÇO duram até a próxima refeição; qualquer refeição nova encerra o anterior.
  function aplicarRefeicao(f, vigor, efeito, origem) {
    const curou = R.curar(f, vigor);
    f.refeicao = null;
    const e = efeito || { tipo: 'nenhum' };
    if (['estilo', 'habilidade', 'traco', 'outro'].includes(e.tipo)) f.refeicao = { origem, efeito: e };
    if (e.tipo === 'condicao+') R.setCondicao(f, e.alvo, R.nivel(f, e.alvo) + e.valor);
    if (e.tipo === 'condicao-') R.setCondicao(f, e.alvo, R.nivel(f, e.alvo) - e.valor);
    if (e.tipo === 'durabilidade') {
      f.utensilio.dur = Math.min(f.utensilio.durMax, f.utensilio.dur + e.valor);
      f.utensilio.queimado = false;
    }
    return curou;
  }

  // ------------------------------------------------------------ despensa

  H['despensa.ingrediente'] = (ctx, { id, nome, qtd, efeito }) => {
    api.exigirPapel(ctx);
    const lista = estado.despensa.ingredientes;
    const q = Math.max(0, Math.floor(Number(qtd) || 0));
    const existente = id && lista.find((i) => i.id === id);
    if (existente) {
      if (nome !== undefined) existente.nome = texto(nome, 60) || existente.nome;
      if (efeito !== undefined) existente.efeito = texto(efeito, 300);
      if (qtd !== undefined) existente.qtd = q;
      if (existente.qtd === 0) estado.despensa.ingredientes = lista.filter((i) => i !== existente);
      return;
    }
    nome = texto(nome, 60);
    if (!nome) recusa('Dê um nome ao Ingrediente.');
    if (q === 0) recusa('Quantas porções?');
    // Mesmo nome = soma porções.
    const igual = lista.find((i) => i.nome.toLowerCase() === nome.toLowerCase());
    if (igual) igual.qtd += q;
    else lista.push({ id: uid(3), nome, qtd: q, efeito: texto(efeito, 300) });
    log(`${api.nomeJogador(ctx)} guardou ${q}× ${nome} na despensa.`, 'cozinha');
  };

  H['despensa.lanche'] = (ctx, { id, porcoes, excluir }) => {
    api.exigirPapel(ctx);
    const l = estado.despensa.lanches.find((x) => x.id === id) || recusa('Lanche não encontrado.');
    if (excluir) l.porcoes = 0;
    else if (porcoes !== undefined) l.porcoes = Math.max(0, Math.floor(Number(porcoes) || 0));
    if (l.porcoes === 0) estado.despensa.lanches = estado.despensa.lanches.filter((x) => x !== l);
  };

  // Cozinhar (p. 78): Ingredientes → Vigor (1 por Ingrediente) + um efeito → servir fresca OU guardar como Lanche.
  H['cozinha.preparar'] = (ctx, msg) => {
    api.exigirPapel(ctx);
    const nome = texto(msg.nome, 60) || 'Refeição';
    const usados = (msg.usados || []).map((u) => ({ id: u.id, qtd: Math.max(0, Math.floor(Number(u.qtd) || 0)) })).filter((u) => u.qtd > 0);
    let vigor = 0;
    for (const u of usados) {
      const ing = estado.despensa.ingredientes.find((i) => i.id === u.id) || recusa('Ingrediente não encontrado.');
      if (ing.qtd < u.qtd) recusa(`Só há ${ing.qtd}× ${ing.nome}.`);
      ing.qtd -= u.qtd;
      vigor += u.qtd;
    }
    estado.despensa.ingredientes = estado.despensa.ingredientes.filter((i) => i.qtd > 0);
    if (msg.vigorExtra !== undefined) vigor += Math.floor(Number(msg.vigorExtra) || 0); // ajustes de Traços/Técnicas
    vigor = Math.max(0, vigor);
    const efeito = normalizarEfeito(msg.efeito);
    const comensais = (msg.comensais || []).filter((id) => estado.ferais[id] && !estado.ferais[id].morto);
    const usadosTxt = usados.length ? ` (${usados.length} tipo(s) de Ingrediente)` : '';

    if (msg.modo === 'guardar') {
      const presentes = comensais.length || Object.keys(estado.ferais).length;
      const porcoes = Math.min(estado.harmonia, presentes);
      if (porcoes <= 0) recusa('Com Harmonia 0 não sobra nenhuma porção para guardar.');
      estado.despensa.lanches.push({ id: uid(3), nome, vigor, efeito, porcoes });
      log(`${api.nomeJogador(ctx)} preparou ${nome}${usadosTxt} e guardou como Lanche: ${porcoes} porção(ões), ${vigor} de Vigor, ${descreverEfeito(efeito)}.`, 'cozinha');
      return;
    }
    if (!comensais.length) recusa('Escolha quem vai comer.');
    const linhas = comensais.map((id) => {
      const f = estado.ferais[id];
      const c = aplicarRefeicao(f, vigor, efeito, nome);
      return `${f.nome} +${c}`;
    });
    log(`${nome} servido fresco${usadosTxt}: ${descreverEfeito(efeito)}. Vigor: ${linhas.join(', ')}.`, 'cozinha');
    if (msg.vinculo && estado.harmonia < estado.harmoniaMax) {
      estado.harmonia += 1;
      for (const f of Object.values(estado.ferais)) R.setCondicao(f, 'Dissonante', 0);
      log(`A matilha reforçou seus laços durante a refeição: Harmonia +1 (${estado.harmonia}).`, 'cozinha');
    }
  };

  function comerLanche(f, lancheId) {
    const l = estado.despensa.lanches.find((x) => x.id === lancheId) || recusa('Lanche não encontrado.');
    if (l.porcoes <= 0) recusa('Esse Lanche acabou.');
    l.porcoes -= 1;
    if (l.porcoes === 0) estado.despensa.lanches = estado.despensa.lanches.filter((x) => x !== l);
    const c = aplicarRefeicao(f, l.vigor, l.efeito, l.nome);
    log(`${f.nome} come ${l.nome}: +${c} de Vigor, ${descreverEfeito(l.efeito)}.`, 'cozinha');
    api.emit('dano');
  }

  // Em combate o Lanche vem pela ação Comer (1 Ação), tratada no módulo Caçada.
  api.on('comerLanche', comerLanche);

  H['lanche.comer'] = (ctx, { feralId, lancheId }) => {
    const f = api.exigirControle(ctx, feralId);
    const c = estado.combate;
    if (c && c.fase !== 'posicionamento' && c.tokens[feralId]) recusa('Em combate, use “Comer um Lanche” (1 Ação) no painel de ações.');
    comerLanche(f, lancheId);
  };

  // ------------------------------------------------------------ o banquete feral

  const banq = () => estado.banquete || recusa('Não há Banquete em andamento.');

  H['banquete.iniciar'] = (ctx, { fonte, modeloId, estagio }) => {
    api.exigirGuia(ctx);
    if (estado.banquete) recusa('Já há um Banquete em andamento.');
    let m;
    if (fonte === 'combate') {
      const c = estado.combate || recusa('Não há Caçada em andamento.');
      m = c.monstro;
      api.encerrarCombate(false, `A Caçada terminou. ${m.nome} será preparado para O Banquete.`);
    } else if (fonte === 'pausado') {
      m = estado.monstroPausado || recusa('Não há Monstro guardado.');
      estado.monstroPausado = null;
    } else {
      const modelo = api.biblioteca.find((x) => x.id === modeloId) || recusa('Escolha um monstro do bestiário.');
      m = R.instanciarMonstro(modelo, estagio);
    }
    // Níveis perdidos/ganhos temporariamente voltam ao normal no Banquete (p. 73):
    // usamos a ficha do estágio, não os efeitos do combate.
    const tracos = (m.tracos || []).map((t) => ({ ...R.lerTraco(t), texto: t })).filter((t) => t.nome);
    estado.banquete = {
      fase: 'preparo',
      monstro: {
        nome: m.nome,
        estagio: m.estagio,
        estilos: { ...m.estilos },
        habilidades: R.lerHabilidades(m.habilidades),
        tracos,
      },
      respostas: [],
      pedidos: [], // perguntas sobre TRAÇOS esperando a Guia
      revelado: { estilos: {}, habilidades: {}, tracos: [], totalTracos: false },
      gracas: null,
      escolhas: {},
    };
    log(`O Banquete começa: ${m.nome}. Cada pergunta respondida dá direito a uma pergunta à Guia sobre o Monstro.`, 'banquete');
  };

  // Responder uma das perguntas do Banquete → pedir uma informação sobre o Monstro.
  H['banquete.responder'] = (ctx, { feralId, pergunta, resposta, pedido = {} }) => {
    const f = api.exigirControle(ctx, feralId);
    const b = banq();
    if (b.fase !== 'preparo') recusa('As graças já foram dadas; agora é hora de escolher a mutação.');
    const p = R.PERGUNTAS_BANQUETE[Number(pergunta)] || recusa('Escolha uma das perguntas.');
    resposta = texto(resposta, 1000);
    if (!resposta) recusa('Escreva a resposta.');
    const repetida = b.respostas.some((r) => r.pergunta === Number(pergunta) && r.resposta.toLowerCase() === resposta.toLowerCase());
    if (repetida) recusa('Essa resposta já foi dada. A mesma pergunta pode voltar, mas com uma resposta diferente.');
    const reg = { id: uid(3), feralId, pergunta: Number(pergunta), resposta, pedido: null, revelacao: null };
    b.respostas.push(reg);
    log(`${f.nome} — ${p} “${resposta}”`, 'banquete');

    const tipo = pedido.tipo;
    if (tipo === 'estilo') {
      const k = String(pedido.alvo || '').toLowerCase();
      if (!R.ESTILOS.includes(k)) recusa('Escolha o ESTILO.');
      b.revelado.estilos[k] = b.monstro.estilos[k] ?? 0;
      reg.pedido = { tipo, alvo: k };
      reg.revelacao = `${k.toUpperCase()} ${b.revelado.estilos[k]}`;
    } else if (tipo === 'habilidade') {
      const k = texto(pedido.alvo, 40).toUpperCase();
      if (!k) recusa('Diga qual HABILIDADE.');
      b.revelado.habilidades[k] = b.monstro.habilidades[k] || 0;
      reg.pedido = { tipo, alvo: k };
      reg.revelacao = `${k} +${b.revelado.habilidades[k]}`;
    } else if (tipo === 'traco') {
      reg.pedido = { tipo, alvo: texto(pedido.alvo, 200) };
      b.pedidos.push({ id: reg.id, feralId, texto: reg.pedido.alvo });
      reg.revelacao = null; // a Guia responde
    } else recusa('Escolha o que perguntar à Guia: ESTILO, HABILIDADE ou TRAÇO.');
    if (reg.revelacao) log(`A Guia revela: ${b.monstro.nome} tem ${reg.revelacao}.`, 'banquete');
  };

  H['banquete.revelarTraco'] = (ctx, { pedidoId, indice }) => {
    api.exigirGuia(ctx);
    const b = banq();
    const i = Number(indice);
    const t = b.monstro.tracos[i] || recusa('Escolha o TRAÇO.');
    if (!b.revelado.tracos.includes(i)) b.revelado.tracos.push(i);
    let extra = '';
    if (!b.revelado.totalTracos) {
      b.revelado.totalTracos = true;
      extra = ` Ao todo, o Monstro tem ${b.monstro.tracos.length} TRAÇO(S).`;
    }
    if (pedidoId) {
      b.pedidos = b.pedidos.filter((p) => p.id !== pedidoId);
      const reg = b.respostas.find((r) => r.id === pedidoId);
      if (reg) reg.revelacao = t.nome;
    }
    log(`A Guia revela um TRAÇO: ${t.texto}${extra}`, 'banquete');
  };

  H['banquete.gracas'] = (ctx, { texto: prece }) => {
    api.exigirPapel(ctx);
    const b = banq();
    if (b.fase !== 'preparo') recusa('As graças já foram dadas.');
    if (b.pedidos.length && ctx.papel !== 'guia') recusa('Ainda há perguntas sobre TRAÇOS esperando a Guia.');
    prece = texto(prece, 600) || `Obrigada por este presente, ${b.monstro.nome}. Nós o recebemos com amor.`;
    b.gracas = { quem: api.nomeJogador(ctx), prece };
    b.fase = 'escolha';
    b.pedidos = [];
    log(`${api.nomeJogador(ctx)} dá graças: “${prece}” — e a matilha ataca o rango.`, 'banquete');
  };

  // Mutação: +1 nível permanente em algo que o Monstro tem mais do que você (p. 75), ou ceder a porção.
  H['banquete.escolher'] = (ctx, { feralId, escolha: tipo, alvo, destino }) => {
    const f = api.exigirControle(ctx, feralId);
    const b = banq();
    if (b.fase !== 'escolha') recusa('Primeiro alguém precisa dar graças.');
    if (b.escolhas[feralId]) recusa(`${f.nome} já escolheu.`);
    const M = b.monstro;
    let descr;
    if (tipo === 'estilo') {
      const k = String(alvo || '').toLowerCase();
      if (!(k in b.revelado.estilos)) recusa('Esse ESTILO ainda não foi revelado.');
      if (!(M.estilos[k] > f.estilos[k])) recusa(`O Monstro não tem mais níveis em ${k.toUpperCase()} do que ${f.nome}.`);
      f.estilos[k] += 1;
      descr = `${k.toUpperCase()} ${f.estilos[k]}`;
    } else if (tipo === 'habilidade') {
      const k = String(alvo || '').toUpperCase();
      if (!(k in b.revelado.habilidades)) recusa('Essa HABILIDADE ainda não foi revelada.');
      const minhas = R.lerHabilidades(f.habilidades);
      if (!((M.habilidades[k] || 0) > (minhas[k] || 0))) recusa(`O Monstro não tem mais níveis em ${k} do que ${f.nome}.`);
      minhas[k] = (minhas[k] || 0) + 1;
      f.habilidades = R.escreverHabilidades(minhas);
      descr = `${k} +${minhas[k]}`;
    } else if (tipo === 'traco') {
      const i = Number(alvo);
      if (!b.revelado.tracos.includes(i)) recusa('Esse TRAÇO ainda não foi revelado.');
      const t = M.tracos[i];
      if (t.nome === 'ZÊNITE') recusa('O TRAÇO ZÊNITE não pode ser obtido no Banquete.');
      const meu = R.nivelTraco(f.tracos, t.nome);
      if (!(t.nivel > meu)) recusa(`O Monstro não tem mais níveis em ${t.nome} do que ${f.nome}.`);
      f.tracos = R.ganharNivelTraco(f.tracos, t.nome, t.resto);
      descr = `${t.nome}${meu + 1 > 1 ? ' ' + (meu + 1) : ''}`;
    } else if (tipo === 'ceder') {
      destino = texto(destino, 120);
      if (!destino) recusa('Para quem vai a porção? (uma Comunidade ou uma NPC)');
      descr = `cedeu a porção para ${destino}`;
    } else recusa('Escolha ESTILO, HABILIDADE, TRAÇO ou ceder a porção.');
    b.escolhas[feralId] = { tipo, alvo, descr };
    log(tipo === 'ceder' ? `${f.nome} ${descr}.` : `${f.nome} herda do Monstro: ${descr}.`, 'banquete');
  };

  H['banquete.concluir'] = (ctx) => {
    api.exigirGuia(ctx);
    const b = banq();
    estado.harmonia = estado.harmoniaMax; // Harmonia volta ao máximo
    for (const f of Object.values(estado.ferais)) {
      f.refeicao = null; // O Banquete conta como refeição: encerra efeitos anteriores
      R.setCondicao(f, 'Dissonante', 0);
    }
    log(`O Banquete de ${b.monstro.nome} terminou. A Harmonia volta ao máximo (${estado.harmonia}).`, 'banquete');
    estado.banquete = null;
  };

  H['banquete.cancelar'] = (ctx) => {
    api.exigirGuia(ctx);
    banq();
    estado.banquete = null;
    log('O Banquete foi cancelado pela Guia.', 'banquete');
  };

  // ------------------------------------------------------------ visão

  return {
    visao(ctx) {
      const b = estado.banquete;
      let bv = null;
      if (b) {
        if (ctx.papel === 'guia') bv = b;
        else {
          const r = b.revelado;
          bv = {
            ...b,
            monstro: {
              nome: b.monstro.nome,
              estagio: b.monstro.estagio,
              estilos: r.estilos,
              habilidades: r.habilidades,
              tracos: b.monstro.tracos.map((t, i) => (r.tracos.includes(i) ? t : null)),
              totalTracos: r.totalTracos ? b.monstro.tracos.length : null,
            },
          };
        }
      }
      return { despensa: estado.despensa, banquete: bv };
    },
  };
};
