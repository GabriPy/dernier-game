import { useEffect, useState } from 'react';
import { api } from './api.js';

export default function Lobby({ session, emit }) {
  const [me, setMe] = useState(session.user);
  const [board, setBoard] = useState([]);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');

  useEffect(() => {
    const token = session.token;
    api('/users/me', { token }).then(setMe).catch(() => {});
    api('/users/leaderboard', { token }).then(setBoard).catch(() => {});
  }, [session.token]);

  const run = async (ev, payload) => {
    const r = await emit(ev, payload);
    setErr(r?.error || '');
  };

  return (
    <div className="lobby">
      <div className="panel">
        <h2>Ciao, {me.username}</h2>
        <p className="muted">Vittorie: <b>{me.wins}</b> · Sconfitte: <b>{me.losses}</b></p>
        <button onClick={() => run('room:create')}>Crea una stanza</button>
        <div className="row">
          <input placeholder="Codice stanza" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
          <button onClick={() => run('room:join', code)} disabled={code.length < 4}>Entra</button>
        </div>
        {err && <p className="err">{err}</p>}
      </div>

      <div className="panel">
        <h2>Classifica</h2>
        {board.length === 0 && <p className="muted">Nessuna partita giocata, per ora.</p>}
        <ol className="board">
          {board.map((b) => (
            <li key={b.username}><span>{b.username}</span><span>{b.wins}V / {b.losses}S</span></li>
          ))}
        </ol>
      </div>

      <div className="panel rules">
        <h2>Regole</h2>
        <p>Gioca una carta dello stesso <b>seme</b> o <b>valore</b> di quella in cima agli scarti. Chi finisce le carte vince. Se non puoi (o non vuoi) giocare, pesca: il turno passa.</p>
        <p><b>A</b> il prossimo pesca 3 (cumulabile con A/Jolly) · <b>7</b> il giocatore precedente pesca 1 · <b>J</b> cambia seme · <b>Q</b> salta il prossimo · <b>K</b> inverte il giro · <b>Jolly</b> il prossimo pesca 5 e cambi seme.</p>
        <p>Giocando la <b>penultima carta</b> attiva DERNIER, altrimenti peschi 2 carte.</p>
      </div>
    </div>
  );
}
