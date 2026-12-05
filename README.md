# CampusSnap

A campus photo app: sign up with your university, snap a photo, add filters/text, and it appears in your campus feed — posts vanish after 24 hours. Comment on posts, message classmates, get notified.

## Stack

- **Client**: React + TypeScript + Vite (`client/`)
- **Server**: Node.js + Express + SQLite + JWT (`server/`)
- One service serves both: Express hosts the API *and* the built React app.

## Run locally

```bash
# terminal 1 — API + built app
cd server && npm install && npm run dev        # http://localhost:4000

# terminal 2 — dev server with hot reload (optional, for UI work)
cd client && npm install && npm run dev        # http://localhost:5173 (proxies /api)
```

Or build once and run everything from the server:

```bash
cd client && npm run build                     # produces client/dist
cd ../server && npm start                      # serves app + API on :4000
```

## Deploy (Render free tier)

1. Push this folder to a GitHub repo.
2. Render dashboard → **New → Blueprint** → pick the repo → it reads `render.yaml`.
3. Render builds the client, installs server deps, and starts `node src/index.js`.

Notes:
- Free tier sleeps after ~15 min idle (first visit takes ~30s to wake).
- The disk is ephemeral — `server/data/` (SQLite) and `server/uploads/` reset on redeploy/restart. Fine for a demo; use a paid disk or Postgres+S3 for real users.

## Test accounts (fresh DB seeds 8 universities)

Sign up any username — pick your university. Existing dev DB has `usman1` / `ali_nust` (password `pass123`).
