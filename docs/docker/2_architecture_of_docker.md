# Docker — Architecture

#docker #devops #interview-prep #architecture

---

## 📌 Overview Map

```
Docker Architecture = Client–Server Model

┌─────────────────────────────────────────────────────┐
│                   DOCKER ENGINE                          │
│                                                          │
│  Docker CLI  ──> REST API ──►  Docker Daemon (dockerd)   |
│  (Client)                       │                        │
│                                 ▼                        │
│                           containerd                     │
│                                 │                        │
│                                 ▼                        │
│                               runc                       │
│                                 │                        │
│                                 ▼                        │
│                    Linux Kernel (namespaces, cgroups).   │
└─────────────────────────────────────────────────────┘
```

---

## A. The Big Picture — Client–Server Architecture

> Docker follows a **Client–Server architecture**. You give commands, Docker handles the rest behind the scenes.

```
YOU (the user)
  │
  │  type: docker run nginx
  ▼
Docker CLI (Client)       ← you interact with this
  │
  │  sends request via REST API
  ▼
Docker Daemon - dockerd   ← the brain, does the heavy lifting
  │
  │  delegates work to
  ▼
containerd                ← manages container lifecycle
  │
  │  calls
  ▼
runc                      ← actually creates the container
  │
  │  uses Linux kernel features
  ▼
Container is running ✅
```

> **Simple analogy:** You are a customer at a restaurant.
> - **Docker CLI** = the waiter (takes your order)
> - **Docker Daemon** = the kitchen manager (coordinates everything)
> - **containerd** = the head chef (manages the cooking)
> - **runc** = the line cook (actually makes the dish)
> - **Container** = the final meal on your table

---

## B. Docker Engine

> **Docker Engine** is the core of Docker — the complete system that makes building, running, and managing containers possible. Everything else is built on top of it.

### 3 Parts of Docker Engine

```
Docker Engine
├── 1. Docker CLI        → you type commands here
├── 2. REST API          → the communication bridge between CLI and Daemon
└── 3. Docker Daemon     → the background process that does all the work
```

| Component                     | Role                                                                   |
| ----------------------------- | ---------------------------------------------------------------------- |
| **Docker CLI**                | The command-line tool you interact with (`docker run`, `docker build`) |
| **REST API**                  | The bridge — CLI sends HTTP requests to the Daemon through this        |
| **Docker Daemon (`dockerd`)** | The background service that actually manages everything                |

---

## C. Docker CLI (Client)

> The **Docker CLI** is the tool you use to communicate with Docker. Every command you type (`docker run`, `docker build`, `docker ps`) is handled by the CLI.

```bash
docker run nginx      # runs a container
docker build .        # builds an image
docker ps             # lists running containers
docker pull ubuntu    # downloads an image
docker stop <id>      # stops a container
```

### How CLI Talks to the Daemon

The CLI does **not** do any of the actual work itself — it just translates your commands into **API calls** and sends them to the Docker Daemon.

```
You type:  docker run nginx
              ↓
CLI creates:  POST /containers/create  (HTTP request)
              ↓
Sends to:     Docker Daemon via REST API
              ↓
Daemon does:  the actual work
```

### Local vs Remote

By default, the CLI talks to the Daemon on the **same machine** (via a Unix socket). But you can also point the CLI to a Docker Daemon on a **remote machine** — useful for managing servers or CI/CD pipelines.

```bash
# Talk to a remote Docker Daemon
export DOCKER_HOST=tcp://192.168.1.100:2376
docker ps   # now lists containers on the remote machine
```

---

## D. REST API

> The **Docker REST API** is the communication layer between the Docker CLI and the Docker Daemon. It uses standard HTTP methods (GET, POST, DELETE) to pass instructions.

```
CLI Command          →  API Call
──────────────────────────────────────────
docker ps            →  GET  /containers/json
docker run nginx     →  POST /containers/create
docker stop abc123   →  POST /containers/abc123/stop
docker rm abc123     →  DELETE /containers/abc123
```

> You normally never interact with the REST API directly — the CLI does it for you. But you _can_ call it directly using `curl` or from your own code, which is how tools like Portainer and Docker Desktop work.

```bash
# Example: call Docker API directly with curl
curl --unix-socket /var/run/docker.sock http://localhost/containers/json
# Returns list of running containers as JSON
```

---

## E. Docker Daemon (`dockerd`)

### What is it?

> The **Docker Daemon** (`dockerd`) is a background service that runs on the host machine. It is the brain of Docker — it listens for API requests from the CLI and does all the heavy lifting.

```
Docker Daemon responsibilities:
  ├── Build, run, stop, and delete containers
  ├── Manage container lifecycle
  ├── Pull and push images (Docker Hub / private registries)
  ├── Create and manage Networks
  ├── Create and manage Volumes
  └── Talk to other Daemons (Docker Swarm / cluster mode)
```

### How It Runs

The Daemon runs as a system service in the background — you don't see it running, but it's always there listening.

```bash
# Check if Docker Daemon is running
sudo systemctl status docker

# Start the Daemon manually
sudo systemctl start docker

# The Daemon listens on a Unix socket by default
/var/run/docker.sock
```

> The **Unix socket** (`docker.sock`) is the file the CLI uses to talk to the Daemon. Think of it as a door — the CLI knocks on this door and the Daemon answers.

### Internals of the Docker Daemon

The Daemon does not do everything alone. It **delegates** container work to two internal components:

```
dockerd
├── containerd   ← handles container lifecycle
│     └── runc  ← actually creates the container using Linux kernel
└── Other things (image management, networking, volumes)
```

---

## F. containerd

### What is it?

> **containerd** is a container runtime that sits inside the Docker Daemon. It handles the full **lifecycle of containers** — creating, starting, stopping, and deleting them.

```
containerd handles:
  ├── Pulling images from registries
  ├── Managing image storage (snapshots)
  ├── Creating containers from images
  ├── Starting and stopping containers
  └── Managing container storage and filesystems
```

### Why containerd Matters Beyond Docker

containerd was extracted from Docker and donated to the **CNCF (Cloud Native Computing Foundation)** as an independent project. Today it is used not just by Docker but also by:

- **Kubernetes** — the most popular container orchestration tool uses containerd directly
- **Rancher**, **k3s**, and other cloud-native tools

> This is why understanding containerd separately from Docker is important — Kubernetes doesn't use Docker at all anymore (since v1.24), it talks to containerd directly.

---

## G. runc

### What is it?

> **runc** is a low-level tool that **actually creates and runs the container** using Linux kernel features. It is the final step in the chain — when everything is set up, runc does the last mile of work.

```
runc responsibilities:
  ├── Sets up Linux Namespaces  (isolation — container can't see other processes)
  ├── Sets up cgroups           (resource limits — memory, CPU)
  ├── Sets up the filesystem    (the container's root filesystem)
  └── Starts the container process
```

### OCI Standard

runc follows the **OCI (Open Container Initiative)** specification — an open standard that defines what a container should look like and how it should run. This means any OCI-compliant runtime can run Docker images, not just runc.

```
OCI = Open Container Initiative
  → Open standard for containers
  → Ensures containers built with Docker can run on Kubernetes,
    Podman, or any OCI-compatible system
  → runc is the reference implementation of the OCI runtime spec
```

---

## H. Linux Kernel Features — How Isolation Actually Works

> Containers are not magic — they are just **Linux processes** with special restrictions applied. Two Linux kernel features make this possible.

### Namespaces — Isolation

> **Namespaces** give each container its own isolated view of the system. A container only sees what belongs to it — it can't see other containers' processes, network, or files.

|Namespace|What it isolates|
|---|---|
|**PID**|Process IDs — container has its own process tree|
|**NET**|Network — container has its own network stack, IP address|
|**MNT**|Filesystem — container has its own root filesystem|
|**UTS**|Hostname — container has its own hostname|
|**IPC**|Inter-process communication|
|**USER**|User IDs — container can have its own root user|

```
Without namespaces:
  All processes on the host see each other → no isolation

With namespaces:
  Container A sees only its own PID 1, 2, 3...
  Container B sees only its own PID 1, 2, 3...
  Host sees all of them, but containers can't see each other
```

### cgroups — Resource Limits

> **cgroups (control groups)** control how much CPU, memory, and other resources a container is allowed to use. Without cgroups, one container could consume all the server's resources and starve others.

```
Example:
  Container A → max 512MB RAM, max 1 CPU core
  Container B → max 256MB RAM, max 0.5 CPU core

  If Container A tries to use 1GB → kernel stops it at 512MB
```

```bash
# When you run a container with resource limits:
docker run --memory="512m" --cpus="1" nginx
#                ↑ cgroups enforce this limit at kernel level
```

> **Summary:** Namespaces give containers **isolation** (they can't see each other). cgroups give containers **resource limits** (they can't take too much).

---

## I. Docker Objects — What the Daemon Manages

The Docker Daemon manages four main objects:

### Images

> A **Docker Image** is a read-only template used to create containers. Think of it like a blueprint or a recipe.

```
Image = Layers of filesystem snapshots
  Layer 1: Ubuntu base
  Layer 2: Install Python
  Layer 3: Copy your app code
  Layer 4: Set startup command

Images are immutable — you never change an image, you create a new one
```

### Containers

> A **Container** is a running instance of an image. One image can create many containers.

```
Image → Blueprint
Container → Building built from that blueprint

nginx image → Container 1 (port 8080)
           → Container 2 (port 8081)
           → Container 3 (port 8082)

All three are separate, isolated, running from the same image
```

### Volumes

> A **Volume** is a way to persist data beyond the container's lifecycle. When a container is deleted, its data is gone — unless it's stored in a volume.

```
Container filesystem → deleted when container is removed
Volume              → persists even after container is deleted

Use volumes for: databases, file uploads, config files
```

### Networks

> Docker **Networks** allow containers to communicate with each other and with the outside world.

```
Container A ──► Docker Network ◄── Container B
                      │
                 Host Machine
                      │
                  Internet
```

---

## J. Full Architecture Diagram — Everything Together

```
┌─────────────────────────────────────────────────────────────────┐
│                        DOCKER ENGINE                             │
│                                                                  │
│   ┌──────────────┐    REST API    ┌─────────────────────────┐   │
│   │  Docker CLI  │ ─────────────► │    Docker Daemon        │   │
│   │  (Client)    │                │    (dockerd)            │   │
│   └──────────────┘                │                         │   │
│                                   │  ┌───────────────────┐  │   │
│   ┌──────────────┐                │  │    containerd      │  │   │
│   │  Docker Hub  │ ◄──── pull ────│  │  (container mgmt) │  │   │
│   │  (Registry)  │                │  │                   │  │   │
│   └──────────────┘                │  │  ┌─────────────┐  │  │   │
│                                   │  │  │    runc      │  │  │   │
│   ┌──────────────┐                │  │  │  (OCI spec)  │  │  │   │
│   │   Volumes    │ ◄──────────────│  │  └──────┬──────┘  │  │   │
│   └──────────────┘                │  └─────────┼─────────┘  │   │
│                                   └────────────┼────────────┘   │
│   ┌──────────────┐                             │                 │
│   │   Networks   │                             ▼                 │
│   └──────────────┘               Linux Kernel                   │
│                                  (Namespaces + cgroups)          │
│                                             │                    │
│                                             ▼                    │
│                              ┌──────────────────────────┐        │
│                              │  Running Containers       │        │
│                              │  C1  │  C2  │  C3  │  C4 │        │
│                              └──────────────────────────┘        │
└─────────────────────────────────────────────────────────────────┘
```

---

## K. The Complete Flow — `docker run nginx`

```
Step 1: You type  →  docker run nginx

Step 2: Docker CLI
  → Translates to REST API call: POST /containers/create
  → Sends to Docker Daemon via /var/run/docker.sock

Step 3: Docker Daemon (dockerd)
  → Checks: do I have the nginx image locally?
  → No → pulls nginx image from Docker Hub
  → Yes → skips pull, uses cached image

Step 4: dockerd tells containerd
  → "Create a container from the nginx image"

Step 5: containerd
  → Sets up the container filesystem (from image layers)
  → Calls runc to actually start it

Step 6: runc
  → Creates Linux Namespaces (PID, NET, MNT...)
  → Sets up cgroups (resource limits)
  → Starts the nginx process inside the container

Step 7: Container is running ✅
  → nginx is serving on the container's isolated network
  → You can map ports: -p 8080:80 to access from host
```

---

## L. Common Interview Questions & Answers

### Q1: Explain Docker's architecture.

> _"Docker follows a client–server architecture. The Docker CLI is the client — you type commands and it sends them to the Docker Daemon via a REST API. The Docker Daemon is the server — a background process that manages containers, images, volumes, and networks. Internally, the Daemon delegates container work to containerd (which manages container lifecycle) and runc (which actually creates containers using Linux kernel features — namespaces for isolation and cgroups for resource limits)."_

### Q2: What is the Docker Daemon?

> _"The Docker Daemon (`dockerd`) is a background service that runs on the host machine. It is the brain of Docker — it listens for API requests from the CLI, manages containers, images, networks, and volumes, and delegates actual container creation to containerd and runc. It runs as a system service and listens on a Unix socket at `/var/run/docker.sock`."_

### Q3: What is the difference between containerd and runc?

> _"containerd is a higher-level container runtime that manages the full lifecycle of containers — pulling images, creating containers, managing storage. runc is the low-level tool that does the actual work of creating a container — it sets up Linux namespaces and cgroups, creates the filesystem, and starts the process. containerd calls runc under the hood. Think of containerd as the manager and runc as the worker."_

### Q4: What are Linux namespaces and cgroups? Why are they important for Docker?

> _"Namespaces and cgroups are the two Linux kernel features that make containers work. Namespaces give each container an isolated view of the system — its own processes, network, filesystem, and hostname. Containers can't see each other's resources. cgroups (control groups) set resource limits — how much CPU and memory a container can use. Without cgroups, one container could starve all others by consuming all available resources. Together they provide the isolation and resource control that makes containers safe to run side by side."_

### Q5: What is the OCI specification?

> _"OCI stands for Open Container Initiative — an open standard that defines how containers should be built (image spec) and run (runtime spec). runc is the reference implementation of the OCI runtime spec. The OCI standard ensures that container images built with Docker can run on any OCI-compatible runtime — like Podman, containerd directly, or Kubernetes — without being locked into Docker."_

### Q6: How does the Docker CLI communicate with the Docker Daemon?

> _"The CLI communicates with the Daemon via a REST API over a Unix socket at `/var/run/docker.sock`. Every CLI command is translated into an HTTP API call — for example, `docker ps` becomes `GET /containers/json`. By default this happens locally, but you can point the CLI to a remote Daemon by setting the `DOCKER_HOST` environment variable."_

---

## M. Things to Remember for the Interview

- [ ] Docker = **Client–Server architecture** — CLI is client, Daemon is server
- [ ] **Docker Engine** = CLI + REST API + Docker Daemon — the full system
- [ ] **Docker CLI** = translates your commands into REST API calls
- [ ] **Docker Daemon (`dockerd`)** = background service, brain of Docker, does all the work
- [ ] Daemon listens on Unix socket → `/var/run/docker.sock`
- [ ] **containerd** = manages container lifecycle (create, start, stop, delete)
- [ ] **runc** = low-level, actually creates containers using Linux kernel
- [ ] **Namespaces** = isolation (PID, NET, MNT, UTS, USER)
- [ ] **cgroups** = resource limits (CPU, memory)
- [ ] **OCI** = open standard for containers — runc is the reference implementation
- [ ] containerd is used by Kubernetes directly (Docker not required)
- [ ] Docker manages 4 objects → **Images, Containers, Volumes, Networks**
- [ ] Flow: CLI → REST API → dockerd → containerd → runc → Linux kernel → Container ✅

---

_Notes prepared for Docker interview prep — Docker Architecture_
