import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import Auth from './Auth.jsx';
import Lobby from './Lobby.jsx';
import Room from './Room.jsx';

const KEY = 'dernier_session';
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
};

export default function App() {
  const [session, setSession] = useState(load);
  const [room, setRoom] = useState(null);
  const [online, setOnline] = useState(false);
  const sock = useRef(null);

  const logout = useCallback(() => {
    localStorage.removeItem(KEY);
    setSession(null);
    setRoom(null);
  }, []);

  const login = (s) => {
    localStorage.setItem(KEY, JSON.stringify(s));
    setSession(s);
  };

  useEffect(() => {
    if (!session) return;
    const s = io({ auth: { token: session.token } });
    sock.current = s;
    s.on('connect', () => setOnline(true));
    s.on('disconnect', () => setOnline(false));
    s.on('connect_error', (e) => {
      if (e.message === 'unauthorized') logout();
    });
    s.on('room:state', setRoom);
    return () => {
      s.disconnect();
      sock.current = null;
    };
  }, [session?.token, logout]);

  const emit = useCallback(
    (ev, payload) =>
      new Promise((resolve) => {
        const s = sock.current;
        if (!s) return resolve({ error: 'Non connesso' });
        if (payload === undefined) s.emit(ev, resolve);
        else s.emit(ev, payload, resolve);
      }),
    []
  );

  if (!session) return <Auth onAuth={login} />;

  return (
    <div className="app">
      <header>
        <h1>DERNIER</h1>
        <div className="who">
          <span className={online ? 'dot on' : 'dot'} title={online ? 'Connesso' : 'Disconnesso'} />
          {session.user.username}
          <button className="link" onClick={logout}>Esci</button>
        </div>
      </header>
      {room ? (
        <Room room={room} me={session.user} emit={emit} onLeft={() => setRoom(null)} />
      ) : (
        <Lobby session={session} emit={emit} />
      )}
    </div>
  );
}
