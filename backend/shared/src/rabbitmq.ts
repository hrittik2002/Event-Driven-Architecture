import type { Channel, ConsumeMessage } from "amqplib";
import amqp from "amqplib";
import {
  EXCHANGE,
  EXCHANGE_TYPE,
  MAX_RETRIES,
  RETRY_HEADER,
} from "./events";
import type { EventEnvelope } from "./types";

export async function connectRabbit(url: string) {
  const conn = await amqp.connect(url);
  conn.on("error", (err) => console.error("[rabbitmq] connection error", err));
  return conn;
}

/** Assert exchange once per channel (idempotent). */
export async function assertExchange(ch: Channel): Promise<void> {
  await ch.assertExchange(EXCHANGE, EXCHANGE_TYPE, { durable: true });
  await ch.prefetch(1);
}

export function publishJson(
  ch: Channel,
  routingKey: string,
  body: unknown,
  headers?: Record<string, unknown>
): void {
  ch.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(body)), {
    persistent: true,
    contentType: "application/json",
    headers: headers ?? {},
  });
}

/**
 * Subscribe a queue to one routing key and run `handler` for each message.
 *
 * RabbitMQ basics (why ack/nack matter):
 * - A message stays "in flight" until you **ack** (success) or **nack** (failed).
 * - If you never ack and the consumer dies, the broker redelivers — good.
 * - If you **nack(requeue=true)** forever on a bad message, you can spin forever — bad.
 *
 * Retry strategy here (simple / learning):
 * - On handler failure we **publish a fresh copy** to the same routing key with header
 *   `x-retry-count` bumped, then **ack** the original. That way we cap retries by
 *   reading the header instead of infinite nack+requeue.
 * - After MAX_RETRIES we **nack without requeue** → message is discarded (prod would send to a DLQ).
 *
 * Why republish + ack instead of only nack(requeue=true)?
 * - Requeue keeps the same delivery; counting retries is messier. Headers travel with republish.
 */
export async function consumeWithRetry(
  ch: Channel,
  queue: string,
  routingKey: string,
  handler: (env: EventEnvelope) => Promise<void>,
  serviceName: string
): Promise<void> {
  // Queue holds messages until a consumer is ready; durable = survive broker restart (not RAM-only).
  await ch.assertQueue(queue, { durable: true });
  // "When a message is published to EXCHANGE with this routingKey, copy it into this queue."
  await ch.bindQueue(queue, EXCHANGE, routingKey);

  await ch.consume(queue, async (msg: ConsumeMessage | null) => {
    // Rabbit can send a null placeholder when consumer is cancelled; nothing to do.
    if (!msg) return;

    // How many times have we already failed *this logical event*? Stored in message headers.
    const retryFromHeader = msg.properties.headers?.[RETRY_HEADER];
    const retryCount =
      typeof retryFromHeader === "number" ? retryFromHeader : 0;

    let env: EventEnvelope;
    try {
      env = JSON.parse(msg.content.toString()) as EventEnvelope;
    } catch (e) {
      // Poison message: not JSON — cannot run handler; drop (nack without requeue).
      console.error(`[${serviceName}] invalid JSON, dropping`, e);
      ch.nack(msg, false, false);
      return;
    }

    const orderId =
      env.payload &&
      typeof env.payload === "object" &&
      "orderId" in env.payload
        ? String((env.payload as { orderId: string }).orderId)
        : "?";

    console.log(
      `[${serviceName}] ← ${env.eventType} orderId=${orderId} retry=${retryCount}`
    );

    try {
      await handler(env);
      // Tell broker: we're done, remove this message from the queue.
      ch.ack(msg);
    } catch (err) {
      console.error(`[${serviceName}] handler error`, err);

      if (retryCount >= MAX_RETRIES) {
        // Give up: don't requeue (third arg false) — message is lost unless you add a DLQ in prod.
        console.error(`[${serviceName}] max retries, dead-letter (drop) orderId=${orderId}`);
        ch.nack(msg, false, false);
        return;
      }

      // Clone headers and bump retry counter on the *new* message we're about to publish.
      const nextHeaders: Record<string, unknown> = {
        ...(msg.properties.headers ?? {}),
        [RETRY_HEADER]: retryCount + 1,
      };

      // Put a new copy back on the exchange using the *same* key as this delivery
      // (so it lands on this service's queue again after the binding).
      publishJson(ch, msg.fields.routingKey, env, nextHeaders);

      // Original message is finished from our POV — we already scheduled a retry as a new publish.
      ch.ack(msg);
    }
  });
}
