/**
 * PAYMENT-SERVICE — ORDER_SERVED → recompute total from MENU → AWAITING_PAYMENT → PAYMENT_REQUESTED.
 *
 * Why recompute totals?
 * - Never trust prices from the wire for money; always derive from server menu map.
 */

import "dotenv/config";
import { randomUUID } from "crypto";
import {
  OrderModel,
  ROUTING_KEYS,
  QUEUES,
  assertExchange,
  computeTotal,
  connectMongoose,
  connectRabbit,
  consumeWithRetry,
  normalizeOrderItems,
  publishJson,
  type EventEnvelope,
  type OrderPayload,
  type PaymentPayload,
} from "@restaurant/shared";

const RABBITMQ_URL = process.env.RABBITMQ_URL ?? "amqp://localhost:5672";
const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017/restaurant";

function buildEnvelope<T>(eventType: string, payload: T): EventEnvelope<T> {
  return {
    eventType,
    eventVersion: "1.0",
    eventId: randomUUID(),
    occurredAt: new Date().toISOString(),
    payload,
  };
}

async function main(): Promise<void> {
  await connectMongoose(MONGODB_URI, "payment");

  const conn = await connectRabbit(RABBITMQ_URL);
  const ch = await conn.createChannel();
  await assertExchange(ch);

  await consumeWithRetry(
    ch,
    QUEUES.PAYMENT,
    ROUTING_KEYS.ORDER_SERVED,
    async (env: EventEnvelope) => {
      const raw = env.payload as OrderPayload;
      const priced = normalizeOrderItems(
        raw.items.map((i) => ({ name: i.name, quantity: i.quantity }))
      );
      const total = computeTotal(priced);
      const { orderId } = raw;

      await OrderModel.updateOne(
        { orderId },
        {
          $set: {
            items: priced,
            status: "AWAITING_PAYMENT",
            total,
          },
        }
      );

      const paymentPayload: PaymentPayload = {
        orderId,
        items: priced,
        total,
      };
      const out = buildEnvelope("PAYMENT_REQUESTED", paymentPayload);
      publishJson(ch, ROUTING_KEYS.PAYMENT_REQUESTED, out);
      console.log(
        `[payment] → PAYMENT_REQUESTED orderId=${orderId} total=${total}`
      );
    },
    "payment"
  );

  console.log("[payment] listening for ORDER_SERVED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
