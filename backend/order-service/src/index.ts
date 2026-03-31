/**
 * ORDER-SERVICE — final write when money flow completes (PAYMENT_COMPLETED).
 *
 * In this learning app "payment" is a button; in production this consumer might run
 * after your payment provider webhook confirms charge success.
 */

import "dotenv/config";
import {
  OrderModel,
  ROUTING_KEYS,
  QUEUES,
  assertExchange,
  connectMongoose,
  connectRabbit,
  consumeWithRetry,
  type EventEnvelope,
  type OrderPayload,
} from "@restaurant/shared";

const RABBITMQ_URL = process.env.RABBITMQ_URL ?? "amqp://localhost:5672";
const MONGODB_URI = process.env.MONGODB_URI ?? "mongodb://localhost:27017/restaurant";

async function main(): Promise<void> {
  await connectMongoose(MONGODB_URI, "order");

  const conn = await connectRabbit(RABBITMQ_URL);
  const ch = await conn.createChannel();
  await assertExchange(ch);

  await consumeWithRetry(
    ch,
    QUEUES.ORDER,
    ROUTING_KEYS.PAYMENT_COMPLETED,
    async (env: EventEnvelope) => {
      const payload = env.payload as OrderPayload;
      const { orderId } = payload;

      const res = await OrderModel.updateOne(
        { orderId, status: "AWAITING_PAYMENT" },
        { $set: { status: "PAID", paidAt: new Date() } }
      );

      if (res.matchedCount === 0) {
        console.warn(
          `[order] no AWAITING_PAYMENT row for orderId=${orderId} (idempotent skip?)`
        );
        return;
      }
      console.log(`[order] order PAID orderId=${orderId}`);
    },
    "order"
  );

  console.log("[order] listening for PAYMENT_COMPLETED");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
