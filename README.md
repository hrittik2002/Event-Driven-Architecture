# Restaurant event-driven microservices (TypeScript)

Learning project: **ingestion → RabbitMQ → cook → serving → payment → (pay) → order**, with **MongoDB** for order state and **Next.js** for a tiny UI.

## Repository

- **`.gitignore`** — ignores `node_modules/`, `dist/`, `.next/`, `.env*`, logs, OS junk.
- **`.env.example`** — optional env hints; copy to `.env` only if you use `--env-file` or local overrides (no secrets committed).
- **Lockfiles** — commit `package-lock.json` files after `npm install` for reproducible installs.

```bash
git init
git add .
git commit -m "Initial commit: restaurant event-driven demo"
```

## Prerequisites

- Docker + Docker Compose

## Run

```bash
docker compose up --build
```

- **Frontend:** http://localhost:3000  
- **API (ingestion only):** http://localhost:4000  
- **RabbitMQ:** `localhost:5672` (guest / guest)  
- **MongoDB:** `localhost:27017`

## Local dev (without Docker)

1. Start RabbitMQ and MongoDB (or use Docker for just those two).
2. `cd backend/shared && npm install && npm run build`
3. For each service: `cd backend/<service> && npm install && npm run dev` (uses `tsx watch`).
4. `cd frontend && npm install && npm run dev`

Set `RABBITMQ_URL`, `MONGODB_URI`, and `NEXT_PUBLIC_API_URL` as needed.

## Troubleshooting

### `orders.insertOne() buffering timed out after 10000ms`

That message is from **Mongoose** in **ingestion-service** (the UI only triggers the API). It means the app could not talk to MongoDB in time—often because the `mongodb` container was **OOM-killed** or still starting. This repo’s Compose file caps WiredTiger cache and raises the memory limit; run `docker compose up --build` again. If you run **ingestion on the host** while Mongo is in Docker, set `MONGODB_URI=mongodb://127.0.0.1:27017/restaurant` (not `mongodb` as hostname).

## Docs

- `docs/task.md` — original spec  
- `docs/resturent_app_notes/plan.md` — implementation plan  
- `docs/resturent_app_notes/arch.md` — architecture  

## Project layout

- `backend/shared` — npm package `@restaurant/shared` (events, types, menu, RabbitMQ helpers, Mongoose model)
- `backend/*-service` — one folder per microservice, TypeScript → `dist/`
- `frontend` — Next.js App Router (TypeScript)
