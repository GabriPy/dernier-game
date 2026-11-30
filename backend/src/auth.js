import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';

const SECRET = process.env.JWT_SECRET;

export const sign = (u) => jwt.sign({ id: u.id, username: u.username }, SECRET, { expiresIn: '7d' });
export const verify = (token) => jwt.verify(token, SECRET);

export function requireAuth(req, res, next) {
  try {
    req.user = verify((req.headers.authorization || '').replace('Bearer ', ''));
    next();
  } catch {
    res.status(401).json({ error: 'Non autorizzato' });
  }
}

const valid = (u, p) =>
  /^[A-Za-z0-9_]{3,20}$/.test(u || '') && typeof p === 'string' && p.length >= 6 && p.length <= 100;

const authRouter = Router();

authRouter.post('/register', async (req, res) => {
  const { username, password } = req.body || {};
  if (!valid(username, password)) {
    return res.status(400).json({ error: 'Username 3-20 caratteri (lettere, numeri, _) e password di almeno 6 caratteri' });
  }
  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await pool.query(
      'INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username, wins, losses',
      [username, hash]
    );
    const user = r.rows[0];
    res.json({ token: sign(user), user });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'Username già in uso' });
    console.error(e);
    res.status(500).json({ error: 'Errore del server' });
  }
});

authRouter.post('/login', async (req, res) => {
  const { username, password } = req.body || {};
  if (typeof username !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'Dati mancanti' });
  }
  try {
    const r = await pool.query('SELECT * FROM users WHERE LOWER(username) = LOWER($1)', [username]);
    const row = r.rows[0];
    if (!row || !(await bcrypt.compare(password, row.password_hash))) {
      return res.status(401).json({ error: 'Credenziali non valide' });
    }
    const user = { id: row.id, username: row.username, wins: row.wins, losses: row.losses };
    res.json({ token: sign(user), user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Errore del server' });
  }
});

export const usersRouter = Router();
usersRouter.use(requireAuth);

usersRouter.get('/me', async (req, res) => {
  const r = await pool.query('SELECT id, username, wins, losses FROM users WHERE id = $1', [req.user.id]);
  if (!r.rows[0]) return res.status(404).json({ error: 'Utente non trovato' });
  res.json(r.rows[0]);
});

usersRouter.get('/leaderboard', async (_req, res) => {
  const r = await pool.query(
    'SELECT username, wins, losses FROM users WHERE wins + losses > 0 ORDER BY wins DESC, losses ASC LIMIT 10'
  );
  res.json(r.rows);
});

export default authRouter;
