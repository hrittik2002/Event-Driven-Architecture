/**
 * JSON payloads carried through the pipeline (items re-sent each hop — no sync calls).
 */

export type LineItem = {
  name: string;
  price: number;
  quantity: number;
};

export type OrderPayload = {
  orderId: string;
  items: LineItem[];
};

export type PaymentPayload = OrderPayload & {
  total: number;
};

/** Envelope wraps every message so logs + versioning stay consistent. */
export type EventEnvelope<T = unknown> = {
  eventType: string;
  eventVersion: "1.0";
  eventId: string;
  occurredAt: string;
  payload: T;
};
