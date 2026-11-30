// Teste de fumaça: uma Guia e dois jogadores jogam uma Caçada inteira até O Banquete.
// Uso: apague data/estado.json, ligue o servidor e rode `node test/fluxo.js`.
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const URL = process.env.URL || 'ws://localhost:3000/ws';
const CHAVE = fs.readFileSync(path.join(__dirname, '..', 'data', 'chave-guia.txt'), 'utf8').trim();

function cliente() {
  const ws = new WebSocket(URL);
  const c = { ws, estado: null, erros: [], token: null };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw);
    if (m.tipo === 'estado') c.estado = m.estado;
    if (m.tipo === 'erro') c.erros.push(m.mensagem);
    if (m.tipo === 'entrou') c.token = m.tokenJogador;
  });
  c.send = (msg) => ws.send(JSON.stringify(msg));
  c.pronto = new Promise((r) => ws.on('open', r));
  c.ultimoErro = () => c.erros.pop() || '';
  return c;
}
const espera = (ms = 100) => new Promise((r) => setTimeout(r, ms));
let falhas = 0;
const ok = (cond, txt) => {
  console.log(`${cond ? '✔' : '✘'} ${txt}`);
  if (!cond) { falhas++; console.log("    erros:", JSON.stringify([...(globalThis.__c||[]).map(c=>c.erros.slice(-3))])); }
};

(async () => {
  const guia = cliente();
  const ana = cliente();
  const bia = cliente();
  await Promise.all([guia.pronto, ana.pronto, bia.pronto]);
  globalThis.__c = [guia, ana, bia];

  // ---------------------------------------------------------------- conexão e papéis
  guia.send({ tipo: 'ola', chaveGuia: CHAVE });
  ana.send({ tipo: 'entrar', nome: 'Ana' });
  bia.send({ tipo: 'entrar', nome: 'Bia' });
  await espera();
  ok(guia.estado.voce.papel === 'guia', 'Guia autenticada');
  ok(ana.estado.voce.papel === 'jogador' && ana.token, 'Ana entrou e recebeu token');

  ana.send({ tipo: 'feral.criar', nome: 'Besouro', utensilio: 'Luvas', estilos: { ligeiro: 1, poderoso: 3, preciso: 1, sagaz: 2 } });
  bia.send({ tipo: 'feral.criar', nome: 'Laçada', utensilio: 'Barbante', estilos: { ligeiro: 2, poderoso: 1, preciso: 3, sagaz: 1 } });
  await espera();
  const besouro = Object.values(guia.estado.ferais).find((f) => f.nome === 'Besouro');
  const lacada = Object.values(guia.estado.ferais).find((f) => f.nome === 'Laçada');
  ok(besouro && lacada, 'Dois ferais criados');
  ana.send({ tipo: 'feral.atualizar', id: lacada.id, patch: { vigor: 1 } });
  await espera();
  ok(ana.ultimoErro() === 'Esse feral não é seu.', 'Jogador não edita feral alheio');

  // ---------------------------------------------------------------- Caçada
  const modelo = guia.estado.biblioteca[0];
  guia.send({ tipo: 'combate.iniciar', modeloId: modelo.id, estagio: 'Ancião', iniciativa: 'ferais', participantes: [besouro.id, lacada.id] });
  await espera();
  ok(guia.estado.combate.monstro.vigorMax === 40, 'Monstro Ancião com 40 de Vigor');
  ok(ana.estado.combate.monstro.vigor === undefined, 'Jogador não vê o Vigor do Monstro');

  ana.send({ tipo: 'token.posicionar', id: besouro.id, distancia: 1 });
  await espera();
  ok(/entre 2 e 4/.test(ana.ultimoErro()), 'Com iniciativa, ninguém começa a menos de 2 Pernadas');
  ana.send({ tipo: 'token.posicionar', id: besouro.id, distancia: 2 });
  guia.send({ tipo: 'combate.rodada' });
  await espera();
  ok(guia.estado.ferais[besouro.id].acoes === 1, 'Rodada 1 com iniciativa: 1 Ação');
  ana.send({ tipo: 'mover', id: besouro.id, op: 'aproximar' });
  await espera();
  ok(guia.estado.combate.tokens[besouro.id].distancia === 1 && guia.estado.ferais[besouro.id].acoes === 0, 'Aproximar-se gasta 1 Ação');

  guia.send({ tipo: 'combate.rodada' });
  await espera();
  ok(guia.estado.combate.alvo === besouro.id, 'Alvo sugerido = mais próximo (Besouro)');

  bia.send({ tipo: 'terreno', id: lacada.id, terreno: 'Dossel' });
  await espera();
  guia.send({ tipo: 'token.posicionar', id: lacada.id, distancia: 2 });
  await espera();
  bia.send({ tipo: 'mover', id: lacada.id, op: 'aproximar' });
  await espera();
  ok(/Terrenos diferentes/.test(bia.ultimoErro()), 'Em outro Terreno, não passa de 2 Pernadas');

  // Ataque PODEROSO acertando: [A] 7 × 2 = 14
  ana.send({ tipo: 'acao', id: besouro.id, acao: 'atacar_poderoso' });
  await espera();
  ok(guia.estado.ferais[besouro.id].ataquePendente, 'Ataque fica esperando o resultado dos dados');
  ana.send({ tipo: 'ataque.resolver', atacante: besouro.id, acertou: true, A: 7 });
  await espera();
  ok(guia.estado.combate.monstro.vigor === 26, 'PODEROSO acerta [A] 7 → 14 de Dano (40 → 26)');

  // SAGAZ errando: fica Exposto
  ana.send({ tipo: 'acao', id: besouro.id, acao: 'atacar_sagaz' });
  await espera();
  ana.send({ tipo: 'ataque.resolver', atacante: besouro.id, acertou: false });
  await espera();
  ok(guia.estado.ferais[besouro.id].condicoes.Exposto === 1, 'SAGAZ errado deixa o atacante Exposto');

  // Monstro: turno completo, PRECISO no alvo Exposto → Dano à Parte (UTENSÍLIO) dobrado
  guia.send({ tipo: 'combate.alvo', sugerir: true });
  guia.send({ tipo: 'monstro.turno', modo: 'completo' });
  guia.send({ tipo: 'monstro.acao', acao: 'atacar_preciso', parte: 0 });
  await espera();
  guia.send({ tipo: 'ataque.resolver', atacante: 'monstro', acertou: true, A: 5 });
  await espera();
  let b = guia.estado.ferais[besouro.id];
  ok(b.vigor === 10 && b.utensilio.dur === 10 && !b.condicoes.Exposto, 'PRECISO no Exposto: 10 de Dano à Parte no UTENSÍLIO, Exposto removido');
  guia.send({ tipo: 'monstro.turno', modo: 'completo' });
  await espera();
  ok(/turnos completos/.test(guia.ultimoErro()), 'Segundo turno completo na rodada é recusado');

  // Matemática: Guarda + metade extra = ÷3, arredondando pra cima
  guia.send({ tipo: 'feral.atualizar', id: besouro.id, patch: { acoes: 2 } });
  await espera();
  ana.send({ tipo: 'acao', id: besouro.id, acao: 'guarda' });
  await espera();

  guia.send({ tipo: 'feral.vigor', id: besouro.id, op: 'dano', valor: 7, metades: 1 });
  await espera();
  ok(guia.estado.ferais[besouro.id].vigor === 7, 'Guarda + 1 metade extra: 7 ÷ 3 = 3 (arredonda pra cima)');

  // Ferido 3: caído não morre; forçando a barra, o próximo Dano mata
  guia.send({ tipo: 'feral.condicao', id: lacada.id, cond: 'Ferido', valor: 3 });
  await espera();
  guia.send({ tipo: 'feral.vigor', id: lacada.id, op: 'dano', valor: 5 });
  await espera();
  ok(!guia.estado.ferais[lacada.id].morto, 'Ferido 3 caído: Dano não mata');
  bia.send({ tipo: 'acao', id: lacada.id, acao: 'preparar' });
  await espera();
  ok(/forçar a barra/.test(bia.ultimoErro()), 'Caído com Ferido 3 não age');
  bia.send({ tipo: 'feral.atualizar', id: lacada.id, patch: { forcandoBarra: true } });
  await espera();
  guia.send({ tipo: 'feral.vigor', id: lacada.id, op: 'dano', valor: 1 });
  await espera();
  ok(guia.estado.ferais[lacada.id].morto, 'Forçando a barra com Ferido 3: o próximo Dano mata');

  // Rodada de retirada: Laçada (morta) sai; Monstro recua → Caçada interrompida e Monstro guardado
  guia.send({ tipo: 'combate.recuar', id: 'monstro', valor: true });
  guia.send({ tipo: 'combate.rodada' });
  await espera();
  ok(guia.estado.combate.fase === 'retirada' && guia.estado.ferais[besouro.id].acoes === 1, 'Monstro recuando: rodada de retirada, cada feral com 1 Ação');
  guia.send({ tipo: 'combate.rodada' });
  await espera();
  ok(!guia.estado.combate && guia.estado.monstroPausado, 'Fim da retirada: Monstro fugiu e ficou guardado');

  // Retomar e matar o Monstro
  guia.send({ tipo: 'feral.atualizar', id: lacada.id, patch: { morto: false, forcandoBarra: false } });
  guia.send({ tipo: 'feral.condicao', id: lacada.id, cond: 'Ferido', valor: 0 });
  guia.send({ tipo: 'combate.iniciar', retomar: true, iniciativa: 'monstro', participantes: [besouro.id, lacada.id] });
  await espera();
  ok(guia.estado.combate.monstro.vigor === 26, 'Caçada retomada com o Vigor que o Monstro tinha');
  guia.send({ tipo: 'monstro.condicao', cond: 'Ferido', valor: 3 });
  guia.send({ tipo: 'monstro.dano', valor: 1 });
  await espera();
  ok(guia.estado.combate.monstro.morto, 'Monstro com Ferido 3 sempre força a barra: Dano mata');

  // ---------------------------------------------------------------- Banquete
  guia.send({ tipo: 'banquete.iniciar', fonte: 'combate' });
  await espera();
  ok(!guia.estado.combate && guia.estado.banquete, 'Banquete começa e encerra a Caçada');
  ok(Object.keys(ana.estado.banquete.monstro.estilos).length === 0, 'Jogadores não veem Estilos antes de perguntar');
  ana.send({ tipo: 'banquete.responder', feralId: besouro.id, pergunta: 0, resposta: 'Ensopado de javali no caldeirão', pedido: { tipo: 'estilo', alvo: 'poderoso' } });
  bia.send({ tipo: 'banquete.responder', feralId: lacada.id, pergunta: 2, resposta: 'Cogumelos do brejo', pedido: { tipo: 'traco', alvo: 'Como ele nos derrubava?' } });
  await espera();
  ok(ana.estado.banquete.monstro.estilos.poderoso === 4, 'Pergunta sobre ESTILO revela PODEROSO 4 (Ancião)');
  ok(guia.estado.banquete.pedidos.length === 1, 'Pergunta sobre TRAÇO vai para a Guia');
  guia.send({ tipo: 'banquete.revelarTraco', pedidoId: guia.estado.banquete.pedidos[0].id, indice: 0 });
  await espera();
  ok(bia.estado.banquete.monstro.totalTracos === 2 && bia.estado.banquete.monstro.tracos[0], 'TRAÇO revelado + total de Traços na primeira vez');
  ana.send({ tipo: 'banquete.escolher', feralId: besouro.id, escolha: 'estilo', alvo: 'poderoso' });
  await espera();
  ok(/graças/.test(ana.ultimoErro()), 'Mutação só depois de dar graças');
  bia.send({ tipo: 'banquete.gracas', texto: '' });
  await espera();
  ana.send({ tipo: 'banquete.escolher', feralId: besouro.id, escolha: 'estilo', alvo: 'poderoso' });
  bia.send({ tipo: 'banquete.escolher', feralId: lacada.id, escolha: 'traco', alvo: 0 });
  await espera();
  ok(guia.estado.ferais[besouro.id].estilos.poderoso === 4, 'Besouro herda PODEROSO 4');
  ok(/INVESTIDA/.test(guia.estado.ferais[lacada.id].tracos), 'Laçada herda o TRAÇO INVESTIDA');
  guia.send({ tipo: 'harmonia.set', valor: 1 });
  guia.send({ tipo: 'banquete.concluir' });
  await espera();
  ok(!guia.estado.banquete && guia.estado.harmonia === 3, 'Banquete concluído: Harmonia volta ao máximo');

  // ---------------------------------------------------------------- Cozinha
  ana.send({ tipo: 'despensa.ingrediente', nome: 'Raiz-de-ferro', qtd: 3, efeito: 'Receba (+1) PODEROSO' });
  await espera();
  const raiz = ana.estado.despensa.ingredientes[0];
  ana.send({ tipo: 'cozinha.preparar', nome: 'Caldo forte', usados: [{ id: raiz.id, qtd: 2 }], efeito: { tipo: 'estilo', alvo: 'poderoso', valor: 1 }, modo: 'guardar', comensais: [besouro.id, lacada.id] });
  await espera();
  const lanche = ana.estado.despensa.lanches[0];
  ok(lanche && lanche.porcoes === 2 && lanche.vigor === 2 && ana.estado.despensa.ingredientes[0].qtd === 1, 'Lanche guardado: 2 porções (mín. Harmonia/ferais), 2 de Vigor');
  guia.send({ tipo: 'feral.vigor', id: besouro.id, op: 'dano', valor: 5 });
  await espera();
  ana.send({ tipo: 'lanche.comer', feralId: besouro.id, lancheId: lanche.id });
  await espera();
  b = guia.estado.ferais[besouro.id];
  ok(b.refeicao?.efeito.alvo === 'poderoso' && guia.estado.despensa.lanches[0].porcoes === 1, 'Comer Lanche: efeito ativo e porção consumida');


  // ---------------------------------------------------------------- Trilha: Temporizadores e Desafios
  guia.send({ tipo: 'tempo.criar', nome: 'Monstro chega ao vilarejo', segmentos: 4, viagem: true });
  await espera();
  const rel = guia.estado.temporizadores[0];
  guia.send({ tipo: 'desafio.criar', nome: 'Desviar a debandada', va: 10, temporizadorId: rel.id, tiquePorTeste: true });
  await espera();
  const des = guia.estado.desafios[0];
  ana.send({ tipo: 'desafio.teste', id: des.id, feralId: besouro.id, estilo: 'ligeiro', habilidade: 'ASSEGURAR', passou: true, A: 6 });
  await espera();
  bia.send({ tipo: 'desafio.teste', id: des.id, feralId: lacada.id, estilo: 'poderoso', habilidade: 'AGARRAR', passou: true, A: 5 });
  await espera();
  let d1 = guia.estado.desafios[0];
  ok(d1.total === 11 && d1.status === 'superado', 'Desafio VA 10: [A] 6 + 5 = 11 → superado');
  ok(guia.estado.temporizadores[0].marcados === 2, 'Desafio com “1 tique por Teste” marcou 2 tiques');

  // Áreas, aprendizado e Rastros
  guia.send({ tipo: 'trilha.area', nome: 'Brejo' });
  await espera();
  guia.send({ tipo: 'trilha.area', nome: 'Pomar' });
  await espera();
  const [brejo, pomar] = guia.estado.trilha.areas;
  ok(guia.estado.trilha.areaAtual === brejo.id, 'Primeira Área vira a Área atual');
  guia.send({ tipo: 'trilha.aprender', areaId: brejo.id, lista: 'forragear', estilo: 'poderoso', valor: true });
  guia.send({ tipo: 'trilha.aprender', areaId: brejo.id, lista: 'viajar', estilo: 'preciso', valor: true });
  guia.send({ tipo: 'trilha.ingrediente', areaId: brejo.id, nome: 'Raiz-do-brejo', estilo: 'poderoso', efeito: 'Receba (+1) PODEROSO' });
  guia.send({ tipo: 'trilha.ingrediente', areaId: brejo.id, nome: 'Cogumelo-fantasma', estilo: 'preciso', efeito: 'Receba Escondido' });
  guia.send({ tipo: 'trilha.monstro', nome: 'Javali-Brasa', areaId: pomar.id });
  guia.send({ tipo: 'trilha.rastros', areaId: brejo.id, tempo: 'Fresco', direcao: pomar.id, descoberto: false });
  await espera();
  let vArea = ana.estado.trilha.areas[0];
  ok(!ana.estado.trilha.monstro && !vArea.rastros, 'Jogadores não veem o Monstro nem Rastros não descobertos');
  ok(vArea.ingredientes[0] && vArea.ingredientes[1] === null, 'Jogadores só veem Ingredientes de ESTILOS aprendidos');
  guia.send({ tipo: 'trilha.rastros', areaId: brejo.id, tempo: 'Fresco', direcao: pomar.id, descoberto: true });
  await espera();
  ok(ana.estado.trilha.areas[0].rastros?.tempo === 'Fresco' && ana.estado.rastrosConhecidos, 'Rastros descobertos aparecem e ligam a iniciativa da matilha');

  // Rodada de viagem
  guia.send({ tipo: 'feral.condicao', id: besouro.id, cond: 'Exposto', valor: 1 });
  guia.send({ tipo: 'feral.condicao', id: besouro.id, cond: 'Ferido', valor: 1 });
  guia.send({ tipo: 'viagem.iniciar' });
  await espera();
  guia.send({ tipo: 'viagem.etapa', etapa: 'colher' });
  await espera();
  ana.send({ tipo: 'viagem.forragear', feralId: besouro.id, estilo: 'sagaz', passou: true, A: 3, ingrediente: 0 });
  await espera();
  ok(/não sabe Forragear/.test(ana.ultimoErro()), 'Forragear só com ESTILO aprendido');
  ana.send({ tipo: 'viagem.forragear', feralId: besouro.id, estilo: 'poderoso', passou: true, A: 3, ingrediente: 0 });
  await espera();
  ok(guia.estado.despensa.ingredientes.find((i) => i.nome === 'Raiz-do-brejo')?.qtd === 3, 'PROCURAR passou: [A] 3 porções na despensa');
  bia.send({ tipo: 'viagem.acampar' });
  await espera();
  b = guia.estado.ferais[besouro.id];
  ok(!b.condicoes.Exposto && b.condicoes.Ferido === 1, 'Acampar remove Condições, menos Ferido');
  guia.send({ tipo: 'viagem.etapa', etapa: 'viajar' });
  await espera();
  const rodada = guia.estado.trilha.rodada;
  const dv = guia.estado.desafios.find((x) => x.id === rodada.desafioId);
  ok(dv.va === 10, 'Seguir viagem: Desafio VA 5 × 2 ferais = 10');
  guia.send({ tipo: 'feral.vigor', id: besouro.id, op: 'curar', valor: 20 });
  await espera();
  const vigorAntes = guia.estado.ferais[besouro.id].vigor;
  ana.send({ tipo: 'desafio.teste', id: dv.id, feralId: besouro.id, estilo: 'ligeiro', habilidade: 'ATRAVESSAR', passou: true, A: 2 });
  bia.send({ tipo: 'desafio.teste', id: dv.id, feralId: lacada.id, estilo: 'preciso', habilidade: 'ATRAVESSAR', passou: true, A: 3 });
  await espera();
  ana.send({ tipo: 'desafio.teste', id: dv.id, feralId: besouro.id, estilo: 'ligeiro', passou: true, A: 9 });
  await espera();
  ok(/já fez seu ATRAVESSAR/.test(ana.ultimoErro()), 'Um ATRAVESSAR por feral na rodada');
  guia.send({ tipo: 'viagem.resultado', rolagem: 3 });
  await espera();
  ok(guia.estado.trilha.rodada.evento.nome === 'Terreno Difícil', 'Falhou (5/10): Evento Perigoso 1d6 = 3 → Terreno Difícil');
  ok(guia.estado.ferais[besouro.id].vigor === vigorAntes - 5, 'Quem viajou com ESTILO não aprendido sofre o VA restante (5)');
  guia.send({ tipo: 'viagem.concluir', proximaId: pomar.id });
  await espera();
  const relFim = guia.estado.temporizadores[0];
  ok(relFim.marcados === 4, 'Fim da rodada com suprimentos: Temporizador de viagem +2 (completo)');
  ok(guia.estado.log.some((l) => /A Caçada começa/.test(l.texto)), 'Matilha entrou na Área do Monstro → aviso de Caçada');
  guia.send({ tipo: 'trilha.moverMonstro', paraId: brejo.id });
  await espera();
  const areas = guia.estado.trilha.areas;
  ok(areas[0].rastros?.tempo === 'Antigo' && areas[1].rastros?.tempo === 'Fresco' && areas[1].rastros.direcao === brejo.id, 'Monstro se move: Frescos viram Antigos, novos Frescos onde ele estava');

  console.log(falhas ? `\n${falhas} falha(s).` : '\nTudo certo.');
  console.log('\nÚltimas linhas do log:');
  guia.estado.log.slice(-5).forEach((l) => console.log('  ·', l.texto));
  [guia, ana, bia].forEach((c) => c.ws.close());
  process.exitCode = falhas ? 1 : 0;
})();
