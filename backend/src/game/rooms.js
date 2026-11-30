import { pool } from '../db.js';
import { verify } from '../auth.js';
import { createGame, playCard, drawAction, removePlayer, viewFor } from './engine.js';
import { chooseMove } from './bot.js';

const MAX_PLAYERS = 6;
const BOT_DELAY = 1200; // ms di "riflessione" del bot prima di giocare
const rooms = new Map(); // codice -> stanza
const userRoom = new Map(); // userId -> codice

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function newCode() {
  let c;
  do {
    c = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
  } while (rooms.has(c));
  return c;
}

function publish(io, room) {
  const players = room.players.map((x) => ({
    id: x.id,
    username: x.username,
    isBot: !!x.isBot,
    connected: x.isBot ? true : !!x.socketId,
  }));
  for (const p of room.players) {
    if (!p.socketId) continue;
    io.to(p.socketId).emit('room:state', {
      code: room.code,
      hostId: room.hostId,
      status: room.status,
      players,
      game: room.game ? viewFor(room.game, p.id) : null,
    });
  }
}

async function recordResult(room) {
  const g = room.game;
  const humans = room.gamePlayerIds;
  try {
    if (humans.includes(g.winner)) await pool.query('UPDATE users SET wins = wins + 1 WHERE id = $1', [g.winner]);
    const losers = humans.filter((id) => id !== g.winner);
    if (losers.length) await pool.query('UPDATE users SET losses = losses + 1 WHERE id = ANY($1::int[])', [losers]);
  } catch (e) {
    console.error('Errore salvataggio statistiche', e);
  }
}

function afterAction(io, room) {
  if (room.game && room.game.winner != null && !room.recorded) {
    room.recorded = true;
    room.status = 'finished';
    recordResult(room);
  }
  publish(io, room);
  maybeRunBot(io, room);
}

// Se è il turno di un bot, pianifica la sua mossa dopo un breve ritardo.
function maybeRunBot(io, room) {
  const g = room.game;
  if (!g || room.status !== 'playing' || g.winner != null) return;
  const current = g.players[g.turn];
  if (!current?.isBot || room.botTimer) return;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    runBotTurn(io, room, current.id).catch((e) => console.error('Errore turno bot', e));
  }, BOT_DELAY);
}

async function runBotTurn(io, room, botId) {
  const g = room.game;
  if (!g || room.status !== 'playing' || g.winner != null) return;
  if (g.players[g.turn]?.id !== botId) return;

  const move = await chooseMove(g, botId);

  // Il turno potrebbe essere cambiato durante l'attesa (es. un umano abbandona).
  const game = room.game;
  if (!game || room.status !== 'playing' || game.winner != null) return;
  if (game.players[game.turn]?.id !== botId) return;

  if (move && move.cardId != null) {
    const r = playCard(game, botId, move.cardId, move.suit, !!move.dernier);
    if (r.error) drawAction(game, botId);
  } else {
    drawAction(game, botId);
  }
  afterAction(io, room);
}

function dropRoom(room) {
  clearTimeout(room.timer);
  clearTimeout(room.botTimer);
  rooms.delete(room.code);
  for (const p of room.players) userRoom.delete(p.id);
}

function removeFromRoom(io, room, userId) {
  const i = room.players.findIndex((p) => p.id === userId);
  if (i < 0) return;
  const [p] = room.players.splice(i, 1);
  userRoom.delete(userId);
  if (p.socketId) io.sockets.sockets.get(p.socketId)?.leave(room.code);
  if (room.status === 'playing' && room.game) removePlayer(room.game, userId);
  const humans = room.players.filter((x) => !x.isBot);
  if (!humans.length) return dropRoom(room);
  if (room.hostId === userId) room.hostId = humans[0].id;
  afterAction(io, room);
}

function scheduleCleanup(room) {
  clearTimeout(room.timer);
  if (room.players.every((p) => !p.socketId)) {
    room.timer = setTimeout(() => dropRoom(room), 10 * 60 * 1000);
  }
}

export function registerGame(io) {
  io.use((socket, next) => {
    try {
      socket.user = verify(socket.handshake.auth?.token);
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket) => {
    const { id, username } = socket.user;
    const myRoom = () => rooms.get(userRoom.get(id));

    // Ripresa automatica della stanza (refresh pagina / riconnessione)
    const existing = myRoom();
    if (existing) {
      const p = existing.players.find((x) => x.id === id);
      if (p) {
        if (p.socketId && p.socketId !== socket.id) io.sockets.sockets.get(p.socketId)?.disconnect(true);
        p.socketId = socket.id;
        clearTimeout(existing.timer);
        socket.join(existing.code);
        publish(io, existing);
      }
    }

    const joinRoom = (room) => {
      room.players.push({ id, username, socketId: socket.id });
      userRoom.set(id, room.code);
      socket.join(room.code);
      publish(io, room);
    };

    socket.on('room:create', (cb) => {
      if (myRoom()) return cb?.({ error: 'Sei già in una stanza' });
      const room = { code: newCode(), hostId: id, status: 'lobby', players: [], game: null, recorded: false, gamePlayerIds: [] };
      rooms.set(room.code, room);
      joinRoom(room);
      cb?.({ ok: true });
    });

    socket.on('room:join', (code, cb) => {
      if (myRoom()) return cb?.({ error: 'Sei già in una stanza' });
      const room = rooms.get(String(code || '').toUpperCase().trim());
      if (!room) return cb?.({ error: 'Stanza non trovata' });
      if (room.status === 'playing') return cb?.({ error: 'Partita già iniziata' });
      if (room.players.length >= MAX_PLAYERS) return cb?.({ error: 'Stanza piena' });
      joinRoom(room);
      cb?.({ ok: true });
    });

    socket.on('room:leave', (cb) => {
      const room = myRoom();
      if (room) removeFromRoom(io, room, id);
      cb?.({ ok: true });
    });

    socket.on('room:start', (cb) => {
      const room = myRoom();
      if (!room) return cb?.({ error: 'Nessuna stanza' });
      if (room.hostId !== id) return cb?.({ error: "Solo l'host può avviare" });
      if (room.status === 'playing') return cb?.({ error: 'Partita già in corso' });
      if (room.players.length < 2) return cb?.({ error: 'Servono almeno 2 giocatori' });
      clearTimeout(room.botTimer);
      room.botTimer = null;
      room.game = createGame(room.players.map((p) => ({ id: p.id, name: p.username, isBot: p.isBot })));
      room.status = 'playing';
      room.recorded = false;
      room.gamePlayerIds = room.players.filter((p) => !p.isBot).map((p) => p.id);
      publish(io, room);
      maybeRunBot(io, room);
      cb?.({ ok: true });
    });

    socket.on('room:addBot', (cb) => {
      const room = myRoom();
      if (!room) return cb?.({ error: 'Nessuna stanza' });
      if (room.hostId !== id) return cb?.({ error: "Solo l'host può aggiungere bot" });
      if (room.status === 'playing') return cb?.({ error: 'Partita già in corso' });
      if (room.players.length >= MAX_PLAYERS) return cb?.({ error: 'Stanza piena' });
      room.botSeq = (room.botSeq || 0) + 1;
      room.players.push({
        id: `bot:${room.code}:${room.botSeq}`,
        username: `Bot ${room.botSeq}`,
        isBot: true,
        socketId: null,
      });
      publish(io, room);
      cb?.({ ok: true });
    });

    socket.on('room:removeBot', (botId, cb) => {
      const room = myRoom();
      if (!room) return cb?.({ error: 'Nessuna stanza' });
      if (room.hostId !== id) return cb?.({ error: "Solo l'host può rimuovere bot" });
      if (room.status === 'playing') return cb?.({ error: 'Partita già in corso' });
      const i = room.players.findIndex((p) => p.id === botId && p.isBot);
      if (i < 0) return cb?.({ error: 'Bot non trovato' });
      room.players.splice(i, 1);
      publish(io, room);
      cb?.({ ok: true });
    });

    socket.on('game:play', (d, cb) => {
      const room = myRoom();
      if (!room || room.status !== 'playing') return cb?.({ error: 'Nessuna partita in corso' });
      const r = playCard(room.game, id, d?.cardId, d?.suit, !!d?.dernier);
      if (r.error) return cb?.(r);
      afterAction(io, room);
      cb?.({ ok: true });
    });

    socket.on('game:draw', (cb) => {
      const room = myRoom();
      if (!room || room.status !== 'playing') return cb?.({ error: 'Nessuna partita in corso' });
      const r = drawAction(room.game, id);
      if (r.error) return cb?.(r);
      afterAction(io, room);
      cb?.({ ok: true });
    });

    socket.on('disconnect', () => {
      const room = myRoom();
      if (!room) return;
      const p = room.players.find((x) => x.id === id);
      if (!p || p.socketId !== socket.id) return;
      p.socketId = null;
      if (room.status !== 'playing') return removeFromRoom(io, room, id);
      publish(io, room);
      scheduleCleanup(room);
    });
  });
}
