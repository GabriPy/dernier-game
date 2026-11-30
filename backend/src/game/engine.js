// Motore di gioco puro (nessuna dipendenza da socket/db).
// Regole: stesso seme o stesso valore. Speciali:
//  A = il prossimo pesca 3 (cumulabile con altri A/Jolly)
//  7 = il giocatore precedente pesca 1
//  J = cambia seme   Q = salta il prossimo   K = inverte il giro (con 2 giocatori = salto)
//  Jolly = il prossimo pesca 5 (cumulabile con A/Jolly) + cambia seme
//  Penultima carta: va detto DERNIER, altrimenti si pescano 2 carte.

export const SUITS = ['H', 'D', 'C', 'S'];
export const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
const SYM = { H: '♥', D: '♦', C: '♣', S: '♠' };
const SUIT_NAME = { H: 'cuori', D: 'quadri', C: 'fiori', S: 'picche' };
const SPECIAL = new Set(['A', '7', 'J', 'Q', 'K', 'W']);
const HAND_SIZE = 7;

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createDeck() {
  const d = [];
  let id = 0;
  for (const s of SUITS) for (const r of RANKS) d.push({ id: id++, rank: r, suit: s });
  d.push({ id: id++, rank: 'W', suit: null }, { id: id++, rank: 'W', suit: null });
  return shuffle(d);
}

const label = (c) => (c.rank === 'W' ? 'Jolly' : `${c.rank}${SYM[c.suit]}`);

function say(game, msg) {
  game.log.push(msg);
  if (game.log.length > 30) game.log.shift();
}

export function createGame(list) {
  const deck = createDeck();
  const players = shuffle(list.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, hand: [] })));
  for (let i = 0; i < HAND_SIZE; i++) for (const p of players) p.hand.push(deck.pop());
  let first = deck.pop();
  while (SPECIAL.has(first.rank)) {
    deck.unshift(first);
    first = deck.pop();
  }
  const game = { players, deck, discard: [first], turn: 0, dir: 1, suit: first.suit, pending: 0, winner: null, log: [] };
  say(game, `Si parte! Inizia ${players[0].name}`);
  return game;
}

function drawCards(game, p, n) {
  let got = 0;
  for (let i = 0; i < n; i++) {
    if (!game.deck.length) {
      const top = game.discard.pop();
      game.deck = shuffle(game.discard);
      game.discard = [top];
      if (!game.deck.length) break;
    }
    p.hand.push(game.deck.pop());
    got++;
  }
  return got;
}

export function canPlay(game, card) {
  if (game.pending > 0) return card.rank === 'A' || card.rank === 'W';
  if (card.rank === 'W') return true;
  const top = game.discard[game.discard.length - 1];
  return card.suit === game.suit || card.rank === top.rank;
}

function step(game, steps = 1) {
  const n = game.players.length;
  game.turn = (((game.turn + game.dir * steps) % n) + n) % n;
}

export function playCard(game, playerId, cardId, chosenSuit, dernier) {
  if (game.winner != null) return { error: 'Partita finita' };
  if (game.players[game.turn].id !== playerId) return { error: 'Non è il tuo turno' };
  const p = game.players[game.turn];
  const card = p.hand.find((c) => c.id === cardId);
  if (!card) return { error: 'Carta non in mano' };
  if (!canPlay(game, card)) return { error: 'Carta non giocabile' };
  const choosesSuit = card.rank === 'J' || card.rank === 'W';
  if (choosesSuit && !SUITS.includes(chosenSuit)) return { error: 'Scegli un seme' };

  p.hand = p.hand.filter((c) => c.id !== cardId);
  game.discard.push(card);
  game.suit = choosesSuit ? chosenSuit : card.suit;
  say(game, `${p.name} gioca ${label(card)}${choosesSuit ? ` (seme: ${SUIT_NAME[chosenSuit]})` : ''}`);

  if (p.hand.length === 0) {
    game.winner = p.id;
    say(game, `${p.name} ha vinto!`);
    return { ok: true };
  }
  if (p.hand.length === 1) {
    if (dernier) say(game, `${p.name}: DERNIER!`);
    else {
      drawCards(game, p, 2);
      say(game, `${p.name} non ha detto DERNIER: pesca 2 carte`);
    }
  }

  const n = game.players.length;
  switch (card.rank) {
    case 'A':
      game.pending += 3;
      step(game);
      break;
    case 'W':
      game.pending += 5;
      step(game);
      break;
    case '7': {
      const prev = game.players[(((game.turn - game.dir) % n) + n) % n];
      drawCards(game, prev, 1);
      say(game, `${prev.name} pesca 1 carta (7)`);
      step(game);
      break;
    }
    case 'Q':
      step(game);
      say(game, `${game.players[game.turn].name} salta il turno`);
      step(game);
      break;
    case 'K':
      game.dir *= -1;
      say(game, 'Il giro si inverte');
      step(game, n === 2 ? 2 : 1);
      break;
    default:
      step(game);
  }
  return { ok: true };
}

export function drawAction(game, playerId) {
  if (game.winner != null) return { error: 'Partita finita' };
  if (game.players[game.turn].id !== playerId) return { error: 'Non è il tuo turno' };
  const p = game.players[game.turn];
  const penalty = game.pending > 0;
  const got = drawCards(game, p, penalty ? game.pending : 1);
  say(game, penalty ? `${p.name} pesca ${got} carte di penalità` : `${p.name} pesca una carta`);
  game.pending = 0;
  step(game);
  return { ok: true };
}

export function removePlayer(game, playerId) {
  const idx = game.players.findIndex((p) => p.id === playerId);
  if (idx < 0) return;
  const [p] = game.players.splice(idx, 1);
  game.deck.unshift(...p.hand);
  say(game, `${p.name} ha lasciato la partita`);
  if (game.winner != null) return;
  if (game.players.length === 1) {
    game.winner = game.players[0].id;
    say(game, `${game.players[0].name} ha vinto!`);
    return;
  }
  if (idx < game.turn) game.turn--;
  else if (idx === game.turn) {
    game.pending = 0;
    if (game.dir === -1) game.turn--;
  }
  const n = game.players.length;
  game.turn = ((game.turn % n) + n) % n;
}

export function viewFor(game, playerId) {
  const me = game.players.find((p) => p.id === playerId);
  return {
    hand: me ? me.hand : [],
    playable: me ? me.hand.filter((c) => canPlay(game, c)).map((c) => c.id) : [],
    top: game.discard[game.discard.length - 1],
    suit: game.suit,
    turn: game.players[game.turn]?.id ?? null,
    dir: game.dir,
    pending: game.pending,
    deckCount: game.deck.length,
    winner: game.winner,
    order: game.players.map((p) => ({ id: p.id, name: p.name, isBot: !!p.isBot, count: p.hand.length })),
    log: game.log.slice(-8),
  };
}
