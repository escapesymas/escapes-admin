import { useCallback, useEffect, useState } from 'react';
import type { OrderInsight } from '../types/orderInsight';

/** Cada cuánto se vuelve a preguntar a Stripe mientras el detalle del pedido sigue abierto (si la pestaña está visible). */
const REFRESH_MS = 30000;

/**
 * Ficha ampliada del pedido, con el estado del pago contrastado en vivo con Stripe.
 * Se vuelve a pedir al abrir otro pedido, al pulsar «Actualizar» y cada 30 s mientras esté abierto.
 */
export function useOrderInsight(orderId: number | null, token: string) {
  const [insight, setInsight] = useState<OrderInsight | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  // Al cambiar de pedido se vacía lo anterior: nunca se enseña el pago de otro.
  useEffect(() => {
    setInsight(null);
    setError(null);
  }, [orderId]);

  useEffect(() => {
    if (!orderId) { setLoading(false); return; }
    let cancelled = false;
    setLoading(true);
    fetch(`/api/admin?action=order-insight&orderId=${orderId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || `Error ${r.status}`);
        return r.json() as Promise<OrderInsight>;
      })
      .then((d) => { if (!cancelled && d.orderId === orderId) { setInsight(d); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e?.message || 'No se pudo cargar el detalle'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [orderId, token, tick]);

  useEffect(() => {
    if (!orderId) return;
    const id = setInterval(() => { if (document.visibilityState === 'visible') setTick((t) => t + 1); }, REFRESH_MS);
    return () => clearInterval(id);
  }, [orderId]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { insight, loading, error, reload };
}
