# Dernier

Gioco di carte multiplayer (2–6 giocatori) con registrazione/login, in Docker.
Stack: React + Vite, Node/Express + Socket.IO, PostgreSQL, nginx. Immagini compatibili arm64.

## Avvio

    cp .env.example .env     # cambia DB_PASSWORD e JWT_SECRET
    docker compose up -d --build

Apri http://localhost:8080 (porta modificabile con FRONTEND_PORT in .env).
Il backend non è esposto: nginx inoltra /api e /socket.io internamente.

## Sviluppo locale

    cd backend && npm install && DATABASE_URL=... JWT_SECRET=... npm start
    cd frontend && npm install && npm run dev

## Regole implementate

Stesso seme o valore. A: il prossimo pesca 3 (cumulabile con A/Jolly) · 7: il precedente pesca 1 ·
J: cambia seme · Q: salta · K: inverte (con 2 giocatori = salto) · Jolly (2 nel mazzo): il prossimo pesca 5
(cumulabile) + cambia seme. Penultima carta: senza DERNIER si pescano 2 carte.
Pescare termina il turno. Le regole stanno in `backend/src/game/engine.js`, facili da adattare.

## Note

- L'host può aggiungere dei **bot** giocatore dalla lobby. Se `GROQ_API_KEY` è impostata nel `.env`, i bot decidono la mossa tramite l'API GROQ; altrimenti (o in caso di errore/rete lenta) usano un'euristica locale. La logica sta in `backend/src/game/bot.js`.
- Le stanze vivono in memoria: un riavvio del backend le azzera (utenti e statistiche restano su Postgres).
- Chi si disconnette resta in partita (può rientrare ricaricando); per sbloccare gli altri deve "Abbandonare".
- Chi abbandona conta come sconfitta.
