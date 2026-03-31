# Docker — Volumes & Data Persistence

#docker #devops #interview-prep #volumes #storage

---

## 📌 Overview Map

```
The Core Problem:
  Container filesystems are ephemeral by design.
  Remove or recreate a container → data inside it is gone.

Without a persistence strategy:
  ❌ Databases lose all data on redeploy
  ❌ Uploads and logs vanish
  ❌ You cannot safely scale or update in production

Docker Storage
├── A. First Principles — where data lives & why it disappears
├── B. Three Ways to Persist — volumes, bind mounts, tmpfs
├── C. Named Volumes vs Bind Mounts (decision matrix)
├── D. Data Persistence Strategies (dev vs prod)
├── E. Stateful vs Stateless Containers
├── F. Backup & Restore Patterns
├── G. Docker Compose + volumes (gotchas)
├── H. Command & Syntax Cheatsheet
└── I. Interview Cheatsheet
```

---

## A. First Principles — Why Your App Is Not Production-Ready Yet

### What Happens to Data Inside a Container?

When you run a container, Docker stacks a **thin writable layer** on top of the **read-only image layers**. Anything your app writes (database files, uploads, logs in default paths) goes into that writable layer.

```
Image layers (read-only)
  Layer 3: your app
  Layer 2: dependencies
  Layer 1: base image
       +
Writable container layer  ← new files & changes live here
```

> **When you remove the container** (`docker rm`), that writable layer is **destroyed**. The image is untouched; the **instance data is gone**.

```
docker run postgres        → data in /var/lib/postgresql/data (inside layer)
docker rm postgres         → that data is deleted forever

Same for any app writing inside the container without a volume.
```

### The Real Goal

> **Production readiness** here means: you can **replace** containers (new image, new deploy, crash recovery) **without losing** the data that matters — databases, user uploads, durable caches, etc.

That requires **explicit storage** outside the container’s disposable writable layer — usually **volumes** or **bind mounts** (and sometimes **tmpfs** when you explicitly want RAM-only).

---

## B. Three Ways Docker Handles “Extra” Storage

Docker does not magically persist data. You choose **how** the host and container share storage.

### B.1. Named Volumes (Docker-Managed)

> A **named volume** is a chunk of disk space **created and owned by Docker**. It lives under Docker’s storage area on the host. You refer to it by **name**, not by host path.

```bash
docker volume create my-data
docker run -v my-data:/var/lib/postgresql/data postgres:15
```

```
Host                          Container
┌─────────────────────┐      ┌──────────────────────┐
│ Docker-managed      │      │ /var/lib/postgresql/ │
│ directory           │◄────►│ data                 │
│ (opaque path)       │      │ (Postgres sees this) │
└─────────────────────┘      └──────────────────────┘
     "my-data"                 mount point
```

- You **don’t** need to know the real host path for day-to-day use.
- Docker can **initialize** a volume from image content on first use (useful for prepopulated paths).
- **Portable** between machines when you use backup/restore or orchestrator volume plugins — the *name* is stable in Compose/Kubernetes patterns.

### B.2. Bind Mounts (Host Path → Container Path)

> A **bind mount** maps a **specific directory or file on the host** into the container.

```bash
docker run -v /Users/me/project:/app node:20
# or (modern explicit syntax)
docker run --mount type=bind,source=/Users/me/project,target=/app node:20
```

```
Host                              Container
┌─────────────────────┐          ┌─────────────┐
│ /Users/me/project   │◄────────►│ /app        │
│ (real folder you    │          │             │
│  see in Finder)     │          │             │
└─────────────────────┘          └─────────────┘
```

- **Full control** — you edit files with your IDE on the host; the container sees changes immediately.
- **Danger** — wrong permissions, accidental deletes, and “works on my laptop” paths if you hardcode host paths in prod configs.

### B.3. tmpfs (RAM Only — Not Disk Persistence)

> **tmpfs** mounts live in **memory**. Data is **fast** and **gone** when the container stops — by design.

```bash
docker run --tmpfs /run/secrets:rw,noexec,nosuid,size=10m my-app
```

Use for secrets or temp files that must **not** hit disk, not for “backup this later” data.

### B.4. Anonymous Volumes (Quick Mention)

If you use `-v /some/path` **without** a name on the left, Docker creates an **anonymous volume**. It persists until you remove it with `docker volume prune` or remove the container with `-v`. Prefer **named** volumes in real systems so you can identify and back them up.

---

## C. Named Volumes vs Bind Mounts — The Decision

This is the topic people mix up in interviews. Both mount storage into the container; **who owns the path** and **what you optimize for** differ.

### Side-by-Side

| Aspect | Named volume | Bind mount |
|--------|--------------|------------|
| **Host path** | Docker-managed (often opaque) | You choose exact folder/file |
| **Typical use** | DB data, Redis, durable app storage | Dev source code, local configs |
| **Prod default** | ✅ Preferred for database & app state | ⚠️ Use when you need a fixed host path |
| **Performance (Desktop)** | Often better — Docker Desktop can optimize | Can be slower on Mac/Win (file sharing) |
| **Portability** | Same Compose file on any host | Paths like `C:\Users\...` break elsewhere |
| **Permissions** | Docker/volume drivers help abstract UID/GID pain | Easy to get “permission denied” on Linux |
| **Git / IDE** | Data not in your project folder by default | Project folder is the mount — natural for dev |

### Mental Model

> **Named volume** = “Docker, allocate durable storage for this service; I’ll address it by name.”  
> **Bind mount** = “Take **this exact folder on my machine** and show it inside the container.”

### Simple Analogy

- **Named volume** = a **safe deposit box** labeled `postgres-data`. The bank (Docker) stores it; you don’t need the vault’s internal shelf number.
- **Bind mount** = you **carry a folder** from your desk into the container’s room. Whatever you change on your desk changes inside the room — and you can misplace or delete that folder by mistake.

### Modern Syntax: `-v` vs `--mount`

Both work. **`--mount`** is more explicit (type, source, target, read-only) and is easier to read in scripts and production docs.

```bash
# Named volume
docker run --mount type=volume,source=pgdata,target=/var/lib/postgresql/data postgres:15

# Bind mount (read-only config)
docker run --mount type=bind,source=./nginx.conf,target=/etc/nginx/nginx.conf,readonly nginx
```

---

## D. Data Persistence Strategies

### D.1. The Golden Rule

> **Put anything that must survive container replacement on a volume or bind mount.** Treat the container filesystem as **disposable**.

### D.2. Development vs Production

```
DEVELOPMENT
├── Bind mount source code → hot reload, no rebuild per keystroke
├── Optional: bind mount local .env or config
└── Database: named volume OR bind mount to a local folder (team choice)

PRODUCTION
├── Named volumes for databases, queues, upload dirs, search indexes
├── Bind mounts only when needed (e.g. host-provided TLS certs, legal log shipping path)
├── Secrets: env + secret manager or tmpfs — not baked into images
└── Logs: stdout/stderr to collector OR volume if you must write files
```

### D.3. Layering Strategy (Common Pattern)

```
App code        → new image each deploy (immutable)
Config          → env vars, secrets, optional read-only bind
Durable state   → named volumes (DB, uploads, etc.)
Cache (optional)→ Redis volume or ephemeral — depends on SLA
```

### D.4. Read-Only Root Filesystem (Advanced Hardening)

Some teams run containers with a **read-only root** and only allow writes on mounted volumes. That reduces damage from exploits. Not every image supports it out of the box — but it’s a **production security** talking point in interviews.

---

## E. Stateful vs Stateless Containers

### Definitions

> **Stateless container** — any instance can handle any request; **no unique durable data** inside the container. If it dies, you start another; nothing important was lost.

> **Stateful container** — holds **durable or session-critical** data **on disk** (or depends on such data). Replacing it **without** attached storage loses or desynchronizes that state.

### Examples

| Stateless-ish | Stateful |
|---------------|--------|
| Horizontally scaled API servers (12 replicas) | PostgreSQL, MySQL, MongoDB |
| Nginx serving static files **from the image** | Nginx serving **uploads from a volume** |
| Workers that only pull jobs from a queue | Elasticsearch, Kafka brokers |
| App server with sessions in **Redis** (Redis itself is stateful) | Redis **with AOF/RDB on disk** |

### Important Nuance

**“Stateless app”** often means: **state lives elsewhere** (database, object storage, Redis). The **container** is stateless; the **system** is not. In interviews, clarify **where** state is stored.

```
Good architecture:
  stateless API containers (many)
        │
        ├──► Postgres (named volume)
        ├──► Redis (named volume or managed service)
        └──► S3-compatible object store (uploads)

Bad for prod:
  API writes uploads only under /app/uploads inside container FS
        └──► gone on redeploy
```

### Orchestration Angle (Kubernetes / Swarm)

- **StatefulSets** / replicated DB operators exist because **ordering, identity, and stable storage** matter.
- Stateless **Deployments** scale freely; stateful tiers need **persistent volumes** and careful backup/restore.

---

## F. Backup & Restore Patterns

### F.1. What You Are Actually Backing Up

| Storage type | Backup target |
|--------------|----------------|
| Named volume | Contents at mount point — via container or `docker run --rm -v ...` |
| Bind mount | The host directory — normal filesystem backup |
| Database | Prefer **logical** dumps (`pg_dump`, `mysqldump`) for consistency |

> **File-level copy** of a running DB’s data directory can be **corrupt** unless the engine is stopped or uses snapshots consistently. For interviews: **logical backups** or **vendor tools** beat blind `cp`.

### F.2. Pattern — Backup Named Volume with a Sidecar Container

Run a short-lived container that mounts the **same volume** and archives it.

```bash
# Example: archive volume "pgdata" to backup.tar in current directory
docker run --rm \
  -v pgdata:/data:ro \
  -v "$(pwd)":/backup \
  alpine tar czf /backup/pgdata-backup.tar.gz -C /data .
```

Restore (simplified — stop DB first in real life):

```bash
docker run --rm \
  -v pgdata:/data \
  -v "$(pwd)":/backup \
  alpine sh -c "cd /data && tar xzf /backup/pgdata-backup.tar.gz"
```

### F.3. Pattern — Database Native Dump (Recommended for SQL)

```bash
# Backup
docker exec postgres-container pg_dump -U postgres mydb > mydb.sql

# Restore (into empty/new DB)
docker exec -i postgres-container psql -U postgres mydb < mydb.sql
```

### F.4. Cloud & Enterprise

- **Volume snapshots** (EBS, GCE PD) — fast, but still coordinate with **application consistency**.
- **Managed databases** — offload backup/restore to the provider; app containers stay stateless.

### F.5. Disaster Recovery Checklist (Interview-Ready)

- [ ] Know **what** is in volumes vs image vs bind mounts
- [ ] Automate **scheduled** dumps or snapshots
- [ ] Test **restore** on a clean machine (untested backups = fiction)
- [ ] Document whether `docker compose down -v` **wipes** prod (it shouldn’t in prod pipelines)

---

## G. Docker Compose & Volumes — Structure and Gotchas

### G.1. Declaring Named Volumes

```yaml
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_PASSWORD: secret
      POSTGRES_DB: mydb
    volumes:
      - postgres-data:/var/lib/postgresql/data

volumes:
  postgres-data:
```

Docker Compose creates `postgres-data` as a **named volume** scoped to the project.

### G.2. Bind Mount in Compose

```yaml
services:
  api:
    build: ./api
    volumes:
      - ./api/src:/app/src:ro   # read-only bind — safer for prod-like tests
```

### G.3. Gotcha — `docker compose down -v`

> **`docker compose down -v`** removes **anonymous + named volumes** declared in that Compose file. Data loss if you run it blindly on a machine with real data.

**`docker compose down`** (without `-v`) stops containers but **keeps** named volumes.

### G.4. Gotcha — Leftover Volumes

`docker volume ls` and `docker volume inspect` help you see **orphaned** volumes after project renames. Prune carefully:

```bash
docker volume prune   # removes unused volumes — confirm before running in prod
```

---

## H. Command & Syntax Cheatsheet

| Task | Command / pattern |
|------|-------------------|
| List volumes | `docker volume ls` |
| Inspect volume | `docker volume inspect my-data` |
| Create volume | `docker volume create my-data` |
| Remove unused | `docker volume prune` |
| Run with named volume | `docker run -v my-data:/path/in/container image` |
| Run with bind mount | `docker run -v /host/path:/container/path image` |
| Read-only mount | append `:ro` to `-v` or use `readonly` in `--mount` |

---

## I. Common Interview Questions & Answers

### Q1: Why is data lost when a container is removed?

> _"A container’s writable layer is tied to that container instance. Image layers are read-only and reusable; the thin writable layer on top holds runtime changes. When you remove the container, Docker deletes that writable layer. Anything not stored on a volume or bind mount is gone."_

### Q2: What is the difference between a named volume and a bind mount?

> _"A named volume is managed by Docker — you reference it by name and Docker stores it in its own area on the host. A bind mount maps a specific host path into the container. Named volumes are preferred for production database and durable data because they’re more portable and avoid hardcoded host paths. Bind mounts are ideal for development when you want live code sync from your project directory."_

### Q3: When would you use tmpfs?

> _"tmpfs stores data in memory, not on disk. It’s useful for sensitive temporary data or strict security requirements where you don’t want secrets written to disk. Data disappears when the container stops — so it’s not for persistence."_

### Q4: What is a stateless vs stateful container?

> _"A stateless container doesn’t rely on unique durable data inside the instance — you can replace it anytime. A stateful container depends on persistent disk state, like a database. In practice, many apps are stateless at the app layer but stateful at the infrastructure layer using databases and volumes."_

### Q5: How do you back up a Docker volume safely?

> _"For databases, prefer logical backups like pg_dump or mysqldump for consistency. For generic volumes, a common pattern is running a temporary container that mounts the volume read-only and creates a tar archive to a bind-mounted backup directory. Blind copying live database files without coordination risks corruption."_

### Q6: What does `docker compose down -v` do?

> _"It stops and removes containers, networks, and **volumes** declared in the Compose file. Without `-v`, named volumes are preserved. Accidentally using `-v` in production can delete data."_

---

## J. Things to Remember for the Interview

- [ ] Container **writable layer** is **ephemeral** — remove container → lose that data
- [ ] **Named volume** = Docker-managed, referenced by name — **default choice for prod DB/state**
- [ ] **Bind mount** = explicit host path — great for **dev** and some configs; risky path portability
- [ ] **tmpfs** = RAM — **not** durable; use for temp/secrets patterns
- [ ] Production-ready = **replaceable containers** + **durable data on volumes** (or external services)
- [ ] **Stateless app** often means state is in **DB/Redis/S3**, not that the system has no state
- [ ] Backups: prefer **logical DB dumps** or coordinated snapshots over blind file copy of live DB files
- [ ] **`docker compose down -v`** **deletes** declared volumes — major gotcha
- [ ] Prefer **`--mount`** in docs/scripts when you want **explicit** type/source/target/readonly
- [ ] Use **read-only** bind mounts for config when the container should not mutate files

---

_Notes prepared for Docker interview prep — Volumes & Data Persistence_
