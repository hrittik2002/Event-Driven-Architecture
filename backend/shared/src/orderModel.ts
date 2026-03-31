import mongoose from "mongoose";
import type { LineItem } from "./types";

const lineItemSchema = new mongoose.Schema<LineItem>(
  {
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
  },
  { _id: false }
);

export type OrderStatus =
  | "CREATED"
  | "COOKING"
  | "COOKED"
  | "SERVING"
  | "SERVED"
  | "AWAITING_PAYMENT"
  | "PAID";

export interface OrderDoc extends mongoose.Document {
  orderId: string;
  items: LineItem[];
  status: OrderStatus;
  total?: number;
  paidAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const orderSchema = new mongoose.Schema<OrderDoc>(
  {
    orderId: { type: String, required: true, unique: true, index: true },
    items: { type: [lineItemSchema], required: true },
    status: {
      type: String,
      required: true,
      enum: [
        "CREATED",
        "COOKING",
        "COOKED",
        "SERVING",
        "SERVED",
        "AWAITING_PAYMENT",
        "PAID",
      ],
    },
    total: { type: Number },
    paidAt: { type: Date },
  },
  { timestamps: true }
);

export const OrderModel =
  (mongoose.models.Order as mongoose.Model<OrderDoc>) ||
  mongoose.model<OrderDoc>("Order", orderSchema);
