import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import { initDb } from './db.js';
import authRouter, { usersRouter } from './auth.js';
import { registerGame } from './game/rooms.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET mancante');
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: '10kb' }));
app.get('/api/health', (_req, res) => res.json({ ok: true }));
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);

const server = http.createServer(app);
const io = new Server(server);
registerGame(io);

await initDb();
server.listen(3001, () => console.log('Backend in ascolto su :3001'));
