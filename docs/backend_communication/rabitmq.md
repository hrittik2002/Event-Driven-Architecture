# RabbitMQ — Ultimate Senior Developer Notes

> Built from first principles. Everything you need to know — from internals to production patterns.

---

## Table of Contents

1. [Why RabbitMQ Exists — The Problem It Solves](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#1-why-rabbitmq-exists--the-problem-it-solves)
2. [Core Concepts & Architecture](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#2-core-concepts--architecture)
3. [Connections & Channels](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#3-connections--channels)
4. [Exchanges — The Routing Brain](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#4-exchanges--the-routing-brain)
5. [Queues — Deep Dive](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#5-queues--deep-dive)
6. [Message Lifecycle & Properties](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#6-message-lifecycle--properties)
7. [Acknowledgements — ACK / NACK / Reject](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#7-acknowledgements--ack--nack--reject)
8. [Dead Letter Queues (DLQ)](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#8-dead-letter-queues-dlq)
9. [Message Ordering & FIFO](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#9-message-ordering--fifo)
10. [Reliability Patterns](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#10-reliability-patterns)
11. [Consumer Patterns & Prefetch](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#11-consumer-patterns--prefetch)
12. [Production-Ready Node.js / TypeScript Code](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#12-production-ready-nodejs--typescript-code)
13. [Observability — Monitoring & Alerting](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#13-observability--monitoring--alerting)
14. [Clustering & High Availability](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#14-clustering--high-availability)
15. [RabbitMQ vs Kafka — When to Switch](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#15-rabbitmq-vs-kafka--when-to-switch)
16. [Common Mistakes & Gotchas](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#16-common-mistakes--gotchas)
17. [Quick Reference Cheatsheet](https://claude.ai/chat/4980da91-aa3b-4611-80e4-aef901a3073a#17-quick-reference-cheatsheet)

---

## 1. Why RabbitMQ Exists — The Problem It Solves

When multiple services need to communicate, direct coupling creates serious problems:

|Problem|Direct Coupling|With RabbitMQ|
|---|---|---|
|**Service B is down**|Service A crashes or throws error|Message is queued, delivered when B recovers|
|**Traffic spike**|Service B gets overwhelmed|Queue absorbs the spike, B processes at its pace|
|**Adding new consumer**|Must modify Service A to call C|New consumer binds to existing queue — A unchanged|
|**Different speeds**|Fast producer blocks on slow consumer|Producer moves on, queue buffers the backlog|
|**Audit / replay**|Lost on failure|Messages persist in queue|

```
WITHOUT broker:          WITH broker (RabbitMQ):

A ──► B (sync, tight)    A ──► [Queue] ──► B
A ──► C (sync, tight)    A ──► [Queue] ──► C
                                           ──► D  (add new consumer, A unchanged)
```

**RabbitMQ in one sentence:** An open-source message broker built on AMQP, written in Erlang, that routes messages between producers and consumers via exchanges and queues — asynchronously, reliably, and at scale.

**Built on:**

- **AMQP (Advanced Message Queuing Protocol)** — defines message formatting, routing, delivery rules, and roles (exchanges, queues, bindings, acks)
- **Erlang** — designed for highly concurrent, distributed, fault-tolerant systems; gives RabbitMQ exceptional stability under load

---

## 2. Core Concepts & Architecture

### The Full Flow

```
Producer
  │
  │  publish(exchange, routingKey, message)
  ▼
Exchange  ──[binding + routing key]──►  Queue  ──►  Consumer
                                         │
                                    stores messages
                                    until consumed
```

### Component Responsibilities

|Component|Role|Analogy|
|---|---|---|
|**Producer**|Publishes messages to an exchange. Never publishes directly to a queue.|Postal sender|
|**Exchange**|Receives messages from producer. Routes to queues based on type + bindings.|Post office sorting room|
|**Binding**|The rule linking an exchange to a queue. Includes optional routing/binding key.|Address label rule|
|**Routing Key**|Label attached to a message by the producer. Used by exchange to match bindings.|Recipient address on envelope|
|**Binding Key**|Pattern defined on the binding (exchange → queue link). Matched against routing key.|Sorting rule in the post office|
|**Queue**|FIFO buffer storing messages until consumed. Persists messages if durable.|Mailbox|
|**Consumer**|Subscribes to a queue, processes messages, sends ACK or NACK.|Mail recipient|
|**Virtual Host (vhost)**|Logical namespace. Separate exchanges, queues, users per vhost.|Separate building in a complex|

> **Critical distinction:**  
> `Routing Key` is set by the **producer on the message**.  
> `Binding Key` is set on the **exchange-to-queue binding**.  
> The exchange compares these two to decide routing.

---

## 3. Connections & Channels

### The Difference

||Connection|Channel|
|---|---|---|
|**What it is**|Physical TCP connection to the broker|Virtual logical connection inside one TCP connection|
|**Cost**|High — OS-level resource, slow to create|Low — lightweight multiplexed over TCP|
|**Use**|One per application instance|One per thread / operation|

### Why Channels Exist

Opening a new TCP connection for every publish/consume is expensive. Channels let you multiplex many logical streams over one TCP connection — like HTTP/2 streams.

```
App Instance
  │
  └── TCP Connection (one)
        ├── Channel 1  (producer thread)
        ├── Channel 2  (consumer thread 1)
        └── Channel 3  (consumer thread 2)
```

### Best Practice

```typescript
// ❌ BAD — new TCP connection per operation (very expensive)
for (const order of orders) {
  const conn = await amqp.connect(RABBITMQ_URL);
  const ch = await conn.createChannel();
  ch.publish('orders', 'order.created', Buffer.from(JSON.stringify(order)));
  await conn.close();
}

// ✅ GOOD — one connection, one channel per logical operation
const conn = await amqp.connect(RABBITMQ_URL);
const ch = await conn.createChannel();
for (const order of orders) {
  ch.publish('orders', 'order.created', Buffer.from(JSON.stringify(order)));
}
// ch and conn stay open for the lifetime of the app
```

### Connection Lifecycle Rule

```
Application starts  →  open 1 connection
                    →  create channels as needed
Application runs    →  reuse same connection + channels
Application stops   →  close channels, then close connection
```

---

## 4. Exchanges — The Routing Brain

### 4 Exchange Types

#### 1. Direct Exchange

Routes messages to queues where the **binding key exactly matches** the routing key.

```
Producer publishes with routingKey: "error"
                                         │
Exchange ────────────────────────────────┤
  binding: "info"  → Queue A  (no match) │
  binding: "error" → Queue B  ◄──────────┘ (match! delivered here)
```

**Use for:** Task routing, log levels (info/warning/error), distinct job types.

```typescript
// Setup
await channel.assertExchange('logs', 'direct', { durable: true });
await channel.assertQueue('error-logs', { durable: true });
await channel.bindQueue('error-logs', 'logs', 'error'); // binding key = 'error'

// Publish
channel.publish('logs', 'error', Buffer.from(msg)); // routing key = 'error'
```

#### 2. Fanout Exchange

Broadcasts to **ALL bound queues** — routing key is completely ignored.

```
Producer publishes (any routing key)
         │
Exchange ├──► Queue A  (notification service)
         ├──► Queue B  (audit service)
         └──► Queue C  (analytics service)
```

**Use for:** Broadcasting system-wide events, cache invalidation, real-time notifications.

```typescript
await channel.assertExchange('broadcasts', 'fanout', { durable: true });
// No routing key needed
channel.publish('broadcasts', '', Buffer.from(msg));
```

#### 3. Topic Exchange

Routes by **wildcard pattern matching** between routing key and binding key.

**Wildcard rules:**

- `*` matches exactly **one word** (dot-separated segment)
- `#` matches **zero or more words**

```
Routing key format: word1.word2.word3

Binding key: logs.info        → matches: logs.info (exact)
Binding key: logs.*           → matches: logs.info, logs.error  (NOT logs.error.critical)
Binding key: logs.#           → matches: logs, logs.info, logs.error.critical
Binding key: *.error          → matches: app.error, db.error  (NOT app.db.error)
Binding key: #                → matches everything
```

```
Producer: routingKey = "order.payment.failed"
                │
Exchange ───────┤
  "order.*"            → Queue A  (no match — 3 words, * matches 1)
  "order.#"            → Queue B  ✓ (matches — # = zero or more)
  "*.payment.*"        → Queue C  ✓ (matches — each * matches 1 word)
  "order.payment.#"    → Queue D  ✓ (matches)
```

**Use for:** Event routing with namespaced keys, multi-tenant systems, log routing by severity + source.

#### 4. Headers Exchange

Routes based on **message header attributes** instead of routing key. Useful for complex routing logic that can't be expressed in a key pattern.

```typescript
// Bind queue with header criteria
await channel.bindQueue('my-queue', 'headers-exchange', '', {
  'x-match': 'all',      // 'all' = AND logic, 'any' = OR logic
  'region': 'india',
  'priority': 'high',
});

// Publish with matching headers
channel.publish('headers-exchange', '', Buffer.from(msg), {
  headers: { region: 'india', priority: 'high' }
});
```

**Use for:** Multi-attribute routing (region + priority + type), rarely needed in practice — topic exchange covers most cases.

### Exchange Summary Table

|Type|Routing Logic|Routing Key Used?|Best For|
|---|---|---|---|
|`direct`|Exact match|Yes|Task queues, distinct job types|
|`fanout`|Broadcast all|Ignored|System-wide notifications|
|`topic`|Wildcard pattern|Yes|Namespaced event routing|
|`headers`|Header attributes|No|Complex multi-attribute routing|

### Default Exchange

Every RabbitMQ broker has a built-in **default exchange** (type: direct, name: `""`). Every queue is automatically bound to it with the queue name as the binding key.

```typescript
// Publish directly to a queue via default exchange
channel.sendToQueue('my-queue', Buffer.from(msg));
// Equivalent to: channel.publish('', 'my-queue', Buffer.from(msg))
```

---

## 5. Queues — Deep Dive

### Queue Properties

```typescript
await channel.assertQueue('task_queue', {
  durable: true,       // Survives broker restart (must also set message persistent:true)
  exclusive: false,    // Only current connection can use it (auto-deleted on disconnect)
  autoDelete: false,   // Auto-delete when last consumer unsubscribes

  arguments: {
    // TTL — Message expires if not consumed within N milliseconds
    'x-message-ttl': 60000,            // 60 seconds

    // Length limits — prevent unbounded queue growth
    'x-max-length': 10000,             // Max 10,000 messages
    'x-max-length-bytes': 10485760,    // Max 10MB total size

    // Overflow behaviour when limit hit (drop-head = drop oldest, reject-publish = reject new)
    'x-overflow': 'drop-head',

    // Dead Letter — where rejected/expired messages go
    'x-dead-letter-exchange': 'dlx',
    'x-dead-letter-routing-key': 'failed',

    // Queue expiry — auto-delete if unused for N ms
    'x-expires': 300000,               // 5 minutes

    // Priority queue — enables priority levels 0-N
    'x-max-priority': 10,

    // Lazy queue — write messages to disk immediately (low memory, higher latency)
    'x-queue-mode': 'lazy',

    // Quorum queue — for HA (preferred over classic mirroring in modern RabbitMQ)
    'x-queue-type': 'quorum',
  }
});
```

### Queue Types (Modern RabbitMQ 3.8+)

|Type|Durability|HA|Use When|
|---|---|---|---|
|**Classic**|Optional|Via mirroring (deprecated)|Simple workloads, non-critical|
|**Quorum**|Always durable|Built-in (Raft consensus)|Production, critical workloads|
|**Stream**|Always durable|Built-in|High-throughput, replay, Kafka-like|

> **Rule for production:** Use **Quorum queues** for all important queues. They use Raft consensus and survive node failures without manual mirroring config.

```typescript
// Declare a Quorum queue
await channel.assertQueue('critical_tasks', {
  durable: true,
  arguments: { 'x-queue-type': 'quorum' }
});
```

### assertQueue vs checkQueue

```typescript
// assertQueue — creates if not exists, or verifies config matches
await channel.assertQueue('my-queue', { durable: true });

// checkQueue — checks if queue exists, throws if not
// Use to verify without creating
await channel.checkQueue('my-queue');

// deleteQueue — removes queue and all messages
await channel.deleteQueue('my-queue');

// purgeQueue — removes all messages, keeps queue
await channel.purgeQueue('my-queue');
```

---

## 6. Message Lifecycle & Properties

### Message Properties

```typescript
channel.publish('exchange', 'routing.key', Buffer.from(JSON.stringify(payload)), {
  // Persistence
  persistent: true,          // Message survives broker restart (requires durable queue too)
  deliveryMode: 2,           // Same as persistent:true (2=persistent, 1=transient)

  // Identification
  messageId: crypto.randomUUID(),   // Unique ID — use for deduplication
  correlationId: 'req-abc-123',     // Link to original request (for RPC pattern)
  replyTo: 'response-queue',        // Where to send reply (for RPC pattern)

  // Content
  contentType: 'application/json',
  contentEncoding: 'utf-8',

  // Routing
  headers: { version: '1.0', source: 'order-service' },
  priority: 5,               // 0-10 (requires x-max-priority on queue)

  // Expiry
  expiration: '60000',       // Message TTL in ms (as string!)

  // Tracing
  appId: 'order-service',
  timestamp: Math.floor(Date.now() / 1000),
});
```

### Message Durability — The Full Picture

For a message to survive a broker restart, **both** conditions must be true:

```
Queue must be: durable: true
         AND
Message must be: persistent: true  (or deliveryMode: 2)

If either is false → message is lost on restart
```

### Message Lifecycle States

```
Published
  │
  ▼
Exchange routing
  │
  ├──► No matching queue → message dropped (or returned if mandatory:true)
  │
  ▼
Queue (ready)
  │
  ▼
Consumer receives (unacknowledged state)
  │
  ├──► ACK → message deleted from queue ✓
  ├──► NACK (requeue:true) → back to queue
  ├──► NACK (requeue:false) → dead letter exchange (if configured) or dropped
  └──► Consumer crashes without ACK → message requeued automatically
```

### The `mandatory` Flag

```typescript
// mandatory: true → broker returns message to producer if no queue matches
// mandatory: false (default) → message silently dropped if no match
channel.publish('exchange', 'orphan.key', Buffer.from(msg), { mandatory: true });

// Listen for returned messages
channel.on('return', (msg) => {
  console.error('Message returned — no queue matched:', msg.fields.routingKey);
});
```

---

## 7. Acknowledgements — ACK / NACK / Reject

### Why ACKs Exist

Without ACK, RabbitMQ has no way to know if a consumer successfully processed the message. ACK tells the broker: "I'm done, you can delete this message."

### ACK Modes

```typescript
// AUTO ACK (noAck: true) — broker deletes message immediately on delivery
// DANGEROUS: If consumer crashes mid-processing, message is LOST
channel.consume('queue', handler, { noAck: true }); // ❌ avoid in production

// MANUAL ACK — you explicitly tell broker when done
// SAFE: If consumer crashes, message is requeued automatically
channel.consume('queue', async (msg) => {
  if (!msg) return;
  try {
    await processMessage(msg);
    channel.ack(msg);               // ✅ success — delete from queue
  } catch (err) {
    channel.nack(msg, false, true); // ❌ failed — requeue for retry
  }
}, { noAck: false }); // noAck: false = manual ACK (this is the default)
```

### ACK / NACK / Reject Reference

```typescript
// ACK — message processed successfully, remove from queue
channel.ack(msg);
channel.ack(msg, true);  // allUpTo: true — ack all messages up to this one (batch ack)

// NACK — failed, with options
channel.nack(msg, false, true);   // (msg, allUpTo, requeue)
// requeue: true  → put back in queue (risk: infinite loop!)
// requeue: false → send to DLQ (if configured) or drop

// Reject — same as nack but only for single message
channel.reject(msg, true);   // requeue: true
channel.reject(msg, false);  // requeue: false → to DLQ or dropped
```

### Preventing Infinite Retry Loops

If a message always fails (e.g., bad data), `nack(requeue:true)` creates an infinite loop. Solutions:

**Option 1: Retry counter in headers**

```typescript
channel.consume('queue', async (msg) => {
  if (!msg) return;
  const retryCount = (msg.properties.headers?.['x-retry-count'] ?? 0) as number;

  try {
    await processMessage(msg);
    channel.ack(msg);
  } catch (err) {
    if (retryCount >= 3) {
      channel.nack(msg, false, false); // Give up → send to DLQ
    } else {
      // Re-publish with incremented retry count
      channel.publish('exchange', msg.fields.routingKey, msg.content, {
        ...msg.properties,
        headers: { ...msg.properties.headers, 'x-retry-count': retryCount + 1 },
      });
      channel.ack(msg); // ack original so it's not requeued
    }
  }
});
```

**Option 2: Use x-death header (automatic)**

RabbitMQ automatically adds an `x-death` header each time a message is dead-lettered. Check it to limit retries.

---

## 8. Dead Letter Queues (DLQ)

### What is a DLQ?

A DLQ is a regular queue that receives messages that couldn't be processed. Messages end up in DLQ when:

1. Consumer sends `nack` or `reject` with `requeue: false`
2. Message TTL expires in the queue
3. Queue length limit is exceeded (`x-overflow: drop-head`)

### Setup Pattern

```typescript
// Step 1: Declare the DLX (Dead Letter Exchange) and DLQ
await channel.assertExchange('dlx', 'direct', { durable: true });
await channel.assertQueue('tasks.dlq', { durable: true });
await channel.bindQueue('tasks.dlq', 'dlx', 'tasks.failed');

// Step 2: Declare the main queue — pointing to DLX on failure
await channel.assertQueue('tasks', {
  durable: true,
  arguments: {
    'x-dead-letter-exchange': 'dlx',
    'x-dead-letter-routing-key': 'tasks.failed',
    'x-message-ttl': 30000,   // Messages also DLQ after 30s if not consumed
  }
});

// Step 3: Consumer — send to DLQ on unrecoverable failure
channel.consume('tasks', async (msg) => {
  if (!msg) return;
  try {
    await processTask(msg);
    channel.ack(msg);
  } catch (err) {
    if (isUnrecoverable(err)) {
      channel.nack(msg, false, false); // → goes to DLQ
    } else {
      channel.nack(msg, false, true);  // → retry (requeue)
    }
  }
});
```

### DLQ with Automatic Retry (Exponential Backoff)

```
Main Queue (x-dead-letter-exchange → retry-exchange)
      │
      │ nack(requeue:false)
      ▼
Retry Queue (x-message-ttl: 5000ms, x-dead-letter-exchange → main-exchange)
      │
      │ (after TTL expires, message re-enters main queue automatically)
      ▼
Main Queue (message retried)
      │
      │ (after max retries, route to final DLQ)
      ▼
Dead Queue (manual inspection)
```

### Monitoring DLQ — Critical Rule

```
DLQ depth > 0 = something is broken in production.
Set an alert. Always. No exceptions.
```

---

## 9. Message Ordering & FIFO

### What RabbitMQ Guarantees

- Messages are **enqueued in order** ✓
- With a **single consumer + prefetch 1**, messages are **delivered and processed in FIFO order** ✓
- **No global ordering guarantee** across multiple consumers ✗

### When FIFO Breaks

|Scenario|Effect on Order|
|---|---|
|Multiple consumers on same queue|Messages processed in parallel — completion order not guaranteed|
|Prefetch > 1|Consumer holds N messages — processes may complete out of order|
|NACK + requeue|Message goes back to queue (often to the front) — disrupts order|
|Consumer crash|Unacked messages requeued — position may change|
|Priority queue enabled|Higher priority messages bypass earlier ones — by design|

### Ordering Strategies

**1. Strict FIFO (single consumer model)**

```
Queue → [one consumer, prefetch=1]
+ Guarantees strict order
- No horizontal scale
```

**2. Partitioned ordering (partial FIFO)**

```
order.user_123 → Queue A → Consumer A  (all orders for user 123 in order)
order.user_456 → Queue B → Consumer B  (all orders for user 456 in order)
```

Use topic/direct exchange with entity ID as routing key. Preserves per-entity order.

**3. Accept eventual ordering** For most analytics, notifications, and async jobs — order rarely matters. Design your consumers to be order-independent.

> **Kafka alternative:** If strict global ordering is a hard requirement at scale, consider Kafka with partitioned topics — ordering is guaranteed within a partition.

---

## 10. Reliability Patterns

### Publisher Confirms

By default, `channel.publish()` is fire-and-forget. Publisher confirms make the broker acknowledge receipt.

```typescript
// Enable confirms on channel
await channel.confirmSelect();

// Publish and wait for broker ACK
channel.publish('exchange', 'key', Buffer.from(msg), { persistent: true });

// Wait for confirm (for the last published message)
const confirmed = await channel.waitForConfirms();
// Returns true if all confirms received, throws if any nacked
```

**For high-throughput, use callbacks instead of awaiting each message:**

```typescript
channel.publish('exchange', 'key', Buffer.from(msg), {}, (err, ok) => {
  if (err) {
    // Broker nacked — retry or log
  }
});
```

### Idempotent Consumers — The Most Important Pattern

Your consumer will receive duplicate messages. Network issues, consumer crashes before ACK, broker restarts — all cause redelivery. Your handler MUST be idempotent.

```typescript
async function handleOrderPlaced(msg: amqp.Message, channel: amqp.Channel): Promise<void> {
  const event = JSON.parse(msg.content.toString()) as OrderPlacedEvent;
  const { messageId } = msg.properties;

  // Check if already processed using the unique messageId
  const alreadyProcessed = await redis.exists(`processed:${messageId}`);
  if (alreadyProcessed) {
    channel.ack(msg); // Acknowledge but skip — already done
    return;
  }

  try {
    await sendConfirmationEmail(event.payload);
    // Mark as processed atomically (with TTL to avoid unbounded growth)
    await redis.setex(`processed:${messageId}`, 86400, '1'); // 24hr TTL
    channel.ack(msg);
  } catch (err) {
    channel.nack(msg, false, true); // Retry
  }
}
```

### Transaction Support (Rarely Used)

RabbitMQ has AMQP transactions but they are **very slow** (10x slower than normal). Prefer publisher confirms instead.

```typescript
// AMQP transactions — avoid unless you absolutely need them
await channel.txSelect();
channel.publish('exchange', 'key', Buffer.from(msg));
await channel.txCommit();  // or channel.txRollback()
```

---

## 11. Consumer Patterns & Prefetch

### Prefetch — The Most Misunderstood Setting

`prefetch` (also called `QoS — Quality of Service`) controls how many **unacknowledged messages** a consumer holds at once.

```typescript
channel.prefetch(1); // Consumer gets 1 message at a time, waits for ACK before getting next
```

|Prefetch Value|Behaviour|Use When|
|---|---|---|
|`1`|One at a time — strict, safe, slow|Order matters, slow processing|
|`10-50`|Batch — good balance|Most production use cases|
|`0` (unlimited)|Consumer gets all messages at once — can overwhelm|Never in production|

```
prefetch = 1:    [msg1] → process → ACK → [msg2] → process → ACK
prefetch = 3:    [msg1, msg2, msg3] all in-flight simultaneously
                 → process (any order) → ACK each independently
```

> **Rule of thumb:** Start with `prefetch(10)`. If messages are slow to process (DB calls, HTTP), lower it. If messages are fast (in-memory), raise it.

### Competing Consumers (Horizontal Scaling)

Multiple instances of the same consumer service all subscribe to the same queue. RabbitMQ round-robins messages across them.

```
Queue: task.queue
  │
  ├──► Consumer Instance 1 (prefetch 10)
  ├──► Consumer Instance 2 (prefetch 10)
  └──► Consumer Instance 3 (prefetch 10)
```

```typescript
// All three instances run the same code
// RabbitMQ distributes messages automatically
channel.consume('task.queue', handleTask, { noAck: false });
```

### Work Queue Pattern (Task Distribution)

```typescript
// Producer — publish tasks
async function publishTask(task: Task): Promise<void> {
  await channel.assertQueue('tasks', { durable: true });
  channel.sendToQueue('tasks', Buffer.from(JSON.stringify(task)), {
    persistent: true,
    messageId: crypto.randomUUID(),
  });
}

// Consumer — process tasks (multiple instances)
async function startWorker(): Promise<void> {
  await channel.assertQueue('tasks', { durable: true });
  channel.prefetch(10); // Don't overwhelm this worker
  channel.consume('tasks', async (msg) => {
    if (!msg) return;
    try {
      await processTask(JSON.parse(msg.content.toString()));
      channel.ack(msg);
    } catch (err) {
      channel.nack(msg, false, false); // → DLQ
    }
  });
}
```

### RPC Pattern (Request/Reply over RabbitMQ)

Use when you need a response from a consumer. Rarely needed — prefer REST for sync calls.

```typescript
// Client (sends request, waits for reply)
const replyQueue = await channel.assertQueue('', { exclusive: true }); // temp queue
const correlationId = crypto.randomUUID();

channel.publish('rpc_exchange', 'rpc.add', Buffer.from(JSON.stringify({ a: 5, b: 3 })), {
  correlationId,
  replyTo: replyQueue.queue,
});

// Server (processes + replies)
channel.consume('rpc_queue', (msg) => {
  if (!msg) return;
  const { a, b } = JSON.parse(msg.content.toString());
  const result = a + b;
  channel.sendToQueue(msg.properties.replyTo, Buffer.from(String(result)), {
    correlationId: msg.properties.correlationId,
  });
  channel.ack(msg);
});
```

---

## 12. Production-Ready Node.js / TypeScript Code

### Connection Manager (Reconnect on Failure)

```typescript
import amqp, { Connection, Channel } from 'amqplib';

class RabbitMQClient {
  private connection: Connection | null = null;
  private channel: Channel | null = null;
  private readonly url: string;
  private reconnectDelay = 5000;

  constructor(url: string) {
    this.url = url;
  }

  async connect(): Promise<void> {
    try {
      this.connection = await amqp.connect(this.url);
      this.channel = await this.connection.createChannel();

      // Listen for connection errors — attempt reconnect
      this.connection.on('error', (err) => {
        console.error('RabbitMQ connection error:', err.message);
        this.reconnect();
      });

      this.connection.on('close', () => {
        console.warn('RabbitMQ connection closed — reconnecting...');
        this.reconnect();
      });

      console.log('RabbitMQ connected');
    } catch (err) {
      console.error('RabbitMQ connection failed:', err);
      setTimeout(() => this.connect(), this.reconnectDelay);
    }
  }

  private reconnect(): void {
    this.connection = null;
    this.channel = null;
    setTimeout(() => this.connect(), this.reconnectDelay);
  }

  getChannel(): Channel {
    if (!this.channel) throw new Error('RabbitMQ channel not ready');
    return this.channel;
  }

  async close(): Promise<void> {
    await this.channel?.close();
    await this.connection?.close();
  }
}

// Singleton — reuse across app
export const rabbitMQ = new RabbitMQClient(process.env.RABBITMQ_URL!);
```

### Producer — Type-Safe Event Publisher

```typescript
interface BaseEvent<T extends string, P> {
  eventType: T;
  eventVersion: string;
  eventId: string;
  occurredAt: string;
  payload: P;
}

type OrderPlacedEvent = BaseEvent<'ORDER_PLACED', {
  orderId: string;
  userId: string;
  totalAmount: number;
}>;

class EventPublisher {
  constructor(private channel: Channel) {}

  async publish<T extends BaseEvent<string, unknown>>(
    exchange: string,
    routingKey: string,
    event: T
  ): Promise<void> {
    const message = Buffer.from(JSON.stringify(event));
    const options: amqp.Options.Publish = {
      persistent: true,
      contentType: 'application/json',
      messageId: event.eventId,
      timestamp: Math.floor(Date.now() / 1000),
      headers: { 'x-event-version': event.eventVersion },
    };

    const sent = this.channel.publish(exchange, routingKey, message, options);
    if (!sent) {
      // Channel buffer is full — implement backpressure
      await new Promise<void>((resolve) =>
        this.channel.once('drain', resolve)
      );
    }
  }
}

// Usage
const publisher = new EventPublisher(rabbitMQ.getChannel());
await publisher.publish<OrderPlacedEvent>('orders', 'order.placed', {
  eventType: 'ORDER_PLACED',
  eventVersion: '1.0',
  eventId: crypto.randomUUID(),
  occurredAt: new Date().toISOString(),
  payload: { orderId: 'o-123', userId: 'u-456', totalAmount: 299.99 },
});
```

### Consumer — With Retry Logic and DLQ

```typescript
interface ConsumerOptions {
  queue: string;
  prefetch?: number;
  maxRetries?: number;
}

class EventConsumer {
  constructor(private channel: Channel) {}

  async subscribe(
    options: ConsumerOptions,
    handler: (payload: unknown) => Promise<void>
  ): Promise<void> {
    const { queue, prefetch = 10, maxRetries = 3 } = options;

    this.channel.prefetch(prefetch);

    await this.channel.consume(queue, async (msg) => {
      if (!msg) return;

      const retryCount = (msg.properties.headers?.['x-retry-count'] ?? 0) as number;
      const messageId = msg.properties.messageId ?? 'unknown';

      try {
        const payload = JSON.parse(msg.content.toString());
        await handler(payload);
        this.channel.ack(msg);
        console.log(`[${queue}] Processed message ${messageId}`);
      } catch (err) {
        console.error(`[${queue}] Failed message ${messageId} (attempt ${retryCount + 1}):`, err);

        if (retryCount >= maxRetries) {
          // Max retries exceeded → send to DLQ
          console.error(`[${queue}] Max retries exceeded for ${messageId} → DLQ`);
          this.channel.nack(msg, false, false);
        } else {
          // Re-publish with delay (using per-message TTL trick)
          const delay = Math.pow(2, retryCount) * 1000; // Exponential: 1s, 2s, 4s
          this.channel.publish(
            '',  // default exchange
            queue,
            msg.content,
            {
              ...msg.properties,
              expiration: String(delay),
              headers: {
                ...msg.properties.headers,
                'x-retry-count': retryCount + 1,
              },
            }
          );
          this.channel.ack(msg);
        }
      }
    });

    console.log(`[${queue}] Consumer started (prefetch: ${prefetch})`);
  }
}
```

---

## 13. Observability — Monitoring & Alerting

### Key Metrics to Monitor

|Metric|Alert Threshold|What It Means|
|---|---|---|
|**Queue depth (ready messages)**|> 1000 (depends on SLA)|Consumers falling behind producers|
|**DLQ depth**|> 0|Messages failing, need investigation|
|**Consumer count**|= 0 (for critical queues)|All consumers are down|
|**Unacknowledged messages**|Growing trend|Consumer processing too slow / stuck|
|**Publish rate**|Sudden spike|Traffic surge|
|**Consume rate**|Dropping below publish rate|Consumer lag building up|
|**Memory usage**|> 80% of broker memory limit|Risk of flow control (producer blocking)|
|**Disk usage**|> 80%|Risk of message loss|

### Management API (REST)

RabbitMQ exposes a management HTTP API (port 15672).

```bash
# Get all queues with depth
curl -u guest:guest http://localhost:15672/api/queues

# Get specific queue stats
curl -u guest:guest http://localhost:15672/api/queues/%2F/task_queue

# Get overview (publish/consume rates)
curl -u guest:guest http://localhost:15672/api/overview
```

### Prometheus + Grafana Setup

Use the official RabbitMQ Prometheus plugin:

```bash
# Enable plugin
rabbitmq-plugins enable rabbitmq_prometheus

# Metrics available at
# http://localhost:15692/metrics
```

Key Prometheus metrics to alert on:

```
rabbitmq_queue_messages_ready          # Queue depth per queue
rabbitmq_queue_messages_unacked        # Unacknowledged messages
rabbitmq_queue_consumers               # Consumer count
rabbitmq_queue_messages_ready{queue="*.dlq"} > 0  # Any DLQ has messages
```

### Correlation IDs for Distributed Tracing

Always pass a correlation ID through your event chain — it ties together logs across services.

```typescript
// Producer attaches correlationId
channel.publish('exchange', 'key', Buffer.from(msg), {
  correlationId: request.headers['x-correlation-id'] ?? crypto.randomUUID(),
  messageId: crypto.randomUUID(),
});

// Consumer reads and logs it
channel.consume('queue', (msg) => {
  const correlationId = msg.properties.correlationId;
  logger.info('Processing message', { correlationId, queue: 'queue' });
  // ... pass correlationId to all downstream calls
});
```

---

## 14. Clustering & High Availability

### RabbitMQ Cluster Basics

```
Node 1 ──── Node 2 ──── Node 3
  │             │             │
  └─────────────┴─────────────┘
         Erlang distribution
```

In a cluster:

- **Exchange metadata** is replicated across all nodes
- **Queue data** by default lives on ONE node (the queue's home node)
- **Connections** can go to any node — RabbitMQ routes internally

### Quorum Queues (Modern HA — Recommended)

Quorum queues use **Raft consensus** — a majority of nodes must confirm a message write before it's acknowledged. Survives minority node failure.

```typescript
// Use quorum queues in production
await channel.assertQueue('critical_queue', {
  durable: true,
  arguments: {
    'x-queue-type': 'quorum',
    'x-quorum-initial-group-size': 3,  // Minimum 3 nodes for quorum
  }
});
```

|Classic + Mirroring|Quorum Queue|
|---|---|
|Deprecated in 3.12|Recommended for HA|
|Synchronous replication|Raft consensus|
|Explicit mirror policy needed|HA built-in|
|Can lose messages on failure|Strong consistency|

### Classic Mirroring (Legacy — avoid for new setups)

```bash
# Policy: mirror queue to all nodes (deprecated approach)
rabbitmqctl set_policy ha-all "^ha\." '{"ha-mode":"all"}'
```

### Load Balancer Setup

```
Client → [Load Balancer: HAProxy / AWS ALB] → [Node1, Node2, Node3]
                                                       │
                                              All nodes share queue state
                                              (via quorum replication)
```

---

## 15. RabbitMQ vs Kafka — When to Switch

|Concern|RabbitMQ|Kafka|
|---|---|---|
|**Primary model**|Message broker (push to consumer)|Distributed commit log (pull by consumer)|
|**Message retention**|Deleted after ACK|Retained for configured period (days/weeks)|
|**Throughput**|~50k–100k msg/sec|Millions msg/sec|
|**Ordering**|Per-queue (limited)|Per-partition (strong)|
|**Replay**|No (message gone after ACK)|Yes — consumers replay from any offset|
|**Routing**|Flexible (exchanges, bindings)|Simple (topics + partitions)|
|**Consumer model**|Push (broker pushes to consumer)|Pull (consumer fetches)|
|**Complexity**|Lower — easier to set up and operate|Higher — ZooKeeper/KRaft, partition management|
|**Use case**|Task queues, job processing, RPC|Event streaming, analytics, audit log, replay|

### Decision Rule

**Use RabbitMQ when:**

- You need flexible routing (different consumers get different messages)
- Processing tasks and jobs (work queues)
- You need low latency push delivery
- Message replay is not required
- Team is small and operational simplicity matters

**Switch to Kafka when:**

- You need to replay events (e.g., rebuild a service's state from scratch)
- Throughput is in the millions per second
- Multiple independent consumer groups need the full stream
- Event sourcing or audit log is a core requirement
- Strict ordering within a partition is critical

---

## 16. Common Mistakes & Gotchas

### Mistake 1 — noAck: true in production

```typescript
// ❌ Messages lost if consumer crashes mid-processing
channel.consume('queue', handler, { noAck: true });

// ✅ Always use manual ack
channel.consume('queue', handler, { noAck: false });
```

### Mistake 2 — Not handling channel errors

Channels close on error. If you don't recreate them, the consumer silently stops.

```typescript
channel.on('error', (err) => {
  console.error('Channel error:', err);
  // Recreate channel
});

channel.on('close', () => {
  console.warn('Channel closed — recreating...');
  // Reconnect logic
});
```

### Mistake 3 — Opening new connections per operation

```typescript
// ❌ Extremely expensive
async function publish(msg: string) {
  const conn = await amqp.connect(URL); // New TCP connection!
  const ch = await conn.createChannel();
  ch.sendToQueue('q', Buffer.from(msg));
  await conn.close();
}
```

### Mistake 4 — Forgetting publisher confirms for critical messages

Without confirms, `channel.publish()` returns `true` even if the broker never received the message (e.g., network drop). Use `confirmSelect()` for important messages.

### Mistake 5 — No DLQ configured

Without a DLQ, failed messages (NACK + requeue:false) are silently **dropped forever**.

### Mistake 6 — Not setting prefetch

Default prefetch is 0 (unlimited). One consumer can hoard all messages, starving others.

```typescript
// Always set prefetch before consuming
channel.prefetch(10);
```

### Mistake 7 — Schema changes breaking consumers

```typescript
// ❌ Removing a field breaks existing consumers
// v1: { orderId, userId, amount }
// v2: { orderId, userId }  ← removed 'amount', consumers expecting it crash

// ✅ Only ADD fields (never remove or rename), use versioning
interface OrderEventV2 {
  eventVersion: '2.0';
  orderId: string;
  userId: string;
  amount?: number;      // ← keep as optional for backwards compatibility
  currency: string;     // ← new field
}
```

### Mistake 8 — Using `x-message-ttl` without a DLQ

TTL-expired messages are **dropped** silently unless a dead letter exchange is configured.

---

## 17. Quick Reference Cheatsheet

### Exchange Types

```
direct  → exact routing key match
fanout  → broadcast to all bound queues
topic   → wildcard: * (one word), # (zero or more words)
headers → match on message header attributes
```

### Channel Operations

```typescript
// Setup
await ch.assertExchange(name, type, { durable })
await ch.assertQueue(name, options)
await ch.bindQueue(queue, exchange, routingKey)

// Produce
ch.publish(exchange, routingKey, buffer, options)
ch.sendToQueue(queue, buffer, options)         // uses default exchange

// Consume
ch.prefetch(n)
ch.consume(queue, handler, { noAck: false })

// Acknowledge
ch.ack(msg)                       // processed OK
ch.nack(msg, allUpTo, requeue)    // failed
ch.reject(msg, requeue)           // failed (single message)
```

### Message Options Quick Reference

```typescript
{
  persistent: true,          // survive restart
  messageId: uuid,           // for deduplication
  correlationId: string,     // for tracing/RPC
  replyTo: queue,            // for RPC
  expiration: '5000',        // TTL in ms (string!)
  priority: 0-10,            // needs x-max-priority on queue
  headers: {},               // custom key-value
  contentType: 'application/json',
}
```

### Queue Arguments Quick Reference

```typescript
{
  'x-message-ttl': 60000,           // message expires after N ms
  'x-max-length': 10000,            // max N messages
  'x-max-length-bytes': 10485760,   // max N bytes
  'x-overflow': 'drop-head',        // what to do when full
  'x-dead-letter-exchange': 'dlx',  // DLQ exchange
  'x-dead-letter-routing-key': '',  // DLQ routing key
  'x-expires': 300000,              // queue auto-deleted after N ms unused
  'x-max-priority': 10,             // enable priority queue
  'x-queue-mode': 'lazy',           // disk-based (low memory)
  'x-queue-type': 'quorum',         // use quorum for HA
}
```

### Production Checklist

```
✅ Queues declared durable: true
✅ Messages published with persistent: true
✅ Manual ACK (noAck: false)
✅ prefetch set (not 0)
✅ DLQ configured for every important queue
✅ DLQ monitored with alerts
✅ Idempotent consumers (check messageId before processing)
✅ Publisher confirms for critical messages
✅ Connection error handling + reconnect logic
✅ Channel error handling + recreation logic
✅ Correlation IDs on all messages for tracing
✅ Quorum queues for high-availability
✅ Event versioning strategy defined
```

---

## Further Reading

- **Official RabbitMQ Docs:** https://www.rabbitmq.com/documentation.html
- **amqplib (Node.js):** https://amqp-node.github.io/amqplib/
- **RabbitMQ Best Practices:** https://www.cloudamqp.com/blog/part1-rabbitmq-best-practice.html
- **Enterprise Integration Patterns:** Hohpe & Woolf — the bible of messaging patterns
- **Designing Event-Driven Systems** — Ben Stopford (free PDF from Confluent)

---

_Ultimate RabbitMQ Notes — Senior Developer Reference — Last updated March 2026_