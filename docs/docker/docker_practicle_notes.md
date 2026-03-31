# Docker — Practical Notes (Restaurant Event-Driven Project)

#docker #devops #docker-compose #learning

> What we **actually used** while building the restaurant microservices stack (RabbitMQ, MongoDB, Node services, Next.js).  
> Repo root: `docker-compose.yml`, `backend/*/Dockerfile`, `frontend/Dockerfile`.

---

## 📌 Overview Map

```
This project with Docker:

docker-compose.yml
├── Defines every container (services)
├── Creates one default network → containers reach each other by SERVICE NAME
├── Named volume for MongoDB data → survives container restarts
├── Ports published to your laptop → browser & tools connect
└── env vars → URLs like amqp://rabbitmq:5672 (DNS inside the network)

Each Node microservice:
├── Dockerfile builds a small image (TypeScript → node dist/index.js)
├── build context = ./backend (so COPY shared + service folder works)
└── Same pattern repeated per service (ingestion, cook, serving, payment, order)

Frontend:
├── Multi-stage Dockerfile + Next.js "standalone" output
└── Browser still calls localhost:4000 for API (not container hostname)
```

---

## A. Why Docker Here at All?

> **One command** (`docker compose up --build`) gives you the whole lab: broker, database, five workers, API gateway, UI — without installing RabbitMQ/Mongo globally on your machine.

```
Without Docker:
  Install Erlang stack, Mongo, match Node versions, fight port conflicts...

With Docker:
  Images pin versions (mongo:7, rabbitmq:3.13-alpine, node:20-alpine)
  Isolation per process
  Teardown = docker compose down
```

---

## B. Docker Compose — The Orchestrator

### B.1. What `docker-compose.yml` Does

| Idea | In our file |
|------|-------------|
| **Service** | One running container (e.g. `ingestion-service`, `mongodb`) |
| **Image vs build** | `rabbitmq` / `mongodb` use **prebuilt images**; our Node apps use **build** + Dockerfile |
| **Ports** | `"4000:4000"` = host port **4000** → container port **4000** (ingestion API) |
| **Environment** | `MONGODB_URI`, `RABBITMQ_URL`, `NEXT_PUBLIC_API_URL` injected at runtime |
| **depends_on** | Start order hints; we use **health conditions** so apps wait for broker/DB |

### B.2. Default Project Network (DNS by Service Name)

Compose creates a **bridge network** for the project. Each service name becomes a **hostname**.

```
Inside any container:

  rabbitmq   → resolves to RabbitMQ container
  mongodb    → resolves to MongoDB container
  ingestion-service → resolves to API container (other services could HTTP-call it)
```

That is why connection strings look like:

```text
amqp://guest:guest@rabbitmq:5672
mongodb://mongodb:27017/restaurant
```

> **`localhost` inside a container means that container itself**, not your laptop. So backend services must use **`mongodb` and `rabbitmq`**, not `localhost`, when talking to dependencies.

### B.3. `depends_on` + Healthchecks

```yaml
depends_on:
  rabbitmq:
    condition: service_healthy
  mongodb:
    condition: service_healthy
```

> **Without `condition`**, Compose only waits for the container to **start**, not for the process inside to be ready. RabbitMQ/Mongo need a few seconds; our Node apps would crash on first connect.

**Healthcheck** runs a command inside the container periodically. When it succeeds, the service is **healthy** — then dependent services start.

```
Timeline:

  mongodb container starts
       → mongod still initializing...
       → healthcheck: mongosh ping OK
       → status: healthy
       → ingestion-service starts
```

---

## C. Volumes — Persisting MongoDB Data

### C.1. What We Declared

```yaml
services:
  mongodb:
    volumes:
      - mongo_data:/data/db

volumes:
  mongo_data:
```

> **`mongo_data`** is a **named volume**. Docker stores it in Docker’s managed area on the host. The path `/data/db` is **inside** the Mongo container — where the official image expects database files.

### C.2. Why It Matters

```
No volume:
  docker compose down
  → Mongo container removed
  → data layer gone (unless you use a volume)

Named volume mongo_data:
  docker compose down
  → volume stays
  docker compose up
  → same orders / same DB state (until you docker volume rm)
```

> This is the same **persistence idea** as in `5_docker_volume_and_data_persistance.md` — stateful services need storage **outside** the container’s writable layer.

### C.3. What We Did *Not* Use Here

- **Bind mounts** for source code (would be great for hot-reload dev; we optimized for “build image and run”).
- **tmpfs** — not needed for this demo.

---

## D. Dockerfiles — How Images Are Built

### D.1. Backend Microservices (Shared Pattern)

**Context** in Compose:

```yaml
build:
  context: ./backend
  dockerfile: ingestion-service/Dockerfile
```

> **Context = `./backend`** means all `COPY` paths are relative to the **backend** folder. That is how we can copy **`shared/`** and **`ingestion-service/`** in one image.

```
backend/
  shared/              ← built first (npm install + tsc)
  ingestion-service/   ← depends on file:../shared in package.json
```

**Dockerfile flow (ingestion example):**

1. **`FROM node:20-alpine`** — small Linux + Node 20.
2. **Copy shared** → `npm install` + `npm run build` → `shared/dist`.
3. **Copy service** → `WORKDIR` into service → `npm install` (pulls `file:../shared`) → `npm run build` → `dist/`.
4. **`CMD ["node", "dist/index.js"]`** — run compiled TypeScript.

> **Alpine** keeps images smaller (good for learning laptops and CI). Trade-off: occasional native-addon quirks — we use pure JS deps, so we are fine.

### D.2. Frontend — Multi-Stage + Next Standalone

```dockerfile
FROM node:20-alpine AS builder
  ... npm run build

FROM node:20-alpine
COPY --from=builder ... standalone ...
CMD ["node", "server.js"]
```

> **Multi-stage**: first stage has full `node_modules` and build tools; final image only copies **standalone** output + static assets — **smaller** and **no devDependencies** in production.

`next.config` uses **`output: "standalone"`** so Next emits a minimal `server.js` tree for Docker.

---

## E. Networking — Ports vs Internal DNS

### E.1. Published Ports (Host ↔ Container)

| Service | Publish | Meaning |
|---------|---------|---------|
| Frontend | `3000:3000` | Browser opens `http://localhost:3000` |
| Ingestion | `4000:4000` | Browser / Postman hits `http://localhost:4000` |
| MongoDB | `27017:27017` | Optional: `mongosh` from host for debugging |
| RabbitMQ | `5672:5672` | Optional: AMQP clients from host |

> **Microservices (cook, serving, payment, order)** have **no** `ports:` — you cannot call them from your laptop directly. They only talk to **RabbitMQ** and **Mongo** on the internal network. That matches “no public HTTP except ingestion.”

### E.2. The `NEXT_PUBLIC_API_URL` Gotcha

```yaml
frontend:
  environment:
    NEXT_PUBLIC_API_URL: http://localhost:4000
```

> **`NEXT_PUBLIC_*`** is baked into the **browser** bundle. The browser runs on **your machine**, not inside the `frontend` container — so the API URL must be reachable **from the host**: **`localhost:4000`**, not `http://ingestion-service:4000`.

```
Browser (host)
    → fetch localhost:4000
        → Docker publishes port 4000 → ingestion-service container
```

---

## F. Other Bits We Touched

| Topic | Where / what |
|--------|----------------|
| **Resource limits** | `deploy.resources.limits.memory` on RabbitMQ/Mongo — avoids runaway RAM; Mongo needed enough headroom for WiredTiger (see comments in compose). |
| **hostname: mongodb** | Makes the container’s hostname explicit; matches mental model with DNS name `mongodb`. |
| **`command:` on Mongo** | Overrides default `mongod` args — we cap WiredTiger cache for small containers. |
| **`.dockerignore`** | Under `backend/` — keeps `node_modules` / `dist` out of build context (faster, smaller sends). |

---

## G. Commands Cheat Sheet (This Project)

```bash
# Build + run everything
docker compose up --build

# Background
docker compose up -d --build

# Logs for one service
docker compose logs -f ingestion-service

# Stop (keep volumes)
docker compose down

# Stop and remove named volumes (WIPES Mongo data)
docker compose down -v
```

---

## H. Mental Model — One Diagram

```
┌───────────────────────────────────────────────────────────── HOST ──┐
│  localhost:3000          localhost:4000          (optional 27017)    │
│       │                       │                                      │
│       ▼                       ▼                                      │
│  ┌──────────┐           ┌──────────────┐                           │
│  │ frontend │           │  ingestion   │                           │
│  └────┬─────┘           └──────┬───────┘                           │
│       │         Docker default network                             │
│       │    ┌────────────────────┼────────────────────┐             │
│       │    │                    │                    │             │
│       │    ▼                    ▼                    ▼             │
│       │  cook / serving / payment / order  ←→  rabbitmq          │
│       │                    │                    │                 │
│       │                    └────────┬─────────┘                 │
│       │                               ▼                           │
│       │                           mongodb                         │
│       │                         (volume mongo_data)               │
└───────┴───────────────────────────────────────────────────────────┘
```

---

## I. Things to Remember

- [ ] **Compose** = multi-container app: **build**, **run**, **network**, **volumes**, **env** in one file.
- [ ] **Service name = DNS name** on the default Compose network.
- [ ] **Backend URLs inside containers** use **`rabbitmq`**, **`mongodb`** — not `localhost`.
- [ ] **Browser URLs** use **`localhost`** + published ports for API and UI.
- [ ] **Named volume** `mongo_data` persists Mongo **across** container restarts.
- [ ] **Backend Dockerfile** uses **`context: ./backend`** so **`shared`** + one service compile together.
- [ ] **Frontend Dockerfile** is **multi-stage** + Next **standalone** for a small runtime image.
- [ ] **`depends_on` + healthcheck** avoids starting Node apps before broker/DB are ready.

---

_Notes tied to the restaurant event-driven project — Docker Compose, volumes, Dockerfiles, networking._
