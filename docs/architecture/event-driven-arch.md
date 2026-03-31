# Software Architecture Patterns — Complete Notes

> Focus: Event-Driven Architecture + What Every Senior Dev Must Know

---

## Table of Contents

1. [The Big Picture — Architecture Styles](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#1-the-big-picture--architecture-styles)
2. [Event-Driven Architecture (EDA)](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#2-event-driven-architecture-eda)
3. [RabbitMQ Deep Dive](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#3-rabbitmq-deep-dive)
4. [Sync vs Async — How to Decide](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#4-sync-vs-async--how-to-decide)
5. [Other Architectures You Must Know](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#5-other-architectures-you-must-know)
6. [EDA Gotchas — Production Pitfalls](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#6-eda-gotchas--production-pitfalls)
7. [When to Use What — Quick Reference](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#7-when-to-use-what--quick-reference)
8. [Agency / Client Perspective](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#8-agency--client-perspective)
9. [Key Terms Glossary](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#9-key-terms-glossary)

---

## 1. The Big Picture — Architecture Styles

Think of software architectures as **how different parts of your system communicate**. Below are the major ones every senior dev must know.

|Architecture|Core Idea|Use When|
|---|---|---|
|**Monolith**|Everything in one process|MVP, small team, early stage|
|**Request / Response**|Service A calls Service B and waits|Need an immediate answer|
|**Microservices**|Small, independent, separately deployable services|Scale, team autonomy|
|**Event-Driven**|Services communicate via async events|Decoupled reactions, async processing|
|**Pub / Sub**|Broadcast events to many subscribers|Notify multiple consumers at once|
|**CQRS**|Separate read model and write model|Scale reads/writes independently|
|**Event Sourcing**|State = full log of events (not current snapshot)|Audit trails, time-travel debugging|
|**Serverless**|Functions triggered by events, scale to zero|Variable load, cost-sensitive workloads|
|**Service Mesh**|Infrastructure layer managing service-to-service comms|Large microservices, observability|

> **Key insight:** Real production systems use **multiple patterns together**. You use REST for user-facing calls (sync) and event-driven for background processing (async). These are not competing choices.

---

## 2. Event-Driven Architecture (EDA)

### What is it?

Instead of Service A calling Service B directly (like a phone call — synchronous), Service A **publishes an event** ("ORDER_PLACED") into a message broker. Any service that cares about that event reacts to it — asynchronously, independently.

```
Service A does NOT:
  - Wait for Service B to finish
  - Know which services are consuming
  - Care if a consumer is temporarily down

Service A ONLY:
  - Publishes a well-defined event
  - Moves on immediately
```

### The 3 Core Concepts

|Concept|Definition|Example|
|---|---|---|
|**Event**|An immutable fact that something happened|`{ type: "ORDER_PLACED", orderId: "123" }`|
|**Producer**|The service that emits the event|Order Service|
|**Consumer**|The service(s) that react to the event|Notification, Inventory, Analytics|

### Event Payload Design

```typescript
// Good event shape — version it from day 1
interface OrderPlacedEvent {
  eventType: "ORDER_PLACED";
  eventVersion: "1.0";
  eventId: string;          // UUID — for deduplication
  occurredAt: string;       // ISO timestamp
  payload: {
    orderId: string;
    userId: string;
    totalAmount: number;
    items: Array<{ productId: string; qty: number }>;
  };
}
```

### Flow Diagram (Text)

```
Order Service
    │
    │ publishes event: ORDER_PLACED
    ▼
[RabbitMQ Exchange]
    │
    ├──► [notification.queue] ──► Notification Service (sends email/SMS)
    │
    ├──► [inventory.queue]    ──► Inventory Service (reserves stock)
    │
    └──► [analytics.queue]   ──► Analytics Service (tracks revenue)
```

### Key Properties

- **Decoupled** — Order Service doesn't know who consumes its events
- **Async** — Order Service doesn't wait for consumers to finish
- **Resilient** — Queue buffers messages if a consumer is temporarily down
- **Scalable** — Add more consumers without touching the producer

### Real-World Examples

|Company|Event|Consumers|
|---|---|---|
|**Uber**|Trip started|Surge pricing, driver matching, billing, ETA|
|**Netflix**|Video uploaded|Multiple quality encoders (360p, 720p, 4K)|
|**LinkedIn**|Connection made|Feed update, email notification, suggestions|
|**Amazon**|Order placed|Warehouse, shipping, billing, fraud detection|

---

## 3. RabbitMQ Deep Dive

### Full Flow

```
Producer → Exchange → Binding → Queue → Consumer
```

Each component has a specific role:

|Component|Role|
|---|---|
|**Producer**|Publishes messages to the Exchange|
|**Exchange**|Routes messages to the right queue based on rules|
|**Binding**|The rule that links an Exchange to a Queue (routing key)|
|**Queue**|Holds messages until a consumer processes them|
|**Consumer**|Pulls/receives messages from the Queue and processes them|

### Exchange Types

|Type|Behaviour|Use When|
|---|---|---|
|`direct`|Route by exact routing key match|`order.created` → one specific queue|
|`topic`|Route by wildcard pattern|`order.*` matches `order.created`, `order.shipped`|
|`fanout`|Broadcast to ALL bound queues|Notify every service simultaneously|
|`headers`|Route by message header attributes|Complex routing rules|

### Topic Exchange Wildcard Patterns

```
*  matches exactly ONE word
#  matches zero or more words

Example routing keys:
  order.created         → matches: order.*  order.#
  order.item.shipped    → matches: order.#  (NOT order.*)
  payment.failed        → matches: *.failed  payment.#
```

### Dead Letter Queue (DLQ)

A message goes to DLQ when:

- Consumer rejects it (nack without requeue)
- Message TTL expires
- Queue is full

```
Normal Queue ──► (fails 3 times) ──► Dead Letter Exchange ──► DLQ
                                                                 │
                                                          (monitor + alert)
```

> **Rule:** Always configure a DLQ and monitor it. Silent DLQ growth = silent production failures.

### Node.js / TypeScript Example

```typescript
import amqp from "amqplib";

// Producer
async function publishOrderEvent(order: Order): Promise<void> {
  const connection = await amqp.connect(process.env.RABBITMQ_URL!);
  const channel = await connection.createChannel();

  const exchange = "orders";
  const routingKey = "order.created";
  const event: OrderPlacedEvent = {
    eventType: "ORDER_PLACED",
    eventVersion: "1.0",
    eventId: crypto.randomUUID(),
    occurredAt: new Date().toISOString(),
    payload: { orderId: order.id, userId: order.userId, totalAmount: order.total, items: order.items },
  };

  await channel.assertExchange(exchange, "topic", { durable: true });
  channel.publish(exchange, routingKey, Buffer.from(JSON.stringify(event)), {
    persistent: true,           // Survives RabbitMQ restart
    contentType: "application/json",
  });

  await channel.close();
  await connection.close();
}

// Consumer
async function startNotificationConsumer(): Promise<void> {
  const connection = await amqp.connect(process.env.RABBITMQ_URL!);
  const channel = await connection.createChannel();

  await channel.assertExchange("orders", "topic", { durable: true });
  const { queue } = await channel.assertQueue("notification.queue", {
    durable: true,
    arguments: {
      "x-dead-letter-exchange": "orders.dlx",  // DLQ setup
    },
  });
  await channel.bindQueue(queue, "orders", "order.*");

  channel.prefetch(1); // Process one message at a time

  channel.consume(queue, async (msg) => {
    if (!msg) return;
    try {
      const event = JSON.parse(msg.content.toString()) as OrderPlacedEvent;
      await sendEmailNotification(event.payload);
      channel.ack(msg);           // Mark as processed
    } catch (error) {
      console.error("Failed to process message:", error);
      channel.nack(msg, false, false); // Send to DLQ
    }
  });
}
```

---

## 4. Sync vs Async — How to Decide

### Use Synchronous (REST / gRPC) when:

- Caller **needs an immediate response** to continue
- **Strong consistency** is required right now
- Low latency is critical (user is actively waiting)
- Simple one-to-one request/reply

**Examples:** User login, payment authorisation, search query, form validation, fetching a profile

### Use Asynchronous (Event-Driven / Queue) when:

- Caller **does not need an immediate reply**
- **Multiple services** need to react to the same thing
- High volume with spiky traffic (need to buffer load)
- Failure of one downstream step should not block everything
- Long-running background processing

**Examples:** Send email/SMS, update inventory, track analytics, generate reports, resize images, run fraud checks

### The Real-World Pattern

```
User places order (HTTP POST /orders)
    │
    ▼
Order Service validates + saves to DB
    │
    ├──► Returns 200 OK to user immediately (sync)
    │
    └──► Publishes ORDER_PLACED event to RabbitMQ (async)
              │
              ├──► Notification Service sends email (async)
              ├──► Inventory Service reserves stock (async)
              └──► Analytics Service records the sale (async)
```

The user gets a fast response. Everything else happens in the background.

---

## 5. Other Architectures You Must Know

### 5.1 CQRS (Command Query Responsibility Segregation)

**Idea:** Separate the path for writing data (commands) from reading data (queries). They can use different models, databases, or even services.

```
Write path:  POST /orders ──► Order Service ──► Write DB (normalised)
                                    │
                                    └──► publishes event
                                              │
                                              ▼
Read path:   GET /orders  ──► Read Service ◄── Read DB (denormalised, optimised)
```

**Use when:**

- Read and write have very different performance needs
- Complex query logic would pollute your domain model
- Need to scale reads independently of writes

**Real example:** Twitter — writing a tweet and reading your timeline go through completely different code paths and data stores.

### 5.2 Event Sourcing

**Idea:** Don't store current state. Store every event that led to it. Reconstruct state by replaying events.

```
Traditional:  users table ─ { id: 1, balance: 500 }

Event Sourced: events table ─ [
  { type: "ACCOUNT_OPENED",  amount: 0    },
  { type: "DEPOSITED",       amount: 1000 },
  { type: "WITHDRAWN",       amount: 500  },
]
// Current balance = 0 + 1000 - 500 = 500 ✓
```

**Use when:**

- Audit trail is required (banking, healthcare, legal)
- You need time-travel / replay capabilities
- Debugging complex state mutations

**Trade-off:** More complex to implement. Query patterns change. Need a way to snapshot state for performance.

### 5.3 Pub/Sub vs Queue (important distinction)

||Queue (RabbitMQ competing consumers)|Pub/Sub (Kafka topic / Redis pub-sub)|
|---|---|---|
|**Delivery**|ONE consumer gets each message|ALL subscribers get a copy|
|**Use for**|Work distribution (jobs, tasks)|Broadcasting (notifications, feeds)|
|**Example**|Process one payment at a time|Notify 3 services about a user login|

### 5.4 Serverless

Functions triggered by events. Scale to zero when idle — you pay only for execution.

```
S3 file uploaded ──► Lambda function runs ──► resizes image ──► saves back to S3
SQS message arrives ──► Lambda function runs ──► processes the message
```

**Use when:** Variable/unpredictable load, cost-sensitive, stateless operations.

**Avoid when:** Long-running processes, cold start latency matters, stateful workloads.

### 5.5 Microservices

Break the application into small, independently deployable services. Each owns its data.

```
User Service    ──► users DB
Order Service   ──► orders DB
Payment Service ──► payments DB
```

**Use when:** Large teams, need to deploy independently, different scaling requirements per service.

**Avoid when:** Small team, early stage — start with a monolith, extract to microservices when you feel the pain.

---

## 6. EDA Gotchas — Production Pitfalls

### 6.1 Idempotency ⚠️ Critical

Your consumer may receive the **same message more than once** (network issues, RabbitMQ redelivery after a crash). Your handler must be safe to run multiple times.

```typescript
// ❌ Not idempotent — sends duplicate emails
async function handleOrderPlaced(event: OrderPlacedEvent) {
  await sendEmail(event.payload.userId, "Order confirmed!");
}

// ✅ Idempotent — checks before acting
async function handleOrderPlaced(event: OrderPlacedEvent) {
  const alreadySent = await db.notifications.findOne({
    eventId: event.eventId,
  });
  if (alreadySent) return; // Safe to skip
  await sendEmail(event.payload.userId, "Order confirmed!");
  await db.notifications.create({ eventId: event.eventId });
}
```

### 6.2 Message Ordering

RabbitMQ does **not guarantee order** when multiple consumers are running. If order matters:

- Use a single consumer per queue (kills scalability)
- Use Kafka with keyed partitions (all events for `orderId:123` go to the same partition)
- Design your consumers to be order-independent

### 6.3 Dead Letter Queue — Monitor It

```
DLQ growing = real failures you don't know about.

Always:
  1. Configure DLQ for every queue
  2. Set up alerts (CloudWatch, Datadog, etc.) when DLQ depth > 0
  3. Build a DLQ replay mechanism for after you fix the bug
```

### 6.4 Eventual Consistency

When Order Service publishes and Inventory Service consumes later, there is a window where systems are inconsistent. Your UI must handle this gracefully.

```
User places order
  → UI shows "Processing your order..." (not "Success, stock reserved!")
  → Inventory Service confirms stock reserved 200ms later
  → UI updates to "Order confirmed!"
```

### 6.5 Schema Evolution

If you change your event shape (rename a field, add required fields), old consumers break. Solutions:

- **Add fields, never remove or rename** — backwards compatible
- **Version your events** — `eventVersion: "2.0"` — consumers handle both versions
- **Use a Schema Registry** (Confluent Schema Registry for Kafka, or just JSON Schema validation)

### 6.6 Observability

Async systems are harder to debug. You must have:

|Concern|Solution|
|---|---|
|**Tracing**|Correlation ID on every event, propagated through all consumers|
|**Queue depth**|Alert if queue grows too large (consumer falling behind)|
|**Consumer lag**|How far behind are consumers from producers?|
|**DLQ depth**|Must be zero in a healthy system|
|**Processing time**|How long does each consumer take per message?|

---

## 7. When to Use What — Quick Reference

|Situation|Pattern|
|---|---|
|User needs an immediate answer|REST / gRPC (synchronous)|
|One action triggers multiple reactions|Event-Driven|
|Spike traffic needs buffering|Message Queue|
|Add a new integration without changing existing code|Event-Driven (new consumer)|
|Full audit log of all state changes|Event Sourcing|
|Scale reads separately from writes|CQRS|
|Notify all services of an event|Pub/Sub (fanout)|
|Distribute jobs across multiple workers|Queue (competing consumers)|
|Function runs only on-demand|Serverless|
|Small team, getting started|Monolith (then extract later)|

---

## 8. Agency / Client Perspective

### When to pitch Event-Driven to a client

Listen for these signals in discovery calls:

|Client says|Your recommendation|
|---|---|
|"Our checkout slows down when we send emails"|Move email sending to async queue|
|"We want to add X without touching the main app"|Event-driven — new consumer, zero change to producer|
|"We need a full audit trail of everything"|Event Sourcing|
|"Our system crashes on sale days"|Queue-based buffering for spike absorption|
|"We want to add analytics without impacting the app"|New consumer on existing events|

### Honest trade-off to present to clients

```
Benefits:
  ✓ Services can be deployed independently
  ✓ Resilient — queue buffers during downtime
  ✓ Easy to add new integrations
  ✓ Naturally scalable

Costs:
  ✗ Operational complexity (monitor queues, DLQs)
  ✗ Eventual consistency — harder to reason about state
  ✗ Debugging is harder (distributed traces needed)
  ✗ More infrastructure to manage
```

**Rule of thumb for clients:** Start with REST (simple, fast to build). Add event-driven when you feel the specific pain — not before.

---

## 9. Key Terms Glossary

|Term|Meaning|
|---|---|
|**Event**|Immutable fact that something happened, with a timestamp and payload|
|**Producer / Publisher**|Service that emits events|
|**Consumer / Subscriber**|Service that reacts to events|
|**Message Broker**|Infrastructure that receives, stores, and routes messages (RabbitMQ, Kafka, SQS)|
|**Exchange**|RabbitMQ component that routes messages to queues based on rules|
|**Queue**|Buffer that holds messages until consumers process them|
|**Routing Key**|Label on a message used by the Exchange to route it to the right queue|
|**Binding**|The rule connecting an Exchange to a Queue|
|**Idempotency**|Processing the same message twice produces the same result|
|**DLQ (Dead Letter Queue)**|Queue where failed/unprocessable messages land|
|**ACK / NACK**|Consumer signals: ACK = processed OK, NACK = failed (optionally requeue)|
|**Prefetch**|How many unacknowledged messages a consumer holds at once|
|**CQRS**|Command Query Responsibility Segregation — separate read and write models|
|**Event Sourcing**|Store events (not current state) and reconstruct state by replaying them|
|**Pub/Sub**|Publish-Subscribe — broadcast to all subscribers|
|**Competing Consumers**|Multiple instances of same consumer, each gets unique messages (load balancing)|
|**Eventual Consistency**|System will become consistent, but not instantly|
|**Schema Registry**|Central store for event schemas, enforces compatibility rules|
|**Correlation ID**|Unique ID attached to a request/event and passed through all downstream services for tracing|

---

## Further Learning

- **RabbitMQ:** https://www.rabbitmq.com/tutorials
- **Kafka (when to switch):** https://kafka.apache.org/intro
- **CQRS + Event Sourcing:** https://martinfowler.com/bliki/CQRS.html
- **Designing Event-Driven Systems** — book by Ben Stopford (free PDF from Confluent)
- **Enterprise Integration Patterns** — Hohpe & Woolf (the bible of messaging patterns)

---

_Notes compiled from architecture discussion — last updated March 2026_