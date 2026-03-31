/**
 * INGESTION-SERVICE — the only HTTP entry point (API gateway style).
 *
 * Why it exists:
 * - Browsers talk REST; they do not connect to RabbitMQ.
 * - This service translates HTTP → events (order.created, payment.completed).
 * - Kitchen / payment workers stay fully decoupled (no direct HTTP between them).
 */

import "dotenv/config";
import cors from "cors";
import express from "express";
import { randomUUID } from "crypto";
import {
  OrderModel,
  ROUTING_KEYS,
  assertExchange,
  connectMongoose,
  connectRabbit,
  normalizeOrderItems,
  publishJson,
  type EventEnvelope,
  type OrderPayload,
} from "@restaurant/shared";

const PORT = Number(process.env.PORT ?? 4000);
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
  await connectMongoose(MONGODB_URI, "ingestion");

  const rabbitConn = await connectRabbit(RABBITMQ_URL);
  const ch = await rabbitConn.createChannel();
  await assertExchange(ch);
  console.log("[ingestion] RabbitMQ publisher ready");

  const app = express();
  app.use(cors());
  app.use(express.json());

  /**
   * POST /orders — validate menu, persist CREATED, publish ORDER_CREATED.
   * Body: { items: [{ name, quantity }] } — prices are applied server-side.
   */
  app.post("/orders", async (req, res) => {
    try {
      const items = normalizeOrderItems(req.body?.items ?? []);
      const orderId = randomUUID();

      await OrderModel.create({
        orderId,
        items,
        status: "CREATED",
      });

      const payload: OrderPayload = { orderId, items };
      const env = buildEnvelope("ORDER_CREATED", payload);
      publishJson(ch, ROUTING_KEYS.ORDER_CREATED, env);
      console.log(`[ingestion] → ORDER_CREATED orderId=${orderId}`);

      res.status(201).json({ orderId });
    } catch (e: unknown) {
      const err = e as { statusCode?: number; message?: string };
      const code = err.statusCode ?? 500;
      res.status(code).json({ error: err.message ?? "Server error" });
    }
  });

  /** GET /orders/:orderId — UI polls this until AWAITING_PAYMENT / PAID. */
  app.get("/orders/:orderId", async (req, res) => {
    const doc = await OrderModel.findOne({ orderId: req.params.orderId }).lean();
    if (!doc) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    res.json({
      orderId: doc.orderId,
      status: doc.status,
      items: doc.items,
      total: doc.total ?? null,
      paidAt: doc.paidAt ?? null,
      updatedAt: doc.updatedAt,
    });
  });

  /**
   * POST /orders/:orderId/pay — user confirmed pay; publish PAYMENT_COMPLETED.
   * Order-service will mark PAID in MongoDB.
   */
  app.post("/orders/:orderId/pay", async (req, res) => {
    const doc = await OrderModel.findOne({ orderId: req.params.orderId });
    if (!doc) {
      res.status(404).json({ error: "Order not found" });
      return;
    }
    if (doc.status !== "AWAITING_PAYMENT") {
      res.status(400).json({ error: `Cannot pay in status ${doc.status}` });
      return;
    }

    const payload: OrderPayload = {
      orderId: doc.orderId,
      items: doc.items.map((i) => ({
        name: i.name,
        price: i.price,
        quantity: i.quantity,
      })),
    };
    const env = buildEnvelope("PAYMENT_COMPLETED", payload);
    publishJson(ch, ROUTING_KEYS.PAYMENT_COMPLETED, env);
    console.log(`[ingestion] → PAYMENT_COMPLETED orderId=${doc.orderId}`);

    res.json({ ok: true });
  });

  app.listen(PORT, () => {
    console.log(`[ingestion] HTTP :${PORT}`);
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
