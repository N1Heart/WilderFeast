# Wilderfeast · Mesa

Tabuleiro on-line para Wilderfeast. Quem sobe o servidor é a Guia; os jogadores entram pelo navegador (PC ou celular) e cada um controla o próprio feral. Os dados continuam na mesa: o app registra os resultados e aplica as regras.

## Rodando

```bash
npm install
npm start
```

O terminal mostra dois endereços:

```
Guia (você):   http://localhost:3000/?guia=3f9c1a2b7e44
Jogadores:     http://192.168.0.12:3000/
```

- **Guia:** abra o link com `?guia=…`. A chave fica em `data/chave-guia.txt` (ou defina `GM_KEY=...`).
- **Jogadores:** abrem o segundo endereço, digitam o nome e criam o feral. O navegador guarda um token, então dar F5 ou cair o Wi-Fi não faz ninguém perder o personagem.
- **Pela internet:** use um túnel (Tailscale, Cloudflare Tunnel, `ngrok http 3000`).
- Porta: `PORT=8080 npm start`.

## Módulos

```
server.js                núcleo: conexões, persistência, jogadores, fichas dos ferais
src/rules.js             regras puras (matemática do Dano, Vigor, movimento, alvo, estágios, Traços)
src/modulos/cacada.js    A Caçada (cap. 5): combate, rodadas, ataques, retirada, Bestiário
src/modulos/banquete.js  O Banquete (cap. 6): banquete feral, despensa, cozinha, Lanches
src/modulos/trilha.js    A Trilha (cap. 4) + Desafios e Temporizadores (cap. 3)
public/nucleo.js         cliente: conexão, render, fichas, registro de módulos
public/tabuleiro.js      controle de combate em SVG
public/cacada.js         cliente do módulo Caçada
public/banquete.js       cliente do módulo Banquete
public/trilha.js         cliente do módulo Trilha (vista com relógios e Desafios)
```

Cada módulo do servidor recebe os handlers e uma `api` comum (estado, log, permissões e eventos como `dano`, `comerLanche` e `feralExcluido`). Ele devolve sua parte da visão de cada jogador. Os módulos do cliente chamam `WF.registrar({ abas, paineis, fn, blocoFeral, topo, aoRender })`. Para criar um módulo novo (o Recesso, por exemplo), basta seguir o mesmo formato.

## A Trilha, Desafios e Temporizadores

Fora do combate, a área do tabuleiro vira a vista da Trilha. Ela mostra a Região, a Área atual, a etapa da rodada de viagem, os relógios, os Desafios e o mapa de Áreas em bolhas. Em combate, os relógios e os Desafios abertos aparecem pequenos no canto do tabuleiro.

**Temporizadores (N-Tiques, p. 48).** A Guia cria um relógio de 4 a 12 segmentos e marca os tiques com um clique.
- **secreto:** só a Guia vê.
- **viagem:** avança 1 tique por rodada de viagem, e 2 se a matilha colher suprimentos.
- **recomeça:** quando completa, volta a zero e conta as voltas. Serve, por exemplo, para o Monstro andar uma Área a cada volta.

**Desafios (VA).** O VA é 10 para um Desafio curto, 30 para uma sessão e 50 para várias sessões.
- Cada jogador registra o próprio Teste (ESTILO, HABILIDADE, passou ou falhou, e o [A]), e o [A] de quem passou entra no total. A barra mostra quem contribuiu com quanto.
- O Desafio é superado quando o total alcança o VA.
- Se estiver preso a um Temporizador, pode marcar 1 tique por Teste. Se o relógio completar antes, o Desafio fracassa.

**Áreas e Rastros**
- **Áreas:** cada uma tem tamanho (o VA da viagem dobra nas grandes e cai pela metade nas pequenas), rotas e notas. Também guarda os ESTILOS aprendidos para Forragear e Viajar e uma tabela de Ingredientes. Os jogadores só veem os Ingredientes que dá para colher com os ESTILOS já aprendidos.
- **Rastros:** são Frescos ou Antigos, com direção, e ficam ocultos até a matilha descobrir. O Monstro aparece só para a Guia.
- **"Mover Monstro":** aplica a regra da p. 55. Os Rastros Antigos somem, os Frescos envelhecem e o Monstro deixa novos Frescos na Área de onde saiu. Se ele entrar na Área da matilha, o app avisa que começa A Caçada.
- **Iniciativa:** se a matilha descobriu Rastros, o formulário da Caçada já vem com a iniciativa da matilha marcada.

**Rodada de viagem**
1. **Trilhar.** A Guia marca o que a matilha aprendeu em cena (ESTILOS para Forragear e Viajar) e se ela descobriu os Rastros.
2. **Colher suprimentos.**
   - **Forragear:** cada feral faz um PROCURAR com um ESTILO aprendido na Área. Se passar, [A] porções do Ingrediente vão para a despensa.
   - **Acampar:** remove as Condições (menos Dissonante e Ferido) e devolve Durabilidade aos UTENSÍLIOS igual à Harmonia. Depois a matilha cozinha na aba Cozinha.
3. **Seguir viagem.** O app abre um Desafio com VA 5 × número de ferais, e cada feral faz um ATRAVESSAR. Se o Desafio falhar, quem viajou com um ESTILO não aprendido sofre Dano igual ao VA que faltou.
4. **Evento.** O app rola 1d6 (ou a Guia informa o resultado): Evento Pacífico se o Desafio foi superado, Perigoso se falhou. Cada Evento vem com atalhos:
   - +1 de Vigor para todos;
   - criar um Desafio de VA 10 ou 30;
   - reabrir o Desafio de viagem no Terreno Difícil;
   - Harmonia −1 se a matilha abandonar o monstro ferido.
5. **Concluir.** A Guia escolhe a próxima Área e os Temporizadores de viagem avançam.

## A Caçada

O tabuleiro é o próprio controle de combate: Monstro no centro, faixas de 0 a 4 Pernadas e uma faixa para quem está em outro Terreno.

**Rodadas**
- Primeira rodada: só o lado com a iniciativa age. Com Rastros, a matilha começa de 2 a 4 Pernadas e cada feral tem 1 Ação. Sem Rastros, o Monstro tem 3 Ações.
- Ferais e Monstro alternam, sem ordem fixa entre os ferais. Cada feral tem 3 Ações (+1 se Preparou, menos o nível de Atordoado). O Monstro faz turnos curtos (1 Ação) ou completos (3 Ações). O limite de turnos completos por rodada depende do estágio.
- **Rodada de retirada:** quem marcar "Recuar no fim da rodada" provoca uma rodada de retirada, e o lado que não recua tem a iniciativa. Ao final, os ferais que recuaram saem da Caçada. Se o Monstro recuou, ou se a matilha inteira saiu, ele fica guardado com Vigor, Durabilidade e Condições, pronto para ser retomado.

**Ataques**
- Clicar em ⚔ gasta as Ações. Depois de rolar os dados, informe o [A] e se acertou ou errou. O app aplica o efeito do ESTILO:
  - **PODEROSO:** [A] × 2 de Dano.
  - **PRECISO:** [A] de Dano à Parte.
  - **LIGEIRO:** [A] de Dano.
  - **SAGAZ:** [A] de Dano à Parte.
  - Errar um PODEROSO ou um SAGAZ deixa o atacante Exposto.
- O alvo do Dano à Parte depende de quem ataca. Quando é um feral, ele escolhe a PARTE do Monstro. Quando é o Monstro, o golpe acerta o UTENSÍLIO do alvo.
- Um UTENSÍLIO quebrado, ou uma PARTE cujo "Se Quebrada" diz "metade do Dano", reduz o Dano à metade sozinho.

**Matemática (p. 45):** o resultado sempre arredonda para cima. Efeitos de dobrar e de reduzir à metade se somam e se cancelam: duas dobras = ×3, duas metades = ÷3, uma dobra e uma metade = nada. Exposto, Guarda, PODEROSO e quebras entram sozinhos. Outros efeitos (Traços, PARTES passivas como CASCO) vão nos campos de dobras e metades extras.

**Ferido 3**
- O feral escolhe entre permanecer caído (não age, e o Dano não o mata) e forçar a barra (age normalmente, mas o próximo Dano o mata).
- Monstros sempre forçam a barra.
- Se o alvo do Monstro cai, ele escolhe um novo alvo na hora.
- Quando o Monstro morre, aparece o botão do Banquete.

## O Banquete

1. A Guia começa o Banquete pelo Monstro abatido, por um Monstro guardado ou por um modelo do Bestiário. Todos são levados para a aba Banquete.
2. Cada jogador responde em cena uma das cinco perguntas do livro. A mesma pergunta pode voltar, desde que com outra resposta. Cada resposta vale uma pergunta à Guia:
   - **ESTILO** ou **HABILIDADE:** o app revela o valor automaticamente.
   - **TRAÇO:** a Guia escolhe qual revelar. Na primeira vez, o app também mostra quantos Traços o Monstro tem.
3. Alguém dá graças. Se o texto ficar em branco, o app usa a Prece de Garra Velha.
4. Cada feral herda +1 nível em algo revelado em que o Monstro o supere: um ESTILO, uma HABILIDADE ou um TRAÇO. O TRAÇO ZÊNITE não pode ser herdado. Em vez disso, o feral pode ceder a porção a uma Comunidade ou a uma NPC.
5. A Guia conclui o Banquete. A Harmonia volta ao máximo e os efeitos de refeições anteriores acabam.

## Cozinha

- **Despensa compartilhada:** Ingredientes com porções e uma descrição do efeito, além dos Lanches.
- **Cozinhar:** escolha os Ingredientes (cada um recupera 1 de Vigor) e um único efeito:
  - +X em um ESTILO, uma HABILIDADE ou um TRAÇO (dura até a próxima refeição);
  - receber ou remover uma Condição;
  - recuperar Durabilidade.
- **Servir fresca:** quem está à mesa recupera o Vigor e recebe o efeito. Se a matilha reforçou um vínculo durante a refeição, a Harmonia sobe 1.
- **Guardar como Lanche:** as porções são o menor valor entre a Harmonia e o número de ferais presentes.
- **Comer um Lanche:** em combate custa 1 Ação (pelo painel do feral); fora de combate, coma pela aba Cozinha.

## Informação oculta

- **Durante a Caçada:** os jogadores veem o nome do Monstro, as PARTES (e se quebraram), as Condições e o alvo. Se o Monstro estiver Escondido, o alvo também fica oculto.
- **No Banquete:** os jogadores veem só o que foi revelado.

O servidor envia a cada conexão apenas o que ela pode ver.

## Bestiário

Cadastre a ficha **Adulta** do livro. O estágio (Jovem, Ancião ou Zênite) é escolhido ao começar a Caçada. Escreva os Traços como no livro (`AMEAÇAR 2. (Custo: …) …`): é assim que o Banquete reconhece o nome e o nível de cada um. O arquivo é `data/biblioteca.json` e vem com um monstro de exemplo inventado.

## Teste

`npm test` roda uma Caçada completa até o Banquete e a Cozinha, e depois uma rodada de viagem com Temporizador e Desafio, contra um servidor ligado e **com o estado zerado** (apague `data/estado.json` antes).

## Protocolo (WebSocket em `/ws`)

O cliente manda `{ "tipo": "...", ...dados }`. Quando um comando funciona, o servidor envia `{ tipo: "estado" }` para todo mundo. Quando falha, só quem pediu recebe `{ tipo: "erro", mensagem }`, e o estado volta exatamente ao que era antes.

- Núcleo: `ola`, `entrar`, `jogador.remover`, `harmonia.set`, `feral.criar|atualizar|excluir|dono|condicao|vigor`, `log.msg`
- Caçada: `combate.iniciar|rodada|alvo|recuar|entrar|sair|encerrar`, `token.posicionar`, `mover`, `terreno`, `agrupar`, `acao`, `ataque.resolver|cancelar`, `monstro.turno|mover|terreno|acao|dano|condicao|atualizar`, `biblioteca.salvar|excluir`
- Banquete: `banquete.iniciar|responder|revelarTraco|gracas|escolher|concluir|cancelar`, `despensa.ingrediente|lanche`, `cozinha.preparar`, `lanche.comer`
- Trilha: `tempo.criar|marcar|atualizar|excluir`, `desafio.criar|teste|ajustar|excluir|limpar`, `trilha.regiao|area|aprender|ingrediente|rastros|monstro|moverMonstro|irPara`, `viagem.iniciar|etapa|forragear|acampar|resultado|evento|vigorTodos|reabrir|concluir|cancelar`
