import type { LineItem } from "./types";

/** Canonical menu from spec — server is source of truth for price. */
export const MENU: Record<string, number> = {
  Rice: 120,
  Chicken: 150,
  Roti: 10,
  Paneer: 50,
};

export class MenuError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 400) {
    super(message);
    this.name = "MenuError";
    this.statusCode = statusCode;
  }
}

export type RawLineInput = { name: string; quantity: number };

/**
 * Turn { name, quantity }[] into priced LineItem[] using MENU.
 * Rejects unknown names and bad quantities.
 */
export function normalizeOrderItems(rawItems: RawLineInput[]): LineItem[] {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new MenuError("Order must include at least one item");
  }
  return rawItems.map((row) => {
    const name = row.name;
    const quantity = Number(row.quantity);
    if (!Object.prototype.hasOwnProperty.call(MENU, name)) {
      throw new MenuError(`Unknown menu item: ${name}`);
    }
    if (!Number.isFinite(quantity) || quantity < 1) {
      throw new MenuError(`Invalid quantity for ${name}`);
    }
    return {
      name,
      price: MENU[name]!,
      quantity,
    };
  });
}

export function computeTotal(items: LineItem[]): number {
  return items.reduce((sum, line) => sum + line.price * line.quantity, 0);
}
