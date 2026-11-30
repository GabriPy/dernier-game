import pg from 'pg';

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function initDb() {
  for (let i = 0; i < 30; i++) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username VARCHAR(20) NOT NULL,
          password_hash VARCHAR(255) NOT NULL,
          wins INT NOT NULL DEFAULT 0,
          losses INT NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower ON users (LOWER(username));
      `);
      console.log('Database pronto');
      return;
    } catch (e) {
      console.log('Database non pronto, riprovo...');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
  throw new Error('Database non raggiungibile');
}
