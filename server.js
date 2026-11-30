// Servidor da mesa de Wilderfeast.
// Núcleo: arquivos do cliente, conexões WebSocket, estado persistido, jogadores e fichas dos ferais.
// As fases do jogo ficam em módulos: src/modulos/cacada.js e src/modulos/banquete.js.

const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const express = require('express');
const { WebSocketServer } = require('ws');
const R = require('./src/rules');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(__dirname, 'data');
const ARQ_ESTADO = path.join(DATA_DIR, 'estado.json');
const ARQ_BIBLIOTECA = path.join(DATA_DIR, 'biblioteca.json');
const ARQ_CHAVE = path.join(DATA_DIR, 'chave-guia.txt');

fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------------------------------------------------------------- persistência

const uid = (n = 8) => crypto.randomBytes(n).toString('hex');

function lerJSON(arq, padrao) {
  try {
    return JSON.parse(fs.readFileSync(arq, 'utf8'));
  } catch {
    return padrao;
  }
}

const GM_KEY =
  process.env.GM_KEY ||
  (fs.existsSync(ARQ_CHAVE) ? fs.readFileSync(ARQ_CHAVE, 'utf8').trim() : null) ||
  (() => {
    const k = uid(6);
    fs.writeFileSync(ARQ_CHAVE, k);
    return k;
  })();

const estado = Object.assign(
  {
    harmonia: 3,
    harmoniaMax: 3,
    jogadores: {}, // id -> { id, nome, token }
    ferais: {}, // id -> ficha
    log: [],
  },
  lerJSON(ARQ_ESTADO, {})
);

let biblioteca = lerJSON(ARQ_BIBLIOTECA, []);

let timerSalvar = null;
function salvar() {
  clearTimeout(timerSalvar);
  timerSalvar = setTimeout(() => {
    fs.writeFile(ARQ_ESTADO, JSON.stringify(estado, null, 2), () => {});
  }, 300);
}

function log(texto, tipo = 'sistema') {
  estado.log.push({ t: Date.now(), texto, tipo });
  if (estado.log.length > 300) estado.log.splice(0, estado.log.length - 300);
}

// ---------------------------------------------------------------- API compartilhada com os módulos

class Recusa extends Error {}
const recusa = (m) => {
  throw new Recusa(m);
};

const ouvintes = {};
const api = {
  R,
  estado,
  uid,
  log,
  recusa,
  exigirGuia(ctx) {
    if (ctx.papel !== 'guia') recusa('Só a Guia pode fazer isso.');
  },
  exigirPapel(ctx) {
    if (!ctx.papel) recusa('Entre na mesa primeiro.');
  },
  feral(id) {
    return estado.ferais[id] || recusa('Feral não encontrado.');
  },
  podeControlar(ctx, f) {
    return ctx.papel === 'guia' || (ctx.papel === 'jogador' && f.donoId === ctx.jogadorId);
  },
  exigirControle(ctx, id) {
    const f = api.feral(id);
    if (!api.podeControlar(ctx, f)) recusa('Esse feral não é seu.');
    return f;
  },
  nomeDe(id) {
    return (id && estado.ferais[id]?.nome) || 'ninguém';
  },
  nomeJogador(ctx) {
    return ctx.papel === 'guia' ? 'Guia' : estado.jogadores[ctx.jogadorId]?.nome || '?';
  },
  get biblioteca() {
    return biblioteca;
  },
  set biblioteca(v) {
    biblioteca = v;
  },
  salvarBiblioteca() {
    fs.writeFileSync(ARQ_BIBLIOTECA, JSON.stringify(biblioteca, null, 2));
  },
  on(evento, fn) {
    (ouvintes[evento] = ouvintes[evento] || []).push(fn);
  },
  emit(evento, ...args) {
    for (const fn of ouvintes[evento] || []) fn(...args);
  },
};

// ---------------------------------------------------------------- handlers do núcleo

const H = {};

H.ola = (ctx, msg) => {
  if (msg.chaveGuia && msg.chaveGuia === GM_KEY) {
    ctx.papel = 'guia';
    ctx.jogadorId = null;
  } else if (msg.tokenJogador) {
    const j = Object.values(estado.jogadores).find((x) => x.token === msg.tokenJogador);
    if (j) {
      ctx.papel = 'jogador';
      ctx.jogadorId = j.id;
    }
  }
  if (msg.chaveGuia && ctx.papel !== 'guia') return { resposta: { tipo: 'erro', mensagem: 'Chave da Guia incorreta.' } };
  return {};
};

H.entrar = (ctx, msg) => {
  const nome = String(msg.nome || '').trim().slice(0, 30);
  if (!nome) recusa('Digite seu nome.');
  const j = { id: uid(4), nome, token: uid(16) };
  estado.jogadores[j.id] = j;
  ctx.papel = 'jogador';
  ctx.jogadorId = j.id;
  log(`${nome} entrou na mesa.`);
  return { resposta: { tipo: 'entrou', tokenJogador: j.token } };
};

H['jogador.remover'] = (ctx, { id }) => {
  api.exigirGuia(ctx);
  const j = estado.jogadores[id] || recusa('Jogador não encontrado.');
  delete estado.jogadores[id];
  for (const f of Object.values(estado.ferais)) if (f.donoId === id) f.donoId = null;
  for (const [ws, c] of conexoes) if (c.jogadorId === id) ws.close(4000, 'removido');
  log(`${j.nome} foi removido da mesa.`);
};

H['harmonia.set'] = (ctx, { valor, max }) => {
  api.exigirGuia(ctx);
  if (max !== undefined) estado.harmoniaMax = Math.max(0, Math.floor(Number(max) || 0));
  if (valor !== undefined) estado.harmonia = Math.max(0, Math.min(estado.harmoniaMax, Math.floor(Number(valor) || 0)));
  if (estado.harmonia > estado.harmoniaMax) estado.harmonia = estado.harmoniaMax;
  // Dissonante some quando a Harmonia fica acima de 0.
  if (estado.harmonia > 0) for (const f of Object.values(estado.ferais)) R.setCondicao(f, 'Dissonante', 0);
};

function novoFeral({ nome, utensilio, estilos, cor, donoId }) {
  nome = String(nome || '').trim().slice(0, 40);
  if (!nome) recusa('Dê um nome ao feral.');
  const est = {};
  for (const k of R.ESTILOS) {
    const v = Math.floor(Number(estilos?.[k]) || 1);
    if (v < 1 || v > 5) recusa('Estilos de ferais vão de 1 a 5.');
    est[k] = v;
  }
  return {
    id: uid(4),
    donoId: donoId || null,
    nome,
    cor: /^#[0-9a-f]{6}$/i.test(cor || '') ? cor : '#e8833a',
    utensilio: {
      tipo: R.UTENSILIOS.includes(utensilio) ? utensilio : 'Cutelo',
      nome: 'UTENSÍLIO',
      dur: 20,
      durMax: 20,
      alcance: 1,
      queimado: false,
    },
    estilos: est,
    habilidades: '',
    tracos: 'BRIO\nTINO',
    notas: '',
    vigor: 20,
    vigorMax: 20,
    condicoes: {},
    forcandoBarra: false,
    morto: false,
    refeicao: null, // efeito da última refeição (dura até a próxima)
    acoes: 0,
    guarda: false,
    preparou: false,
    estilosUsados: [],
    ataquePendente: null,
  };
}

H['feral.criar'] = (ctx, msg) => {
  api.exigirPapel(ctx);
  const donoId = ctx.papel === 'guia' ? msg.donoId || null : ctx.jogadorId;
  const f = novoFeral({ ...msg, donoId });
  estado.ferais[f.id] = f;
  log(`Feral criado: ${f.nome} (${f.utensilio.tipo}).`);
};

H['feral.atualizar'] = (ctx, { id, patch = {} }) => {
  const f = api.exigirControle(ctx, id);
  if (patch.nome !== undefined) f.nome = String(patch.nome).slice(0, 40) || f.nome;
  if (patch.cor !== undefined && /^#[0-9a-f]{6}$/i.test(patch.cor)) f.cor = patch.cor;
  for (const k of ['habilidades', 'tracos', 'notas']) if (patch[k] !== undefined) f[k] = String(patch[k]).slice(0, 4000);
  if (patch.vigorMax !== undefined) f.vigorMax = Math.max(1, Math.floor(Number(patch.vigorMax) || 1));
  if (patch.vigor !== undefined) f.vigor = Math.max(0, Math.min(R.vigorMaxEfetivo(f), Math.floor(Number(patch.vigor) || 0)));
  if (patch.acoes !== undefined) f.acoes = Math.max(0, Math.min(9, Math.floor(Number(patch.acoes) || 0)));
  if (patch.forcandoBarra !== undefined) {
    f.forcandoBarra = !!patch.forcandoBarra;
    if (R.nivel(f, 'Ferido') >= 3) log(f.forcandoBarra ? `${f.nome} força a barra!` : `${f.nome} permanece caído(a).`, 'combate');
    api.emit('dano');
  }
  if (patch.morto !== undefined) {
    if (ctx.papel !== 'guia') recusa('Só a Guia mexe nisso.');
    f.morto = !!patch.morto;
  }
  if (patch.limparRefeicao) f.refeicao = null;
  if (patch.estilos) {
    for (const k of R.ESTILOS) {
      if (patch.estilos[k] !== undefined) f.estilos[k] = Math.max(1, Math.min(6, Math.floor(Number(patch.estilos[k]) || 1)));
    }
  }
  if (patch.utensilio) {
    const u = patch.utensilio;
    if (u.tipo && R.UTENSILIOS.includes(u.tipo)) f.utensilio.tipo = u.tipo;
    if (u.durMax !== undefined) f.utensilio.durMax = Math.max(1, Math.floor(Number(u.durMax) || 1));
    if (u.dur !== undefined) {
      const nd = Math.max(0, Math.min(f.utensilio.durMax, Math.floor(Number(u.dur) || 0)));
      if (nd > f.utensilio.dur) f.utensilio.queimado = false; // Queimado sai ao recuperar Durabilidade
      f.utensilio.dur = nd;
    }
    if (u.alcance !== undefined) f.utensilio.alcance = Math.max(0, Math.min(4, Math.floor(Number(u.alcance) || 0)));
    if (u.queimado !== undefined) f.utensilio.queimado = !!u.queimado;
  }
};

H['feral.excluir'] = (ctx, { id }) => {
  const f = api.exigirControle(ctx, id);
  delete estado.ferais[id];
  api.emit('feralExcluido', id);
  log(`${f.nome} foi removido.`);
};

H['feral.dono'] = (ctx, { id, donoId }) => {
  api.exigirGuia(ctx);
  const f = api.feral(id);
  if (donoId && !estado.jogadores[donoId]) recusa('Jogador não encontrado.');
  f.donoId = donoId || null;
};

H['feral.condicao'] = (ctx, { id, cond, valor, delta }) => {
  const f = api.exigirControle(ctx, id);
  R.setCondicao(f, cond, delta !== undefined ? R.nivel(f, cond) + Number(delta) : valor);
  api.emit('dano');
};

// Dano/gasto/cura manuais (fora de um Ataque resolvido pelo app).
H['feral.vigor'] = (ctx, { id, op, valor, parte, dobras, metades }) => {
  const f = api.exigirControle(ctx, id);
  const v = Math.max(0, Math.floor(Number(valor) || 0));
  if (op === 'dano') {
    const r = R.aplicarDano(f, v, {
      parte: parte === 'utensilio' ? f.utensilio : null,
      dobras: Math.max(0, Number(dobras) || 0),
      metades: Math.max(0, Number(metades) || 0),
    });
    log(`${f.nome} sofre ${r.valor} de Dano${parte === 'utensilio' ? ' à Parte (UTENSÍLIO)' : ''}${r.notas.length ? ` [${r.notas.join(', ')}]` : ''}.`, 'dano');
    r.eventos.forEach((e) => log(e, 'dano'));
    api.emit('dano');
  } else if (op === 'gastar') {
    if (R.nivel(f, 'Ferido') >= 2) recusa(`${f.nome} está Ferido ${R.nivel(f, 'Ferido')} e não pode gastar Vigor.`);
    const evs = R.perderVigor(f, v, { porDano: false });
    log(`${f.nome} gasta ${v} de Vigor.`);
    evs.forEach((e) => log(e, 'dano'));
  } else if (op === 'curar') {
    const c = R.curar(f, v);
    log(`${f.nome} recupera ${c} de Vigor.`);
  } else recusa('Operação inválida.');
};

H['log.msg'] = (ctx, { texto }) => {
  api.exigirPapel(ctx);
  texto = String(texto || '').trim().slice(0, 500);
  if (!texto) return { semMudanca: true };
  log(`${api.nomeJogador(ctx)}: ${texto}`, 'chat');
};

// ---------------------------------------------------------------- módulos de fase

const modulos = [
  require('./src/modulos/cacada')(H, api),
  require('./src/modulos/banquete')(H, api),
  require('./src/modulos/trilha')(H, api),
];

// ---------------------------------------------------------------- conexões

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const conexoes = new Map(); // ws -> { papel: 'guia'|'jogador'|null, jogadorId }

function online(jogadorId) {
  for (const c of conexoes.values()) if (c.jogadorId === jogadorId) return true;
  return false;
}

function visaoPara(ctx) {
  const v = {
    voce: { papel: ctx.papel, jogadorId: ctx.jogadorId },
    harmonia: estado.harmonia,
    harmoniaMax: estado.harmoniaMax,
    jogadores: Object.values(estado.jogadores).map((j) => ({ id: j.id, nome: j.nome, online: online(j.id) })),
    ferais: estado.ferais,
    log: estado.log.slice(-150),
    regras: {
      condicoes: Object.fromEntries(Object.entries(R.CONDICOES).map(([k, n]) => [k, n === Infinity ? 99 : n])),
      utensilios: R.UTENSILIOS,
      terrenos: R.TERRENOS,
      estagios: Object.keys(R.ESTAGIOS),
      acoes: R.ACOES_COMBATE,
      perguntasBanquete: R.PERGUNTAS_BANQUETE,
      efeitosRefeicao: R.EFEITOS_REFEICAO,
    },
  };
  for (const m of modulos) Object.assign(v, m.visao(ctx));
  return v;
}

function enviar(ws, msg) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
}

function transmitir() {
  for (const [ws, ctx] of conexoes) enviar(ws, { tipo: 'estado', estado: visaoPara(ctx) });
}

wss.on('connection', (ws) => {
  const ctx = { papel: null, jogadorId: null };
  conexoes.set(ws, ctx);
  ws.vivo = true;
  ws.on('pong', () => (ws.vivo = true));

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return enviar(ws, { tipo: 'erro', mensagem: 'Mensagem inválida.' });
    }
    const handler = H[msg.tipo];
    if (!handler) return enviar(ws, { tipo: 'erro', mensagem: `Comando desconhecido: ${msg.tipo}` });
    const antes = JSON.stringify(estado);
    try {
      const r = handler(ctx, msg) || {};
      if (r.resposta) enviar(ws, r.resposta);
      if (msg.tipo === 'ola' || msg.tipo === 'entrar') enviar(ws, { tipo: 'estado', estado: visaoPara(ctx) });
      if (!r.semMudanca) {
        salvar();
        transmitir();
      }
    } catch (e) {
      // Desfaz qualquer alteração parcial antes de responder.
      const anterior = JSON.parse(antes);
      for (const k of Object.keys(estado)) delete estado[k];
      Object.assign(estado, anterior);
      // Recusa e Error simples = regra violada; o resto é bug.
      if (e instanceof Recusa || e.name === 'Error') {
        enviar(ws, { tipo: 'erro', mensagem: e.message });
      } else {
        console.error(e);
        enviar(ws, { tipo: 'erro', mensagem: 'Erro interno no servidor (veja o terminal).' });
      }
    }
  });

  ws.on('close', () => {
    conexoes.delete(ws);
    transmitir();
  });
});

// Derruba conexões mortas (Wi-Fi caiu, aba suspensa etc.).
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.vivo) {
      ws.terminate();
      continue;
    }
    ws.vivo = false;
    ws.ping();
  }
}, 20000);

server.listen(PORT, () => {
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log('\n  🍖 Wilderfeast — mesa no ar\n');
  console.log(`  Guia (você):   http://localhost:${PORT}/?guia=${GM_KEY}`);
  for (const ip of ips) console.log(`  Jogadores:     http://${ip}:${PORT}/`);
  if (!ips.length) console.log(`  Jogadores:     http://<seu-ip>:${PORT}/`);
  console.log('\n  (a chave da Guia fica em data/chave-guia.txt — não mande o link de Guia para os jogadores)\n');
});
