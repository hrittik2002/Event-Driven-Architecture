/**
 * COOK-SERVICE — reacts to ORDER_CREATED (order.cooked routing is next hop).
 *
 * Why async / events?
 * - Ingestion does not wait for the kitchen; it publishes and returns fast.
 * - You can scale multiple cook consumers on the same queue (competing consumers).
 */

import "dotenv/config";
import { randomUUID } from "crypto";
import {
  OrderModel,
  ROUTING_KEYS,
  QUEUES,
  assertExchange,
  connectMongoose,
  connectRabbit,
  consumeWithRetry,
  publishJson,
  type EventEnvelope,
  type OrderPayload,
} from "@restaurant/shared";

const RABBITMQ_URL = process.env.RABBITMQ_URL ?? "amqp://localhost:5672";
const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017/restaurant";
const COOK_MS = Number(process.env.COOK_DELAY_MS ?? 2000);

function buildNextEnvelope(
  eventType: string,
  payload: OrderPayload
): EventEnvelope<OrderPayload> {
  return {
    eventType,
    eventVersion: "1.0",
    eventId: randomUUID(),
    occurredAt: new Date().toISOString(),
    payload,
  };
}

async function main(): Promise<void> {
  await connectMongoose(MONGODB_URI, "cook");

  const conn = await connectRabbit(RABBITMQ_URL);
  const ch = await conn.createChannel();
  await assertExchange(ch);

  await consumeWithRetry(
    ch,
    QUEUES.COOK,
    ROUTING_KEYS.ORDER_CREATED,
    async (env: EventEnvelope) => {
      const payload = env.payload as OrderPayload;
      const { orderId } = payload;

      await OrderModel.updateOne({ orderId }, { $set: { status: "COOKING" } });
      console.log(`[cook] cooking orderId=${orderId} (${COOK_MS}ms)`);

      await new Promise((r) => setTimeout(r, COOK_MS));

      await OrderModel.updateOne({ orderId }, { $set: { status: "COOKED" } });

      const next = buildNextEnvelope("ORDER_COOKED", payload);
      publishJson(ch, ROUTING_KEYS.ORDER_COOKED, next);
      console.log(`[cook] → ORDER_COOKED orderId=${orderId}`);
    },
    "cook"
  );

  console.log("[cook] listening for ORDER_CREATED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
