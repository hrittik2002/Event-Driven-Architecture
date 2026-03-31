"use client";

/**
 * Simple UI: static menu → place order → poll status → Pay when AWAITING_PAYMENT.
 * All HTTP goes to ingestion-service only (NEXT_PUBLIC_API_URL).
 */

import { useCallback, useEffect, useMemo, useState } from "react";

const MENU = [
  { name: "Rice", price: 120 },
  { name: "Chicken", price: 150 },
  { name: "Roti", price: 10 },
  { name: "Paneer", price: 50 },
] as const;

type OrderStatusResponse = {
  orderId: string;
  status: string;
  items: { name: string; price: number; quantity: number }[];
  total: number | null;
  paidAt: string | null;
};

function getApiBase(): string {
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";
}

export default function HomePage() {
  const [qty, setQty] = useState<Record<string, number>>(() =>
    Object.fromEntries(MENU.map((m) => [m.name, 0]))
  );
  const [orderId, setOrderId] = useState<string | null>(null);
  const [status, setStatus] = useState<OrderStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const api = getApiBase();

  const fetchStatus = useCallback(async (id: string) => {
    const res = await fetch(`${api}/orders/${id}`);
    if (!res.ok) throw new Error(await res.text());
    const data = (await res.json()) as OrderStatusResponse;
    setStatus(data);
    return data;
  }, [api]);

  /** Poll until user should pay or order is paid / failed. */
  useEffect(() => {
    if (!orderId) return;
    const t = setInterval(() => {
      void fetchStatus(orderId).catch((e: unknown) =>
        setError(e instanceof Error ? e.message : "poll failed")
      );
    }, 1200);
    return () => clearInterval(t);
  }, [orderId, fetchStatus]);

  const lineItemsForApi = useMemo(() => {
    return MENU.filter((m) => (qty[m.name] ?? 0) > 0).map((m) => ({
      name: m.name,
      quantity: qty[m.name] ?? 0,
    }));
  }, [qty]);

  async function placeOrder() {
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${api}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: lineItemsForApi }),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? res.statusText);
      }
      const data = (await res.json()) as { orderId: string };
      setOrderId(data.orderId);
      await fetchStatus(data.orderId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Order failed");
    } finally {
      setLoading(false);
    }
  }

  async function pay() {
    if (!orderId) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch(`${api}/orders/${orderId}/pay`, { method: "POST" });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error ?? res.statusText);
      }
      await fetchStatus(orderId);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Pay failed");
    } finally {
      setLoading(false);
    }
  }

  const canPlace = lineItemsForApi.length > 0 && !loading;
  const canPay = status?.status === "AWAITING_PAYMENT" && !loading;

  return (
    <main>
      <h1>Restaurant order</h1>
      <p className="sub">
        Event-driven demo: order flows through RabbitMQ workers; you only call the
        ingestion API.
      </p>

      <div className="menu">
        {MENU.map((m) => (
          <div key={m.name} className="menu-row">
            <label>
              <input
                type="checkbox"
                checked={(qty[m.name] ?? 0) > 0}
                onChange={(e) =>
                  setQty((q) => ({
                    ...q,
                    [m.name]: e.target.checked ? 1 : 0,
                  }))
                }
              />
              <span>
                {m.name} — ₹{m.price}
              </span>
            </label>
            {(qty[m.name] ?? 0) > 0 && (
              <input
                type="number"
                min={1}
                value={qty[m.name]}
                onChange={(e) =>
                  setQty((q) => ({
                    ...q,
                    [m.name]: Math.max(1, Number(e.target.value) || 1),
                  }))
                }
                style={{ width: "4rem" }}
              />
            )}
          </div>
        ))}
      </div>

      <button
        type="button"
        className="primary"
        disabled={!canPlace}
        onClick={() => void placeOrder()}
      >
        Place order
      </button>

      {orderId && (
        <div className="status">
          <div>
            <strong>orderId</strong> {orderId}
          </div>
          {status && (
            <>
              <div>
                <strong>status</strong> {status.status}
              </div>
              {status.total != null && (
                <div>
                  <strong>total</strong> ₹{status.total}
                </div>
              )}
              {status.paidAt && (
                <div>
                  <strong>paidAt</strong> {status.paidAt}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {canPay && (
        <button type="button" className="primary" onClick={() => void pay()}>
          Pay ₹{status?.total ?? "—"}
        </button>
      )}

      {error && <div className="error">{error}</div>}
    </main>
  );
}
