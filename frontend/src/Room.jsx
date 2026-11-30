import { useState } from 'react';
import Card, { suitSymbol } from './Card.jsx';

const RANK_ORDER = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'W'];
const SUIT_ORDER = ['H', 'D', 'C', 'S'];
const sortHand = (h) =>
  [...h].sort((a, b) => {
    const sa = a.suit ? SUIT_ORDER.indexOf(a.suit) : 9;
    const sb = b.suit ? SUIT_ORDER.indexOf(b.suit) : 9;
    return sa - sb || RANK_ORDER.indexOf(a.rank) - RANK_ORDER.indexOf(b.rank);
  });

export default function Room({ room, me, emit, onLeft }) {
  const [err, setErr] = useState('');
  const isHost = room.hostId === me.id;

  const act = async (ev, payload) => {
    const r = await emit(ev, payload);
    setErr(r?.error || '');
    return r;
  };
  const leave = async () => {
    await emit('room:leave');
    onLeft();
  };

  if (!room.game) {
    return (
      <div className="panel center">
        <h2>Stanza <span className="code">{room.code}</span></h2>
        <p className="muted">Condividi il codice con gli amici (2–6 giocatori).</p>
        <ul className="players">
          {room.players.map((p) => (
            <li key={p.id}>
              <span>{p.isBot ? '🤖 ' : ''}{p.username}{p.id === room.hostId && ' 👑'}{p.id === me.id && ' (tu)'}</span>
              {isHost && p.isBot && (
                <button className="link" onClick={() => act('room:removeBot', p.id)}>Rimuovi</button>
              )}
            </li>
          ))}
        </ul>
        {isHost ? (
          <div className="controls">
            <button onClick={() => act('room:start')} disabled={room.players.length < 2}>Avvia partita</button>
            <button className="ghost" onClick={() => act('room:addBot')} disabled={room.players.length >= 6}>Aggiungi bot</button>
          </div>
        ) : (
          <p className="muted">In attesa che l'host avvii la partita…</p>
        )}
        {err && <p className="err">{err}</p>}
        <button className="ghost" onClick={leave}>Esci dalla stanza</button>
      </div>
    );
  }

  return <Table room={room} me={me} isHost={isHost} act={act} leave={leave} err={err} />;
}

function Table({ room, me, isHost, act, leave, err }) {
  const g = room.game;
  const [dernier, setDernier] = useState(false);
  const [picking, setPicking] = useState(null);

  const myTurn = g.turn === me.id && g.winner == null;
  const winner = g.order.find((p) => p.id === g.winner);
  const hand = sortHand(g.hand);

  const play = async (card, suit) => {
    setPicking(null);
    const r = await act('game:play', { cardId: card.id, suit, dernier });
    if (!r?.error) setDernier(false);
  };
  const onCard = (card) => {
    if (!myTurn || !g.playable.includes(card.id)) return;
    if (card.rank === 'J' || card.rank === 'W') setPicking(card);
    else play(card);
  };

  return (
    <div className="table">
      <div className="seats">
        {g.order.map((p) => (
          <div key={p.id} className={`seat ${p.id === g.turn && g.winner == null ? 'turn' : ''}`}>
            <b>{p.isBot ? '🤖 ' : ''}{p.name}{p.id === me.id && ' (tu)'}</b>
            <span>🂠 {p.count}</span>
          </div>
        ))}
        <div className="dir" title="Senso di gioco">{g.dir === 1 ? '↻' : '↺'}</div>
      </div>

      <div className="center-area">
        <div className="pile">
          <button className="card back" onClick={() => act('game:draw')} disabled={!myTurn} title="Pesca">
            <span className="count">{g.deckCount}</span>
          </button>
          <small>{g.pending > 0 ? `Pesca ${g.pending}` : 'Pesca'}</small>
        </div>
        <div className="pile">
          <Card card={g.top} disabled />
          <small className={g.suit === 'H' || g.suit === 'D' ? 'redtxt' : ''}>Seme: {suitSymbol(g.suit)}</small>
        </div>
      </div>

      <p className="status">
        {g.winner != null ? '' : myTurn
          ? g.pending > 0
            ? `Tocca a te: gioca un A o un Jolly, oppure pesca ${g.pending} carte`
            : 'Tocca a te!'
          : `Turno di ${g.order.find((p) => p.id === g.turn)?.name ?? '…'}`}
      </p>
      {err && <p className="err">{err}</p>}

      <div className="hand">
        {hand.map((c) => (
          <Card key={c.id} card={c} playable={myTurn && g.playable.includes(c.id)} disabled={!myTurn || !g.playable.includes(c.id)} onClick={() => onCard(c)} />
        ))}
      </div>

      <div className="controls">
        <button className={`dernier ${dernier ? 'on' : ''} ${g.hand.length === 2 && myTurn ? 'pulse' : ''}`} onClick={() => setDernier(!dernier)}>
          DERNIER{dernier ? ' ✓' : ''}
        </button>
        <button className="ghost" onClick={leave}>Abbandona</button>
      </div>

      <ul className="log">{g.log.map((l, i) => <li key={i}>{l}</li>)}</ul>

      {picking && (
        <div className="overlay">
          <div className="panel center">
            <h2>Scegli il seme</h2>
            <div className="suits">
              {['H', 'D', 'C', 'S'].map((s) => (
                <button key={s} className={s === 'H' || s === 'D' ? 'suitbtn red' : 'suitbtn'} onClick={() => play(picking, s)}>{suitSymbol(s)}</button>
              ))}
            </div>
            <button className="ghost" onClick={() => setPicking(null)}>Annulla</button>
          </div>
        </div>
      )}

      {g.winner != null && (
        <div className="overlay">
          <div className="panel center">
            <h2>{g.winner === me.id ? '🏆 Hai vinto!' : `${winner?.name ?? 'Qualcuno'} ha vinto`}</h2>
            {isHost ? (
              <button onClick={() => act('room:start')} disabled={room.players.length < 2}>Rivincita</button>
            ) : (
              <p className="muted">L'host può avviare la rivincita…</p>
            )}
            <button className="ghost" onClick={leave}>Esci</button>
          </div>
        </div>
      )}
    </div>
  );
}
