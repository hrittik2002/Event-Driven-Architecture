# Docker Networking — Complete Guide

#docker #devops #interview-prep #networking

---

## 📌 Overview Map

```
The Core Problem Docker Networking Solves:
  Containers are isolated by default.
  They cannot talk to each other or the internet.
  Docker networking is the solution.

Docker Networking
├── A. First Principles — how networking works
├── B. Key Building Blocks (veth, bridge, NAT)
├── C. Network Drivers
│     ├── Bridge  (default)
│     ├── Host
│     ├── None
│     └── Overlay (multi-host)
├── D. Custom Networks + DNS
├── E. Port Binding vs Exposing
├── F. Real-World Patterns
│     ├── Backend ↔ Database
│     └── Microservices talking to each other
└── G. Interview Cheatsheet
```

---

## A. First Principles — Start From Zero

Before Docker, before containers — let's understand why networking even needs to exist.

### What is a Network?

A network is just a system that lets two things **send messages to each other**. Every device on a network gets an **IP address** — a unique number used to identify it, like a house address.

```
Your laptop      → IP: 192.168.1.10
Your phone       → IP: 192.168.1.11
Your server      → IP: 192.168.1.50
Google's server  → IP: 142.250.80.46
```

When your laptop wants to talk to Google, it says: "Send this packet TO 142.250.80.46 FROM 192.168.1.10."

### The Problem With Containers

A container is an **isolated Linux process**. When it starts, Docker gives it:

- Its own **process space** (can't see other processes)
- Its own **filesystem** (can't see host files unless mounted)
- Its own **network namespace** (can't see any network by default)

```
Container starts → isolated box with NO network
                   Cannot reach the internet
                   Cannot reach other containers
                   Nothing can reach it
```

This isolation is a feature — containers don't accidentally interfere with each other. But in real apps, your backend needs to talk to your database. Your API needs to reach Redis. Isolation needs to be carefully and intentionally broken in the right places.

**Docker networking is exactly that — controlled, intentional connection between isolated containers.**

---

## B. Key Building Blocks

> You need to understand these three things. Everything else in Docker networking is built on top of them.

### B.1. Network Namespace — The Isolated Box

> A **network namespace** is a Linux kernel feature that gives a process its own completely separate network stack. Its own IP address, its own routing table, its own interfaces.

Think of it like this: your laptop and your phone are both in the same house (same host machine), but they each have their own separate phone line (namespace). They can't hear each other's calls unless you set up a bridge.

```
Host Machine
├── Host network namespace    → IP: 192.168.1.50, interface: eth0
├── Container 1 namespace     → IP: 172.17.0.2,   interface: eth0
├── Container 2 namespace     → IP: 172.17.0.3,   interface: eth0
└── Container 3 namespace     → IP: 172.17.0.4,   interface: eth0

Each namespace is completely blind to the others.
172.17.0.2 has no idea 172.17.0.3 exists — until Docker connects them.
```

### B.2. veth Pair — The Virtual Cable

> A **veth (virtual ethernet) pair** is a virtual network cable with two ends. Whatever goes in one end comes out the other — instantly. Docker creates one veth pair per container.

```
One end → goes inside the container (named eth0 inside)
Other end → stays on the host (named vethXXXX, e.g. veth3a8f2b)

Container 1                         Host
+------------------+                +------------------+
|  eth0            |<-- veth pair ->|  veth3a8f2b      |
|  172.17.0.2      |                |  connected to    |
|                  |                |  docker0 bridge  |
+------------------+                +------------------+
```

The container thinks `eth0` is a real network card. It has no idea it's a virtual pipe.

### B.3. docker0 Bridge — The Virtual Switch

> `docker0` is a **virtual network switch** that Docker creates on the host. It connects all containers together and acts as their gateway to the internet.

Think of `docker0` like the WiFi router in your house. Every device connects to it. Devices can talk to each other through it. And it's the single exit point to the internet.

```
HOST Machine
+-----------------------------------------------------------+
|                                                           |
|  Container1      Container2      Container3               |
|  172.17.0.2      172.17.0.3      172.17.0.4               |
|      |               |               |                    |
|    veth            veth            veth                   |
|      |               |               |                    |
|      +---------------+---------------+                    |
|                      |                                    |
|             +--------+--------+                           |
|             |    docker0      |  ← virtual switch         |
|             |  172.17.0.1     |  ← also the gateway IP    |
|             +--------+--------+                           |
|                      |                                    |
|             Host Network Stack                            |
|                      |  ← NAT happens here                |
+-----------------------------------------------------------+
                        |
                     ROUTER → INTERNET
```

`docker0` has two jobs:

- **Bridge role** → forward packets between containers on the same network
- **Gateway role** → route packets from containers to the internet (via the host)

### B.4. NAT — Why Container IPs Are Hidden

> **NAT (Network Address Translation)** rewrites the source IP of outbound packets. Container IPs (`172.17.x.x`) are private — the internet has no idea they exist. NAT swaps the container's private IP with the host's real IP before the packet leaves.

```
Container 1 sends a packet:
  FROM: 172.17.0.2  →  TO: 142.250.80.46 (Google)

Packet hits Host Network Stack:
  iptables NAT rule fires:
  FROM: 172.17.0.2  →  FROM: 192.168.1.50  (host IP)

Google receives packet from 192.168.1.50
Google replies to 192.168.1.50
Host receives reply, NAT reverses:
  192.168.1.50 → 172.17.0.2
Container 1 gets the response
```

The container never knows NAT happened. Google never knows a container was involved.

---

## C. Network Drivers

> A **network driver** is the strategy Docker uses to connect containers. Different drivers make different trade-offs between isolation, performance, and flexibility.

### C.1. Bridge Driver — The Default

**What it is:** When you run any container without specifying a network, Docker uses the bridge driver. The container connects to `docker0` via a veth pair, gets a private IP, and can reach the internet via NAT.

```bash
docker run nginx          # uses bridge by default
docker run --network bridge nginx  # same thing, explicit
```

**The complete flow when a container starts:**

```
Step 1: Docker creates a network namespace for the container

Step 2: Docker creates a veth pair
        → eth0 end goes inside the container
        → vethXXXX end stays on the host

Step 3: Docker assigns an IP from the 172.17.0.0/16 subnet
        → 172.17.0.2 for first container
        → 172.17.0.3 for second, and so on

Step 4: Docker connects vethXXXX to docker0 bridge
        → container can now reach other containers

Step 5: Docker adds iptables NAT rules
        → outbound traffic from 172.17.x.x gets rewritten to host IP
```

**Container-to-container on default bridge:**

```
Container1 (172.17.0.2) → wants to ping Container2 (172.17.0.3)

Container1 sends packet: FROM 172.17.0.2 TO 172.17.0.3
→ veth → docker0
→ docker0 sees: destination is on the same subnet (172.17.0.0/16)
→ docker0 forwards directly to Container2's veth
→ Container2 receives the packet

No internet involved. No NAT. Direct local forwarding.
```

**Limitation of default bridge — no DNS:**

On the default bridge network, containers can only reach each other by **IP address**. There is no name resolution. This is a real problem because container IPs can change every time you restart them.

```bash
# On default bridge — this works
ping 172.17.0.3

# On default bridge — this does NOT work
ping my-database  # unknown host
```

This is why custom networks exist — and why you should always use them in real apps.

---

### C.2. Host Driver

**What it is:** The container shares the host machine's network namespace directly. No veth pair, no docker0, no NAT, no separate IP. The container and the host are on the same network.

```bash
docker run --network host nginx
```

```
Default Bridge:                     Host Network:
Container has IP 172.17.0.2        Container has NO separate IP
Packet goes: container →           Packet goes: container process
  veth → docker0 → NAT → host        → host eth0 directly
                                    Same IP: 192.168.1.50
```

**Port mapping is not needed** because the container IS on the host network:

```bash
# Bridge — must map ports
docker run -p 8080:80 nginx     # host:8080 → container:80

# Host — no mapping needed, nginx binds to host port 80 directly
docker run --network host nginx  # nginx listens on 192.168.1.50:80
```

**The trade-off:** You gain performance (no NAT, no veth overhead) but lose isolation. The container can see all host network traffic and bind to any host port.

```
⚠️ Port Conflict Warning
If the host already uses port 80 → container fails to start
Two containers on host network cannot use the same port
```

**Use host network for:**

- Monitoring agents that must observe host network interfaces
- High-throughput proxies (NGINX, Envoy) where NAT overhead matters
- Network debugging tools

---

### C.3. None Driver

**What it is:** The container gets its own network namespace but nothing is connected to it. No interfaces, no IP, no routing. Complete network isolation.

```bash
docker run --network none alpine
```

```
Container starts:
  Has network namespace: YES
  Has eth0 interface:    NO
  Has IP address:        NO
  Can reach internet:    NO
  Can reach containers:  NO
```

**Use none for:**

- Batch jobs that only read from mounted volumes and never need network
- Security-critical containers that must never make outbound calls
- Testing: "does my app work with no network?"

---

### C.4. Overlay Driver (Multi-Host)

**What it is:** Creates a virtual network that spans **multiple Docker host machines**. Containers on different physical servers can communicate as if they were on the same local network. Used in Docker Swarm and Kubernetes.

```
Host Machine A (IP: 10.0.0.1)    Host Machine B (IP: 10.0.0.2)
+------------------------+        +------------------------+
| Container 1            |        | Container 2            |
| overlay IP: 10.0.0.10  |        | overlay IP: 10.0.0.11  |
+----------+-------------+        +-------------+----------+
           |                                    |
           +----------VXLAN Tunnel--------------+
                  (packets travel over real network
                   but appear to be on same LAN)
```

> **VXLAN** (Virtual Extensible LAN) is the tunneling technology that wraps container packets inside UDP packets so they can travel across real networks while appearing local to the containers.

Overlay networking is what makes Kubernetes pods on different nodes communicate. This is covered in depth in the Kubernetes networking section.

---

## D. Custom Networks + DNS — The Right Way to Connect Containers

> This is the most important section for real-world work. **Always use custom networks in production.** Never rely on the default bridge.

### Why Custom Networks?

The default `docker0` bridge has one critical missing feature: **DNS**. Containers can only reach each other by IP, not by name. In real apps this is unusable because:

- Container IPs change on every restart
- You can't hardcode IPs in your app config
- You need `backend` to be able to say "connect to `database`" — not "connect to 172.17.0.3"

Custom bridge networks give you **automatic DNS resolution** — Docker runs an internal DNS server that maps container names to their current IPs automatically.

### Creating and Using Custom Networks

```bash
# Create a custom bridge network
docker network create my-app-network

# Run containers on it — give them names
docker run -d --network my-app-network --name backend  node-app
docker run -d --network my-app-network --name database postgres
docker run -d --network my-app-network --name cache    redis
```

Now inside the `backend` container:

```bash
# Reach database by NAME — Docker DNS resolves it
ping database          # works! → 172.18.0.3 (or whatever IP)
curl http://database:5432  # works!
curl http://cache:6379     # works!

# You never need to know the IP
# Even if containers restart and get new IPs → DNS always updates
```

### How Docker DNS Works Internally

```
backend container wants to connect to "database"

Step 1: backend sends DNS query:
        "What is the IP of 'database'?"
        → sends to 127.0.0.11 (Docker's embedded DNS server)

Step 2: Docker DNS server looks up "database" in its registry
        → finds: database container → 172.18.0.3

Step 3: Returns 172.18.0.3 to backend container

Step 4: backend connects to 172.18.0.3:5432

When database container restarts and gets new IP 172.18.0.4:
→ Docker DNS updates automatically
→ Next DNS query returns 172.18.0.4
→ No config change needed in backend
```

```
127.0.0.11 is Docker's magic DNS IP
It only exists inside containers on custom networks
```

### Inspecting Networks

```bash
# List all networks
docker network ls

# Inspect a network — see connected containers and their IPs
docker network inspect my-app-network

# Connect a running container to a network
docker network connect my-app-network my-container

# Disconnect
docker network disconnect my-app-network my-container

# Remove a network (all containers must be disconnected first)
docker network rm my-app-network
```

### Network Isolation Between Custom Networks

Containers on different custom networks **cannot reach each other** by default. This is a security feature — your frontend network cannot accidentally talk to your database network.

```
my-frontend-network:           my-backend-network:
  frontend (172.18.0.2)          backend  (172.19.0.2)
  nginx    (172.18.0.3)          database (172.19.0.3)
                                 redis    (172.19.0.4)

frontend → backend?   BLOCKED (different networks)
frontend → database?  BLOCKED
backend  → database?  ALLOWED (same network)
```

**To connect two networks** — attach a container to both:

```bash
# backend needs to be reachable from frontend AND reach database
docker network connect my-frontend-network backend
# Now backend is on BOTH networks — bridge between them
```

---

## E. Port Binding vs Exposing

> These two concepts are constantly confused. They do completely different things.

### EXPOSE — Documentation Only

`EXPOSE` in a Dockerfile is just a **comment**. It tells other developers "this container listens on this port." It does **nothing** to the actual network.

```dockerfile
# In Dockerfile
EXPOSE 3000   ← this does NOTHING to open the port
              ← it's documentation only
              ← the port is still not reachable from outside
```

```bash
# Even after building and running:
docker run my-app     # port 3000 still not reachable from host
```

### -p (Port Binding) — Actually Opens the Port

`-p` creates an **iptables rule** on the host that forwards traffic from a host port to the container port. This is what actually makes a container reachable from outside.

```bash
docker run -p 3000:3000 my-app
#              ^     ^
#           host   container
#           port    port

# Now: requests to host:3000 → forwarded to container:3000
```

**The iptables rule Docker creates:**

```
Incoming packet to host port 3000
  → iptables DNAT rule fires
  → destination rewritten to container IP:3000 (e.g. 172.17.0.2:3000)
  → packet forwarded to container
```

### Port Binding Patterns

```bash
# Map same port
docker run -p 3000:3000 my-app

# Map different ports — host 8080 → container 80
docker run -p 8080:80 nginx

# Bind to specific host IP only (more secure)
docker run -p 127.0.0.1:3000:3000 my-app
# Only localhost can reach it — not other machines on the network

# Map to a random host port (Docker picks)
docker run -p 3000 my-app     # check with docker port my-app

# Expose all EXPOSE'd ports (uses random host ports)
docker run -P my-app
```

### Summary — EXPOSE vs -p

||EXPOSE|-p flag|
|---|---|---|
|What it does|Documents which port|Creates iptables forwarding rule|
|Opens port on host|❌ No|✅ Yes|
|Required|No|Yes (for external access)|
|Who uses it|Dockerfile authors|docker run command|
|Container-to-container|Still works without it|Not needed for internal traffic|

> **Key insight:** Containers on the same custom network can reach each other on ANY port — no `-p` needed. Port binding (`-p`) is only needed when something **outside Docker** (your browser, external API, another server) needs to reach the container.

---

## F. Real-World Patterns

### Pattern 1 — Backend ↔ Database

This is the most common Docker setup. A backend API talks to a database. They should be on the same private network, and only the backend should be exposed to the outside.

```bash
# Step 1: Create a private network for backend + DB
docker network create app-network

# Step 2: Start database — NOT exposed to outside
docker run -d \
  --network app-network \
  --name postgres \
  -e POSTGRES_PASSWORD=secret \
  -e POSTGRES_DB=mydb \
  postgres:15

# Step 3: Start backend — exposed on port 3000
docker run -d \
  --network app-network \
  --name backend \
  -p 3000:3000 \
  -e DATABASE_URL=postgresql://postgres:secret@postgres:5432/mydb \
  my-backend-image

# Note: DATABASE_URL uses "postgres" as hostname — Docker DNS resolves it
```

```
INTERNET
    |
    | port 3000
    v
HOST MACHINE (192.168.1.50)
    |
    | iptables forward :3000 → container
    v
+-- app-network --------------------------------+
|                                               |
|  backend (172.18.0.2) ←→ postgres (172.18.0.3)|
|  port 3000 (exposed)      port 5432 (private) |
|                                               |
+-----------------------------------------------+

postgres is NOT reachable from outside the host — ever.
backend can reach postgres by name: "postgres:5432"
Outside world can only reach backend on port 3000.
```

**In your backend app config:**

```javascript
// Node.js / Express
const db = new Pool({
  connectionString: process.env.DATABASE_URL
  // DATABASE_URL = postgresql://postgres:secret@postgres:5432/mydb
  //                                              ↑
  //                              Docker DNS resolves "postgres"
  //                              to the actual container IP
});
```

---

### Pattern 2 — Microservices Talking to Each Other

In a microservices setup you have many services that need to communicate. The pattern is:

- One network per logical group (or one shared network)
- Services find each other by name (Docker DNS)
- Only the API Gateway or reverse proxy is exposed to the outside

```bash
# Create the shared microservices network
docker network create microservices-net

# Start all services — none exposed to outside except gateway
docker run -d --network microservices-net --name user-service    user-image
docker run -d --network microservices-net --name order-service   order-image
docker run -d --network microservices-net --name payment-service payment-image
docker run -d --network microservices-net --name redis           redis:alpine
docker run -d --network microservices-net --name postgres        postgres:15

# Only the API gateway is exposed
docker run -d \
  --network microservices-net \
  --name api-gateway \
  -p 80:80 \
  gateway-image
```

```
INTERNET
    |
    | port 80
    v
+-- microservices-net ------------------------------------------+
|                                                               |
|  api-gateway (exposed: 80)                                    |
|      |                                                        |
|      +--→ user-service:3001   (private, DNS by name)         |
|      +--→ order-service:3002  (private, DNS by name)         |
|      +--→ payment-service:3003 (private, DNS by name)        |
|                                                               |
|  order-service --→ postgres:5432  (private)                  |
|  user-service  --→ redis:6379     (private)                  |
|                                                               |
+---------------------------------------------------------------+

Nothing except the api-gateway is reachable from outside.
All internal traffic uses container names — no IPs needed.
```

**Inside order-service — calling user-service:**

```javascript
// order-service calls user-service by name
const user = await fetch('http://user-service:3001/users/123');
// Docker DNS resolves "user-service" to whatever IP it has
// Works even after restarts and IP changes
```

---

### Pattern 3 — Docker Compose (Real Production Way)

In real projects you never run `docker run` commands manually for multi-container apps. You use **Docker Compose** — a tool that reads a YAML file and creates all containers, networks, and volumes for you.

```yaml
# docker-compose.yml
version: '3.8'

services:
  backend:
    build: ./backend
    ports:
      - "3000:3000"          # only backend exposed
    environment:
      - DATABASE_URL=postgresql://postgres:secret@postgres:5432/mydb
      - REDIS_URL=redis://redis:6379
    depends_on:
      - postgres
      - redis

  postgres:
    image: postgres:15
    environment:
      - POSTGRES_PASSWORD=secret
      - POSTGRES_DB=mydb
    volumes:
      - postgres-data:/var/lib/postgresql/data
    # NO ports: — not exposed to outside

  redis:
    image: redis:alpine
    # NO ports: — not exposed to outside

volumes:
  postgres-data:
```

```bash
docker compose up -d
```

**Docker Compose automatically:**

- Creates a custom network named `projectname_default`
- Puts all services on that network
- Sets up DNS so services reach each other by service name
- Manages startup order (`depends_on`)

Inside `backend`, the connection strings work because:

- `postgres` resolves to the postgres container IP via Docker DNS
- `redis` resolves to the redis container IP via Docker DNS

---

## G. Driver Comparison — Quick Reference

|Feature|Bridge (default)|Custom Bridge|Host|None|
|---|---|---|---|---|
|Container gets own IP|✅|✅|❌ (uses host)|❌|
|DNS by container name|❌|✅|❌|❌|
|Container-to-container|✅ (by IP only)|✅ (by name)|✅|❌|
|Internet access|✅ (via NAT)|✅ (via NAT)|✅ (direct)|❌|
|Port mapping needed|✅|✅|❌|❌|
|Network isolation|Medium|Strong|None|Complete|
|Use case|Quick testing|All real apps|Perf/monitoring|Batch/security|

---

## H. Things to Remember for the Interview

- [ ] Containers are **network-isolated by default** — networking is the intentional exception
- [ ] **veth pair** = virtual cable — one end in container (`eth0`), other end on host connected to bridge
- [ ] **docker0** = virtual switch — bridges containers together and acts as gateway to internet
- [ ] **NAT** = rewrites container private IP to host IP for outbound traffic via iptables
- [ ] Default bridge **has no DNS** — containers only reach each other by IP
- [ ] **Custom bridge networks have DNS** — containers reach each other by name — always use custom networks in real apps
- [ ] `127.0.0.11` = Docker's internal DNS server — only exists inside containers on custom networks
- [ ] **EXPOSE** = documentation only, does nothing to actual networking
- [ ] **`-p host:container`** = iptables DNAT rule — what actually opens the port
- [ ] Port mapping only needed for **external traffic** — internal container-to-container traffic needs no `-p`
- [ ] **Host network** = no veth, no NAT, container shares host IP — fast but no isolation
- [ ] Containers on **different networks cannot reach each other** by default — security by design
- [ ] **Docker Compose** automatically creates a custom network — all services get DNS for free
- [ ] In microservices: **only expose the gateway** — all internal services stay private on the shared network

---

_Notes prepared for Docker interview prep — Docker Networking (Complete Guide)_
