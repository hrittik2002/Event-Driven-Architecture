/**
 * Single source of truth for RabbitMQ names (producers + consumers must match).
 */

export const EXCHANGE = "restaurant.events" as const;
export const EXCHANGE_TYPE = "topic" as const;

export const ROUTING_KEYS = {
  ORDER_CREATED: "order.created",
  ORDER_COOKED: "order.cooked",
  ORDER_SERVED: "order.served",
  PAYMENT_REQUESTED: "payment.requested",
  PAYMENT_COMPLETED: "payment.completed",
} as const;

export type RoutingKey = (typeof ROUTING_KEYS)[keyof typeof ROUTING_KEYS];

export const QUEUES = {
  COOK: "cook.order_created",
  SERVING: "serving.order_cooked",
  PAYMENT: "payment.order_served",
  ORDER: "order.payment_completed",
} as const;

export const MAX_RETRIES = 3;
export const RETRY_HEADER = "x-retry-count";
