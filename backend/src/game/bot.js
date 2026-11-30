// Giocatore automatico. Decide la mossa tramite l'API GROQ (se GROQ_API_KEY è
// impostata) e in ogni caso ha un fallback euristico così il gioco non si blocca
// mai, nemmeno senza chiave o in caso di errore/rete lenta.
import { SUITS, viewFor } from './engine.js';

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const DEFAULT_MODEL = 'openai/gpt-oss-20b';
const SUIT_NAME = { H: 'cuori', D: 'quadri', C: 'fiori', S: 'picche' };
const SPECIAL = new Set(['A', '7', 'J', 'Q', 'K', 'W']);

const cardName = (c) => (c.rank === 'W' ? 'Jolly' : `${c.rank} di ${SUIT_NAME[c.suit]}`);

// --- Euristica -------------------------------------------------------------
// Strategia semplice ma sensata: se c'è una penalità pendente gioca l'A/Jolly
// obbligato; altrimenti conserva le carte speciali e libera quelle normali,
// preferendo restare nel seme in corso. Dichiara DERNIER quando resta con 1 carta.
export function heuristicMove(game, botId) {
  const view = viewFor(game, botId);
  const me = game.players.find((p) => p.id === botId);
  if (!me) return { draw: true };
  const playable = me.hand.filter((c) => view.playable.includes(c.id));
  if (!playable.length) return { draw: true };

  const suitCount = { H: 0, D: 0, C: 0, S: 0 };
  for (const c of me.hand) if (c.suit) suitCount[c.suit]++;
  const bestSuit = () => SUITS.reduce((a, s) => (suitCount[s] > suitCount[a] ? s : a), SUITS[0]);

  const score = (c) => {
    let s = 0;
    if (view.pending > 0 && (c.rank === 'A' || c.rank === 'W')) s += 100; // mossa forzata
    if (SPECIAL.has(c.rank)) s -= 10; // tieni le speciali per dopo
    if (c.suit && c.suit === view.suit) s += 2; // resta nel seme
    return s;
  };
  const card = [...playable].sort((a, b) => score(b) - score(a))[0];
  const needsSuit = card.rank === 'J' || card.rank === 'W';
  return { cardId: card.id, suit: needsSuit ? bestSuit() : null, dernier: me.hand.length === 2 };
}

// --- GROQ ------------------------------------------------------------------
const SYSTEM = `Sei un giocatore esperto del gioco di carte DERNIER e giochi per vincere.
Regole: si gioca una carta dello stesso SEME o dello stesso VALORE della carta in cima agli scarti.
Carte speciali: A = il prossimo pesca 3; 7 = il giocatore precedente pesca 1; J = cambi seme;
Q = il prossimo salta il turno; K = inverti il giro; Jolly = il prossimo pesca 5 e cambi seme.
Se c'è una penalità pendente (pending > 0) puoi giocare SOLO un A o un Jolly, altrimenti devi pescare.
Se dopo la giocata ti resta 1 sola carta devi dichiarare DERNIER, altrimenti peschi 2 carte di penalità.
Rispondi ESCLUSIVAMENTE con un oggetto JSON valido, senza altro testo.`;

function buildPrompt(view, handInfo) {
  return `Stato della partita:
${JSON.stringify(
    {
      carta_in_cima: cardName(view.top),
      seme_in_corso: SUIT_NAME[view.suit],
      penalita_pendente: view.pending,
      carte_in_mano: handInfo,
      numero_carte_avversari: view.order
        .filter((p) => p.id !== view.me)
        .map((p) => ({ nome: p.name, carte: p.count })),
    },
    null,
    2
  )}

Gioca una carta tra quelle con "giocabile": true. Rispondi con:
{"cardId": <id numerico>, "suit": "<H|D|C|S>" (obbligatorio SOLO se giochi J o Jolly), "dernier": true|false}
Se non puoi giocare alcuna carta, rispondi: {"draw": true}`;
}

function normalize(parsed, view) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.draw) return { draw: true };
  const cardId = Number(parsed.cardId);
  if (!Number.isInteger(cardId) || !view.playable.includes(cardId)) return null;
  const card = view.hand.find((c) => c.id === cardId);
  const needsSuit = card && (card.rank === 'J' || card.rank === 'W');
  let suit = null;
  if (needsSuit) {
    suit = SUITS.includes(parsed.suit) ? parsed.suit : null;
    if (!suit) return null;
  }
  return { cardId, suit, dernier: !!parsed.dernier };
}

async function groqMove(game, botId) {
  const key = process.env.GROQ_API_KEY;
  if (!key) return null;
  const model = process.env.GROQ_MODEL || DEFAULT_MODEL;
  const view = viewFor(game, botId);
  const handInfo = view.hand.map((c) => ({ id: c.id, carta: cardName(c), giocabile: view.playable.includes(c.id) }));

  const body = {
    model,
    temperature: 0.3,
    max_completion_tokens: 200,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: buildPrompt({ ...view, me: botId }, handInfo) },
    ],
  };
  // I modelli reasoning (gpt-oss/qwen) richiedono di separare il ragionamento in JSON mode.
  if (model.includes('gpt-oss')) Object.assign(body, { reasoning_effort: 'low', reasoning_format: 'hidden' });
  else if (model.includes('qwen')) body.reasoning_effort = 'none';

  const res = await fetch(GROQ_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`GROQ ${res.status}: ${await res.text().catch(() => '')}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content ?? '';
  return normalize(JSON.parse(text), view);
}

// Restituisce sempre una mossa valida: {cardId, suit, dernier} oppure {draw:true}.
export async function chooseMove(game, botId) {
  if (process.env.GROQ_API_KEY) {
    try {
      const move = await groqMove(game, botId);
      if (move) return move;
    } catch (e) {
      console.error('Bot GROQ non disponibile, uso euristica:', e.message);
    }
  }
  return heuristicMove(game, botId);
}
