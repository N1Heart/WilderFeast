// Regras de Wilderfeast que o servidor aplica automaticamente.
// Funções puras (ou quase) sobre os objetos de estado, sem nada de rede.

const PERNADA_MIN = 0;
const PERNADA_MAX = 4;

// Condições do Apêndice C. Valor = nível máximo (Infinity para as "X").
const CONDICOES = {
  Amedrontado: Infinity,
  Atordoado: Infinity,
  Confuso: Infinity,
  Convalescente: 6,
  Descansado: Infinity,
  Dissonante: 1,
  Envenenado: Infinity,
  Escondido: 1,
  Expandido: 1,
  Exposto: 1,
  Fadigado: Infinity,
  Ferido: 3,
  Preso: 1,
  Revigorado: Infinity,
};

// Terrenos e os movimentos possíveis em cada um (p. 65).
const TERRENOS = {
  'Chão': 'correr, cavar ou voar',
  'Céu': 'só voar',
  'Subterrâneo': 'só escavar',
  'Dossel': 'só escalar',
  'Falésias': 'escalar ou voar',
  'Debaixo d’água': 'só nadar',
};

const UTENSILIOS = ['Barbante', 'Cutelo', 'Espeto', 'Luvas', 'Maçarico', 'Panela'];
const ESTILOS = ['ligeiro', 'poderoso', 'preciso', 'sagaz'];

// Estágios monstruosos (Bestiário, p. 186). As fichas do livro são Adultas.
const ESTAGIOS = {
  Jovem: { estilo: -1, vigor: 20, dur: -5 },
  Adulto: { estilo: 0, vigor: 30, dur: 0 },
  'Ancião': { estilo: 1, vigor: 40, dur: 5 },
  'Zênite': { estilo: 2, vigor: 50, dur: 10 },
};

function turnosCompletosPorRodada(estagio, nFerais) {
  if (estagio === 'Ancião') return nFerais >= 3 ? 2 : 1;
  if (estagio === 'Zênite') return Math.max(1, Math.ceil(nFerais / 2));
  return 1;
}

// Opções de combate (p. 69). Ataques: efeito ao acertar e ao falhar.
const ACOES_COMBATE = {
  atacar_poderoso: { custo: 2, nome: 'Atacar PODEROSO', ataque: 'poderoso', dobra: true, aParte: false, falhaExpoe: true },
  atacar_preciso: { custo: 2, nome: 'Atacar PRECISO', ataque: 'preciso', aParte: true, falhaExpoe: false },
  atacar_ligeiro: { custo: 1, nome: 'Atacar LIGEIRO', ataque: 'ligeiro', aParte: false, falhaExpoe: false },
  atacar_sagaz: { custo: 1, nome: 'Atacar SAGAZ', ataque: 'sagaz', aParte: true, falhaExpoe: true },
  guarda: { custo: 2, nome: 'Levantar a Guarda' },
  comer: { custo: 1, nome: 'Comer um Lanche', soFeral: true },
  improvisar: { custo: 1, nome: 'Improvisar' },
  preparar: { custo: 1, nome: 'Preparar' },
  consertar: { custo: 2, nome: 'Consertar', soFeral: true },
  provocar: { custo: 1, nome: 'Provocar', soFeral: true },
  traco: { custo: null, nome: 'Usar um Traço' }, // custo informado na hora
};

// Perguntas do Banquete (p. 72–73).
const PERGUNTAS_BANQUETE = [
  'Como você vai cozinhar o Monstro?',
  'O que você vai fazer para preparar a refeição?',
  'O que mais você vai servir no banquete feral?',
  'Como esta refeição se conecta ao seu passado?',
  'Na próxima vez que comer esta refeição, do que você vai se lembrar?',
];

// Tipos de efeito de refeição (p. 76).
const EFEITOS_REFEICAO = {
  nenhum: 'Sem efeito',
  estilo: 'Receba (+X) em um ESTILO',
  habilidade: 'Receba (+X) em uma HABILIDADE',
  traco: 'Receba (X) nível(is) em um TRAÇO',
  'condicao+': 'Receba (X) nível(is) de uma Condição',
  'condicao-': 'Remova (X) nível(is) de uma Condição',
  durabilidade: 'Recupere X de Durabilidade do UTENSÍLIO',
  outro: 'Outro (texto livre)',
};

// ------------------------------------------------------------ matemática (p. 45)
// 1. Sempre arredonde para cima. 2. Zero é o mínimo.
// 3. Efeitos de dobrar/reduzir à metade se somam (2 dobras = ×3, 2 metades = ÷3) e se cancelam 1 para 1.
function calcularDano(base, dobras = 0, metades = 0) {
  const v = Math.max(0, Math.ceil(Number(base) || 0));
  const liquido = dobras - metades;
  if (liquido > 0) return v * (1 + liquido);
  if (liquido < 0) return Math.ceil(v / (1 - liquido));
  return v;
}

function nivel(criatura, cond) {
  return (criatura.condicoes && criatura.condicoes[cond]) || 0;
}

function setCondicao(criatura, cond, valor) {
  if (!(cond in CONDICOES)) throw new Error(`Condição desconhecida: ${cond}`);
  criatura.condicoes = criatura.condicoes || {};
  const v = Math.max(0, Math.min(CONDICOES[cond], Math.floor(Number(valor) || 0)));
  if (v === 0) delete criatura.condicoes[cond];
  else criatura.condicoes[cond] = v;
  // Ficar Escondido enquanto Exposto remove as duas (e vice-versa).
  if (v > 0 && (cond === 'Escondido' || cond === 'Exposto')) {
    const outra = cond === 'Escondido' ? 'Exposto' : 'Escondido';
    if (criatura.condicoes[outra]) {
      delete criatura.condicoes.Escondido;
      delete criatura.condicoes.Exposto;
    }
  }
  if (cond === 'Ferido') {
    if (v > 0) delete criatura.condicoes.Descansado; // Ferido remove Descansado
    if (v >= 3) criatura.vigor = 0;
  }
}

function vigorMaxEfetivo(c) {
  return Math.max(1, (c.vigorMax || 0) + nivel(c, 'Descansado') - nivel(c, 'Fadigado'));
}

// Perda de Vigor (p. 50). porDano: excedente ignorado; gasto: excedente é pago depois de ficar Ferido.
function perderVigor(c, valor, { porDano = true } = {}) {
  const eventos = [];
  valor = Math.max(0, Math.ceil(valor));
  if (valor === 0) return eventos;
  if (nivel(c, 'Ferido') >= 3) {
    c.vigor = 0;
    return eventos;
  }
  if (valor < c.vigor) {
    c.vigor -= valor;
    return eventos;
  }
  const restante = valor - c.vigor;
  setCondicao(c, 'Ferido', nivel(c, 'Ferido') + 1);
  const f = nivel(c, 'Ferido');
  if (f >= 3) {
    c.vigor = 0;
    eventos.push(
      c.forcandoBarra
        ? `${c.nome} ficou Ferido 3 e força a barra — o próximo Dano é fatal.`
        : `${c.nome} ficou Ferido 3 e está caído(a). Pode escolher forçar a barra.`
    );
  } else {
    c.vigor = vigorMaxEfetivo(c);
    eventos.push(`${c.nome} ficou Ferido ${f}.`);
    if (!porDano && restante > 0) eventos.push(...perderVigor(c, restante, { porDano: false }));
  }
  return eventos;
}

// Aplica Dano. parte = PARTE ou UTENSÍLIO para Dano à Parte. dobras/metades = efeitos extras.
function aplicarDano(c, base, { parte = null, dobras = 0, metades = 0 } = {}) {
  const notas = [];
  if (c.morto) return { valor: 0, notas, eventos: [`${c.nome} já está morto(a).`] };
  let d = dobras;
  let m = metades;
  if (nivel(c, 'Exposto')) {
    d += 1;
    delete c.condicoes.Exposto; // Exposto sai ao sofrer Dano
    notas.push('Exposto');
  }
  if (c.guarda) {
    m += 1;
    notas.push('Guarda');
  }
  const valor = calcularDano(base, d, m);
  const eventos = [];
  if (parte) {
    const antes = parte.dur;
    parte.dur = Math.max(0, parte.dur - valor);
    if (antes > 0 && parte.dur === 0) eventos.push(`${parte.nome} de ${c.nome} QUEBROU!`);
  }
  if (nivel(c, 'Ferido') >= 3) {
    if (valor > 0 && c.forcandoBarra) {
      c.morto = true;
      eventos.push(`${c.nome} sofreu Dano forçando a barra com Ferido 3 — MORREU.`);
    } else if (valor > 0) {
      eventos.push(`${c.nome} está caído(a) com Ferido 3; o Vigor não muda.`);
    }
    return { valor, notas, eventos };
  }
  eventos.push(...perderVigor(c, valor, { porDano: true }));
  return { valor, notas, eventos };
}

function curar(c, valor) {
  if (c.morto || nivel(c, 'Ferido') >= 3) return 0;
  const max = vigorMaxEfetivo(c);
  const antes = c.vigor;
  c.vigor = Math.min(max, c.vigor + Math.max(0, Math.ceil(valor)));
  return c.vigor - antes;
}

// PARTE quebrada que "causa metade do Dano" (o UTENSÍLIO quebrado sempre causa metade).
function parteCausaMetade(parte, { utensilio = false } = {}) {
  if (!parte || parte.dur > 0) return false;
  return utensilio || /metade do Dano/i.test(parte.seQuebrada || '');
}

// Distância entre duas criaturas no controle de combate (sempre relativa ao Monstro).
function distanciaEntre(a, b) {
  let d = Math.abs(a.distancia - b.distancia);
  if (a.terreno !== b.terreno) d = Math.max(d, 2);
  return d;
}

function distanciaAoMonstro(token, terrenoMonstro) {
  return token.terreno === terrenoMonstro ? token.distancia : Math.max(token.distancia, 2);
}

// Movimento voluntário (Mover: Aproximar-se / Distanciar-se). Lança erro se inválido.
function novaDistancia(token, terrenoMonstro, op) {
  const delta = op === 'aproximar' ? -1 : op === 'distanciar' ? 1 : null;
  if (delta === null) throw new Error('Movimento inválido.');
  const nd = token.distancia + delta;
  if (nd < PERNADA_MIN) throw new Error('Já está a 0 Pernada do Monstro.');
  if (nd > PERNADA_MAX) throw new Error('Já está a 4 Pernadas — mais longe que isso é recuar (rodada de retirada).');
  if (token.terreno !== terrenoMonstro && nd < 2) {
    throw new Error('Em Terrenos diferentes ninguém se aproxima a menos de 2 Pernadas. Troque de Terreno primeiro.');
  }
  return nd;
}

function foraDeAcao(c) {
  return !c || c.morto || (nivel(c, 'Ferido') >= 3 && !c.forcandoBarra);
}

// Alvo do Monstro (p. 71): Preso > Exposto > (critério especial: Guia) > mais próximo.
function sugerirAlvo(tokens, chars, terrenoMonstro) {
  const candidatos = Object.keys(tokens)
    .map((id) => ({ id, t: tokens[id], c: chars[id] }))
    .filter((x) => !foraDeAcao(x.c) && !nivel(x.c, 'Escondido'));
  if (!candidatos.length) return { id: null, motivo: 'nenhum alvo possível — o Monstro recua se uma rodada começar assim' };
  const dist = (x) => distanciaAoMonstro(x.t, terrenoMonstro);
  const porProximidade = (lista) => lista.slice().sort((a, b) => dist(a) - dist(b));
  const presos = candidatos.filter((x) => nivel(x.c, 'Preso'));
  if (presos.length) return { id: porProximidade(presos)[0].id, motivo: 'está Preso' };
  const expostos = candidatos.filter((x) => nivel(x.c, 'Exposto'));
  if (expostos.length) return { id: porProximidade(expostos)[0].id, motivo: 'está Exposto' };
  const maisProx = porProximidade(candidatos);
  const empate = maisProx.filter((x) => dist(x) === dist(maisProx[0]));
  return { id: maisProx[0].id, motivo: empate.length > 1 ? 'mais próximo (empate — Guia decide)' : 'mais próximo' };
}

function instanciarMonstro(modelo, estagio = 'Adulto') {
  const e = ESTAGIOS[estagio] || ESTAGIOS.Adulto;
  const estilos = {};
  for (const k of ESTILOS) {
    const base = Number(modelo.estilos?.[k]) || 0;
    // Ancião/Zênite só aumentam Estilos que não são 0; Jovem reduz até 0.
    estilos[k] = e.estilo < 0 ? Math.max(0, base + e.estilo) : base === 0 ? 0 : base + e.estilo;
  }
  const partes = (modelo.partes || []).map((p) => {
    const durMax = Math.max(1, (Number(p.durabilidade) || 20) + e.dur);
    return {
      nome: p.nome || 'PARTE',
      alcance: p.alcance === '' || p.alcance == null ? null : Number(p.alcance),
      ataque: p.ataque || '',
      texto: p.texto || '',
      seQuebrada: p.seQuebrada || '',
      durMax,
      dur: durMax,
      queimado: false,
    };
  });
  const tracos = [...(modelo.tracos || [])];
  if (estagio === 'Zênite' && !tracos.some((t) => /^ZÊNITE/i.test(t))) {
    tracos.push('ZÊNITE. (Passivo) Remova 1 Sucesso de cada Teste realizado por criaturas hostis em combate com você.');
  }
  return {
    modeloId: modelo.id,
    nome: modelo.nome,
    estagio,
    estilos,
    habilidades: modelo.habilidades || '',
    tracos,
    partes,
    comportamento: modelo.comportamento || '',
    vigorMax: e.vigor,
    vigor: e.vigor,
    condicoes: {},
    guarda: false,
    forcandoBarra: true, // Monstros em frenesi sempre forçam a barra (p. 71)
    morto: false,
    terreno: 'Chão',
  };
}

// ------------------------------------------------------------ HABILIDADES e TRAÇOS em texto

// "GOLPEAR +2, ATRAVESSAR +1" -> { GOLPEAR: 2, ATRAVESSAR: 1 }
function lerHabilidades(txt) {
  const out = {};
  for (const pedaco of String(txt || '').split(/[,;\n]/)) {
    const m = pedaco.trim().match(/^(.+?)\s*(?:\+\s*(\d+))?$/);
    if (m && m[1]) out[m[1].trim().toUpperCase()] = m[2] ? Number(m[2]) : 1;
  }
  return out;
}
function escreverHabilidades(mapa) {
  return Object.entries(mapa)
    .filter(([, n]) => n > 0)
    .map(([k, n]) => `${k} +${n}`)
    .join(', ');
}

// "AMEAÇAR 2. (Custo: …) …" -> { nome: 'AMEAÇAR', nivel: 2, resto: '. (Custo: …) …' }
function lerTraco(linha) {
  const s = String(linha || '').trim();
  const m = s.match(/^([^.(:\n]+?)(?:\s+(\d+))?\s*(?=[.(:]|$)/);
  if (!m || !m[1].trim()) return null;
  return { nome: m[1].trim().toUpperCase(), nivel: m[2] ? Number(m[2]) : 1, resto: s.slice(m[0].length) };
}
function escreverTraco(nome, nivelT, resto) {
  const r = resto ? (resto.startsWith('(') ? ' ' + resto : resto) : '';
  return `${nome}${nivelT > 1 ? ' ' + nivelT : ''}${r}`;
}
function nivelTraco(textoTracos, nome) {
  for (const l of String(textoTracos || '').split('\n')) {
    const t = lerTraco(l);
    if (t && t.nome === nome) return t.nivel;
  }
  return 0;
}
// Ganha 1 nível em um TRAÇO no texto de Traços do feral.
function ganharNivelTraco(textoTracos, nome, restoSeNovo) {
  const linhas = String(textoTracos || '').split('\n');
  for (let i = 0; i < linhas.length; i++) {
    const t = lerTraco(linhas[i]);
    if (t && t.nome === nome) {
      linhas[i] = escreverTraco(t.nome, t.nivel + 1, t.resto);
      return linhas.join('\n');
    }
  }
  linhas.push(escreverTraco(nome, 1, restoSeNovo || ''));
  return linhas.filter((l, i) => l.trim() || i < linhas.length - 1).join('\n').replace(/^\n+/, '');
}

module.exports = {
  PERNADA_MIN,
  PERNADA_MAX,
  CONDICOES,
  TERRENOS,
  UTENSILIOS,
  ESTILOS,
  ESTAGIOS,
  ACOES_COMBATE,
  PERGUNTAS_BANQUETE,
  EFEITOS_REFEICAO,
  turnosCompletosPorRodada,
  calcularDano,
  nivel,
  setCondicao,
  vigorMaxEfetivo,
  perderVigor,
  aplicarDano,
  curar,
  parteCausaMetade,
  distanciaEntre,
  distanciaAoMonstro,
  novaDistancia,
  foraDeAcao,
  sugerirAlvo,
  instanciarMonstro,
  lerHabilidades,
  escreverHabilidades,
  lerTraco,
  escreverTraco,
  nivelTraco,
  ganharNivelTraco,
};
