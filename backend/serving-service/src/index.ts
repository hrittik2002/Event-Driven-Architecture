/**
 * SERVING-SERVICE — ORDER_COOKED → simulate plating → ORDER_SERVED.
 * Same event-driven idea as cook-service; another step in the pipeline.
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
const SERVE_MS = Number(process.env.SERVE_DELAY_MS ?? 1500);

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
  await connectMongoose(MONGODB_URI, "serving");

  const conn = await connectRabbit(RABBITMQ_URL);
  const ch = await conn.createChannel();
  await assertExchange(ch);

  await consumeWithRetry(
    ch,
    QUEUES.SERVING,
    ROUTING_KEYS.ORDER_COOKED,
    async (env: EventEnvelope) => {
      const payload = env.payload as OrderPayload;
      const { orderId } = payload;

      await OrderModel.updateOne({ orderId }, { $set: { status: "SERVING" } });
      console.log(`[serving] plating orderId=${orderId} (${SERVE_MS}ms)`);

      await new Promise((r) => setTimeout(r, SERVE_MS));

      await OrderModel.updateOne({ orderId }, { $set: { status: "SERVED" } });

      const next = buildNextEnvelope("ORDER_SERVED", payload);
      publishJson(ch, ROUTING_KEYS.ORDER_SERVED, next);
      console.log(`[serving] → ORDER_SERVED orderId=${orderId}`);
    },
    "serving"
  );

  console.log("[serving] listening for ORDER_COOKED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
