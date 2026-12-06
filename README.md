# VPWA Chat

Maksym Balabanov, Stanislav Polák · VPWA, FIIT STU

Progresívna webová aplikácia na textovú komunikáciu v štýle IRC/Slack: verejné a súkromné kanály, správy s infinite scrollom, príkazy (`/join`, `/invite`, `/kick`…), `@zmienky`, notifikácie, stav používateľa a „X píše…“.

**Technológie:** Quasar (Vue 3, Options API), Pinia · AdonisJS 7, Lucid, PostgreSQL · WebSockety (`@rlanz/socket`), session autentifikácia.

**Stav:** všetky prípady použitia UC1–UC11 sú implementované a frontend je prepojený s backendom. Aplikácia funguje aj ako PWA. Podrobný stav a plán je v [docs/faza-2.md](docs/faza-2.md).

## Štruktúra

- `frontend/` – Quasar klient (stránky, Pinia store, HTTP a socket služby)
- `backend/` – AdonisJS server (REST API, sockety, migrácie, seedery, testy)
- `docs/` – plán a stav druhej fázy

## Spustenie

Potrebné: Node.js 24+, npm 11+ a bežiaci PostgreSQL.

**1. Backend** – prvé nastavenie (`.env`, databáza, kľúč, migrácie) je popísané v [backend/README.md](backend/README.md). Potom:

```bash
cd backend
node ace migration:fresh --seed   # voliteľne: demo účty a kanály
npm run dev                       # http://localhost:3333
```

**2. Frontend** v druhom termináli:

```bash
cd frontend
npm install
npm run dev                       # http://localhost:9000
```

Frontend musí bežať na porte **9000** – socket na backende prijíma spojenia iba odtiaľ. Ak je port obsadený, Quasar sa potichu presunie na 9001 a správy sa nebudú synchronizovať v reálnom čase. PWA režim spúšťaj tiež na porte 9000: `npx quasar dev -m pwa --port 9000`.

Aplikácia je dostupná aj z mobilu v rovnakej lokálnej sieti cez `http://<IP-počítača>:9000`.

## Demo účty

Po `node ace db:seed` majú všetky demo účty heslo **`heslo123`**, napr. `ed@example.com`, `jana@example.com`, `peter@example.com`. Úplný zoznam a roly sú v [backend/README.md](backend/README.md#demo-dáta).

## Testy

```bash
cd backend && npm test
cd frontend && npm test
```

---

_Pri tvorbe projektu sme používali nástroj Claude (Anthropic) ako pomoc pri návrhu, vysvetľovaní konceptov, kontrole kódu a ako pomocný nástroj pri písaní kódu. Celý kód sme ručne skontrolovali a otestovali, rozumieme mu a vieme ho vysvetliť._
