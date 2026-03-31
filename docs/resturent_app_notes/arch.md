# Restaurant Event-Driven App — Architecture & System Design

> Companion to `plan.md` and `docs/task.md`.  
> Stack: **Next.js (App Router) + TypeScript** · **Node/Express (TypeScript)** · **RabbitMQ** · **MongoDB** · **Docker Compose**

---

## 1. Requirements Summary

| Area | Decision |
|------|----------|
| User-facing API | **Single entry**: `ingestion-service` only |
| Inter-service comms | **Asynchronous events** via RabbitMQ (no REST between workers) |
| Broker pattern | **Topic exchange** + **per-service queue** + **routing keys** |
| Persistence | **MongoDB** — interim status for polling + final state on payment complete |
| Frontend | Static menu (fixed prices); place order → poll → pay |

---

## 2. High-Level System Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              USER BROWSER                                     │
│                     Next.js (frontend :3000)                                 │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │ HTTP (REST only here)
                                ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                     INGESTION-SERVICE (:4000)                                 │
│  POST /orders          → publish order.created                               │
│  GET  /orders/:id      → read MongoDB (status for polling)                   │
│  POST /orders/:id/pay  → publish payment.completed                           │
└───────────────┬───────────────────────────────┬─────────────────────────────┘
                │                               │
                │ publish                       │ read / write (status docs)
                ▼                               ▼
┌───────────────────────────┐       ┌──────────────────────┐
│       RABBITMQ             │       │      MONGODB           │
│  exchange: restaurant.*   │       │  orders collection   │
└───────────┬───────────────┘       └──────────────────────┘
            │
            │  order.created → cook-service
            │  order.cooked  → serving-service
            │  order.served  → payment-service
            │  payment.completed → order-service
            ▼
┌───────────────────────────────────────────────────────────────────────────┐
│  COOK-SERVICE  →  SERVING-SERVICE  →  PAYMENT-SERVICE  →  (HTTP user pays)    │
│                                                      ↓                      │
│                                            ORDER-SERVICE (on pay event)      │
└───────────────────────────────────────────────────────────────────────────┘
```

**Note:** `payment.requested` is published for **auditing / future consumers**; the UI uses **HTTP polling** of ingestion + Mongo, not a WebSocket subscription to the broker (browser does not connect to RabbitMQ).

---

## 3. RabbitMQ Topology

### 3.1 Exchange & Type

| Element | Value | Why |
|---------|--------|-----|
| Exchange name | `restaurant.events` | Single namespace for the app |
| Type | **topic** | Route by pattern; easy to add new consumers later |

### 3.2 Routing Keys (Contract)

| Routing key | Producer | Consumer |
|-------------|----------|----------|
| `order.created` | ingestion | cook |
| `order.cooked` | cook | serving |
| `order.served` | serving | payment |
| `payment.requested` | payment | *(none in this lab — optional analytics)* |
| `payment.completed` | ingestion | order |

### 3.3 Queues (One Per Consumer)

```
restaurant.events (topic)
    │
    ├── bind: order.created    → queue: cook.order_created
    ├── bind: order.cooked     → queue: serving.order_cooked
    ├── bind: order.served     → queue: payment.order_served
    └── bind: payment.completed → queue: order.payment_completed
```

> **Why one queue per service?** Competing consumers on the same queue share work; here each **stage** is a different responsibility, so each gets its **own** queue bound to the relevant routing key.

---

## 4. Data Flow (Sequence)

```
User          Ingestion       RMQ           Cook      Serving    Payment     Mongo      Order
  |               |             |             |           |           |           |          |
  |-- POST order->|             |             |           |           |           |          |
  |               |--publish---->|--order.created-------->|           |           |          |
  |               |             |             |--cook---->|           |           |          |
  |               |             |             |--publish->|--order.cooked------->|          |
  |               |             |             |           |--serve-->|           |          |
  |               |             |             |           |--publish>|--order.served        |
  |               |             |             |           |           |--upsert-->|AWAIT_PAY  |
  |               |             |             |           |           |--publish pay.req     |
  |<-poll GET-----|             |             |           |           |           |          |
  |-- POST pay--->|             |             |           |           |           |          |
  |               |--publish payment.completed-------------------------->|------>|update PAID|
```

---

## 5. MongoDB Model (Simplified)

Single collection **`orders`** (learning simplicity):

| Field | When set | Purpose |
|-------|----------|---------|
| `orderId` | ingestion | Primary key |
| `items` | ingestion / forwarded | Line items |
| `status` | lifecycle | e.g. `CREATED` → `COOKING` → … → `AWAITING_PAYMENT` → `PAID` |
| `total` | payment-service | Server-calculated amount |
| `timestamps` | various | `createdAt`, `updatedAt`, `paidAt` |

> **ingestion** may insert a row on create with `CREATED` for simpler polling, or **payment-service** is the first writer — this implementation uses **ingestion** to seed the document and **workers** to update status for visibility while learning.

---

## 6. Service Responsibilities (Why Each Exists)

| Service | Role |
|---------|------|
| **ingestion-service** | **API gateway**: auth-less REST for demo; validates menu; publishes commands/facts to the broker; **does not** implement domain steps (cook/serve/pay logic). |
| **cook-service** | Represents **kitchen** async step; could scale horizontally with **same queue** (competing consumers) in production. |
| **serving-service** | Represents **front-of-house** step; same scaling idea. |
| **payment-service** | **Price authority** — recomputes total from trusted menu table; writes **awaiting payment** state. |
| **order-service** | **Write model** completion — finalizes order after user confirms pay (simulated). |

---

## 7. Failure Handling (Basic, As Spec)

| Mechanism | Implementation |
|-----------|----------------|
| Retry | `x-retry-count` in message headers; max retries then **nack without requeue** (message drops — lab only; prod would use DLQ). |
| Logging | Every publish/consume logs `eventType`, `orderId`, `eventId`. |
| Prefetch | `prefetch(1)` per consumer for fair dispatch in demos. |

---

## 8. Security & Production Gaps (Know What This Demo Is *Not*)

- No authentication; **anyone** can POST orders.
- Menu prices must be **validated on server** (ingestion + payment) so clients cannot tamper.
- No **DLQ**, no **idempotent consumer** store, no **exactly-once** semantics.
- Mongo and RabbitMQ have **default dev credentials** in Compose — not for public internet.

---

## 9. Container Topology (Docker Compose)

```
┌─────────────┐     ┌─────────────┐
│  rabbitmq   │     │   mongodb   │
└──────┬──────┘     └──────┬──────┘
       │                   │
       └─────────┬─────────┘
                 │
    ┌────────────┼────────────┐
    ▼            ▼            ▼
 ingestion   cook  serving  payment  order
    │
    ▼
 frontend (Next.js)
```

---

_See `plan.md` for build order and runbook pointers._
