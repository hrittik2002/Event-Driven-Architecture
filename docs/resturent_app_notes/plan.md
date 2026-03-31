# Restaurant Event-Driven App — Implementation Plan

> Learning project: event-driven microservices (RabbitMQ) + MongoDB + Docker + Next.js frontend.  
> **Stack language: TypeScript** (strict) for all Node services + shared package.  
> Spec source: `docs/task.md`

---

## 1. Goals

- Practice **async integration** between services (no direct HTTP between cook/serving/payment/order).
- Keep a **single HTTP entry point** for the browser: **ingestion-service** (API gateway style).
- Use **RabbitMQ topic exchange + routing keys** so each service owns one queue and one subscription.
- Persist final truth in **MongoDB** via **order-service**, with **interim status** readable for polling after payment is requested.

---

## 2. Repository Layout

```
backend/
  shared/                 # TypeScript package: events, menu, mongoose model, rabbit helpers
  ingestion-service/      # Express REST — only service the frontend calls
  cook-service/
  serving-service/
  payment-service/
  order-service/

frontend/                 # Next.js App Router — static menu, order + pay + poll

docker-compose.yml        # RabbitMQ, MongoDB, all services, frontend
```

---

## 3. Event Pipeline (Happy Path)

| Step | Producer            | Event / routing key   | Consumer        | Notes                                      |
| ---- | ------------------- | --------------------- | --------------- | ------------------------------------------ |
| 1    | User + ingestion    | — `POST /orders`      | —               | Creates `orderId`, publishes `order.created` |
| 2    | ingestion-service   | `order.created`       | cook-service    | Simulates cooking delay                    |
| 3    | cook-service        | `order.cooked`        | serving-service | Simulates serving delay                    |
| 4    | serving-service     | `order.served`        | payment-service | Computes total, writes Mongo `AWAITING_PAYMENT`, publishes `payment.requested` |
| 5    | —                   | —                     | —               | Frontend **polls** `GET /orders/:id`       |
| 6    | User + ingestion    | — `POST .../pay`      | —               | Publishes `payment.completed`              |
| 7    | ingestion-service   | `payment.completed`   | order-service   | Marks order **completed** in MongoDB       |

---

## 4. Implementation Order (Step-by-Step)

1. **Shared module** — connection factory, `assertTopology` (exchange + queue + bind), `publishJson`, `consumeJson` with basic **retry header** (`x-retry-count`) and **logging**.
2. **RabbitMQ + MongoDB** — `docker-compose` services only; verify ports and health.
3. **ingestion-service** — `POST /orders`, `GET /orders/:orderId`, `POST /orders/:orderId/pay`; validate menu prices server-side on create; **no business logic** for cooking/serving/payment.
4. **cook-service** — consume `order.created` → delay → publish `order.cooked` (forward payload).
5. **serving-service** — consume `order.cooked` → delay → publish `order.served`.
6. **payment-service** — consume `order.served` → sum line totals → **upsert** MongoDB (`AWAITING_PAYMENT`) → publish `payment.requested`.
7. **order-service** — consume `payment.completed` → **update** MongoDB (`PAID` / completed).
8. **Frontend** — menu UI, place order, poll status, pay button.
9. **Wire Compose** — build contexts, env vars, `depends_on` with healthchecks.

---

## 5. JSON Message Shape (Learning Contract)

All messages share:

- `eventType`, `eventVersion`, `eventId`, `occurredAt`
- `payload`: `{ orderId, items: [{ name, price, quantity }] }`  
  (Items are **re-carried** through the pipeline so payment does not need a sync call to another service.)

---

## 6. Docker / Ops Notes

- **order-service** is required by the spec but was omitted from the sample compose list in `task.md` — it is included in the root `docker-compose.yml`.
- RabbitMQ image: **Alpine**, no management UI by default (lower memory). Enable management locally only if you need the UI.
- Each Node service: **multi-stage not required** — keep Dockerfiles small with `node:20-alpine` and `npm ci --omit=dev`.

---

## 7. How to Run Locally

See root **`README.md`** in the project:

- `docker compose up --build`
- Open frontend URL (e.g. `http://localhost:3000`)
- API base URL passed to the browser via `NEXT_PUBLIC_API_URL` (e.g. `http://localhost:4000`)

---

## 8. What We Deliberately Did *Not* Do (Anti-Over-Engineering)

- No Kubernetes, no saga orchestrator, no CQRS read models.
- No JWT auth (learning focus is messaging).
- No separate “read service” — ingestion reads Mongo for order status (pragmatic API gateway).

---

_Next: see `arch.md` for diagrams and system design._
